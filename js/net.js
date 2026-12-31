// Couche réseau : le téléphone de l'hôte tient la partie, et tous les messages passent
// par un relais public MQTT (sur WebSocket sécurisé), qui fonctionne sur n'importe quel réseau.
// Chaque message est chiffré de bout en bout entre l'hôte et un joueur : le relais ne lit rien.
//
// Sujets utilisés, pour une partie de code ABCD :
//   eveil-necromancien/v1/ABCD/hote          présence de l'hôte (message conservé) : sa clé publique
//   eveil-necromancien/v1/ABCD/h/<joueur>    joueur -> hôte
//   eveil-necromancien/v1/ABCD/c/<joueur>    hôte -> joueur

import mqtt from '../vendor/mqtt.esm.js?v=0.11.22';
import { nouvellePaire, importerPrivee, cleCommune, chiffrer, dechiffrer } from './chiffre.js?v=0.11.22';

const RELAIS_PAR_DEFAUT = 'wss://broker.emqx.io:8084/mqtt';
const RACINE = 'eveil-necromancien/v1/';
const PING_MS = 4000;
const SILENCE_MAX_MS = 15000;

// Pour les tests : ?relais=ws://localhost:8888 utilise un relais local.
const RELAIS = (() => {
  try {
    const r = new URLSearchParams(location.search).get('relais') || sessionStorage.getItem('necro-relais');
    if (!r) return RELAIS_PAR_DEFAUT;
    sessionStorage.setItem('necro-relais', r);
    return r;
  } catch {
    return RELAIS_PAR_DEFAUT;
  }
})();

function sujet(code, ...parties) {
  return RACINE + code.toUpperCase() + '/' + parties.join('/');
}

function idAleatoire() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function lireJson(payload) {
  try {
    const texte = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    return texte ? JSON.parse(texte) : null;
  } catch {
    return undefined;
  }
}

function connecterRelais(options = {}) {
  return mqtt.connect(RELAIS, {
    clean: true,
    reconnectPeriod: 2000,
    connectTimeout: 10000,
    keepalive: 30,
    clientId: 'necro_' + idAleatoire(),
    ...options,
  });
}

// Code de partie : 4 lettres faciles à dicter (sans I, O, Q).
export function nouveauCode() {
  const lettres = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += lettres[Math.floor(Math.random() * lettres.length)];
  return code;
}

// Les clés de l'hôte sont gardées sur le téléphone : après un rechargement,
// les joueurs reconnaissent le même hôte et se reconnectent tout seuls.
async function clesHote(code) {
  const cle = `necro-cles-hote-${code}`;
  let paire = null;
  try { paire = JSON.parse(localStorage.getItem(cle)); } catch { /* rien */ }
  if (!paire) {
    paire = await nouvellePaire();
    try { localStorage.setItem(cle, JSON.stringify(paire)); } catch { /* navigation privée */ }
  }
  return { pub: paire.pub, privee: await importerPrivee(paire.priv) };
}

// ---------------------------------------------------------------- Hôte

// handlers : { ouvert(), message(conn, data), deconnexion(conn), erreur(err) }
// Chaque joueur est représenté par un objet `conn` : { open, metadata, send(data), close() }.
export function demarrerHote(code, handlers) {
  let client = null;
  let arrete = false;
  let verifie = false;
  let cles = null;
  const conns = new Map(); // id joueur -> conn
  let minuterie = null;

  const sujetHote = sujet(code, 'hote');

  function annoncer() {
    client.publish(sujetHote, JSON.stringify({ pub: cles.pub, ts: Date.now() }), { qos: 1, retain: true });
  }

  function creerConn(id, pub, cle) {
    let file = Promise.resolve();
    const conn = {
      id,
      pub,
      cle,
      open: true,
      metadata: null,
      dernier: Date.now(),
      send(data) {
        if (!conn.open || arrete) return;
        // Les messages sont chiffrés dans l'ordre d'envoi.
        file = file.then(async () => {
          const paquet = await chiffrer(conn.cle, data);
          client.publish(sujet(code, 'c', id), JSON.stringify(paquet), { qos: 1 });
        }).catch(() => {});
      },
      close() {
        conn.send({ t: 'ferme' });
        conn.open = false;
        conns.delete(id);
      },
      // Réception : déchiffrement dans l'ordre d'arrivée.
      recevoir: null,
    };
    let fileReception = Promise.resolve();
    let presente = false;
    conn.recevoir = (paquet) => {
      fileReception = fileReception.then(async () => {
        const data = await dechiffrer(conn.cle, paquet);
        conn.dernier = Date.now();
        if (data && data.t !== 'ping') presente = true;
        // Un joueur inconnu (nouveau, ou après un redémarrage de l'hôte) est invité à se présenter.
        if (data && data.t === 'ping') {
          conn.send({ t: presente ? 'pong' : 'qui' });
          // Le ping porte la version d'état que le joueur a reçue : l'app renvoie l'état s'il a manqué un message.
          if (presente && conn.open && handlers.ping) handlers.ping(conn, data);
        }
        else if (conn.open) handlers.message(conn, data);
      }).catch(() => { /* message illisible : ignoré */ });
    };
    return conn;
  }

  async function recevoirJoueur(id, paquet) {
    if (!paquet || !paquet.pub || !paquet.iv) return;
    let conn = conns.get(id);
    if (!conn || conn.pub !== paquet.pub) {
      let cle;
      try {
        cle = await cleCommune(cles.privee, paquet.pub);
      } catch {
        return;
      }
      conn = conns.get(id);
      if (!conn || conn.pub !== paquet.pub) {
        conn = creerConn(id, paquet.pub, cle);
        conns.set(id, conn);
      }
    }
    conn.recevoir(paquet);
  }

  function surveiller() {
    const maintenant = Date.now();
    for (const [id, conn] of conns) {
      if (maintenant - conn.dernier > SILENCE_MAX_MS) {
        conn.open = false;
        conns.delete(id);
        handlers.deconnexion(conn);
      }
    }
  }

  (async () => {
    cles = await clesHote(code);
    if (arrete) return;
    client = connecterRelais({
      will: { topic: sujetHote, payload: '', qos: 1, retain: true },
    });

    client.on('connect', () => {
      if (verifie) {
        client.subscribe([sujetHote, sujet(code, 'h', '+')], { qos: 1 });
        annoncer();
        handlers.ouvert();
        return;
      }
      // Avant d'ouvrir, on vérifie qu'aucun autre hôte n'utilise déjà ce code.
      let conflit = false;
      client.subscribe(sujetHote, { qos: 1 });
      setTimeout(() => {
        if (arrete || conflit) return;
        verifie = true;
        client.subscribe(sujet(code, 'h', '+'), { qos: 1 });
        annoncer();
        handlers.ouvert();
      }, 1500);
      client.once('message', function verifier(topic, payload) {
        if (topic !== sujetHote || verifie) return;
        const annonce = lireJson(payload);
        if (annonce && annonce.pub && annonce.pub !== cles.pub && Date.now() - annonce.ts < 10 * 60 * 1000) {
          conflit = true;
          handlers.erreur({ type: 'unavailable-id' });
        }
      });
    });

    client.on('message', (topic, payload) => {
      if (!verifie) return;
      const prefixe = sujet(code, 'h', '');
      if (topic.startsWith(prefixe)) {
        recevoirJoueur(topic.slice(prefixe.length), lireJson(payload));
      }
    });

    client.on('offline', () => handlers.erreur({ type: 'network' }));
    client.on('error', () => handlers.erreur({ type: 'network' }));

    // Présence rafraîchie régulièrement, et détection des joueurs partis.
    minuterie = setInterval(() => {
      surveiller();
      if (verifie && client.connected) annoncer();
    }, 5000);
  })();

  return {
    fermer() {
      arrete = true;
      clearInterval(minuterie);
      if (client) {
        for (const conn of conns.values()) conn.send({ t: 'ferme' });
        client.publish(sujetHote, '', { qos: 1, retain: true }, () => client.end());
      }
      try { localStorage.removeItem(`necro-cles-hote-${code}`); } catch { /* rien */ }
    },
  };
}

// ---------------------------------------------------------------- Joueur

// handlers : { connecte(), message(data), perdu(), erreur(err), etape(texte) }
// `connecte` est rappelé à chaque (re)connexion à l'hôte : le joueur se présente alors à nouveau.
export function rejoindre(code, handlers) {
  const id = idAleatoire();
  let client = null;
  let arrete = false;
  let paire = null;
  let privee = null;
  let cleHote = null;
  let pubHote = null;
  let connecte = false;
  let dernierHote = 0;
  let minuterie = null;
  let attenteHote = null;
  let fileEnvoi = Promise.resolve();
  let fileReception = Promise.resolve();

  function envoyer(data) {
    if (!cleHote || !client) return;
    const cle = cleHote;
    fileEnvoi = fileEnvoi.then(async () => {
      const paquet = await chiffrer(cle, data);
      client.publish(sujet(code, 'h', id), JSON.stringify({ pub: paire.pub, ...paquet }), { qos: 1 });
    }).catch(() => {});
  }

  function marquerConnecte() {
    dernierHote = Date.now();
    if (!connecte) {
      connecte = true;
      handlers.connecte();
    }
  }

  function marquerPerdu() {
    if (connecte) {
      connecte = false;
      handlers.perdu();
    }
  }

  function guetterHote() {
    clearTimeout(attenteHote);
    attenteHote = setTimeout(() => {
      if (!pubHote && !arrete) handlers.erreur({ type: 'peer-unavailable' });
    }, 5000);
  }

  async function annonceHote(annonce) {
    if (!annonce || !annonce.pub) {
      // L'hôte a fermé la partie ou perdu sa connexion.
      pubHote = null;
      cleHote = null;
      marquerPerdu();
      guetterHote();
      return;
    }
    if (annonce.pub !== pubHote) {
      try {
        cleHote = await cleCommune(privee, annonce.pub);
      } catch {
        return;
      }
      pubHote = annonce.pub;
    }
    clearTimeout(attenteHote);
    if (!connecte) {
      handlers.etape?.('Hôte trouvé, connexion…');
      envoyer({ t: 'ping' });
    }
  }

  (async () => {
    paire = await nouvellePaire();
    privee = await importerPrivee(paire.priv);
    if (arrete) return;
    handlers.etape?.('Connexion au relais…');
    client = connecterRelais();

    client.on('connect', () => {
      handlers.etape?.("Relais joint. Recherche de l'hôte…");
      client.subscribe([sujet(code, 'hote'), sujet(code, 'c', id)], { qos: 1 });
      guetterHote();
    });

    client.on('message', (topic, payload) => {
      const json = lireJson(payload);
      if (topic === sujet(code, 'hote')) {
        if (json !== undefined) annonceHote(json);
        return;
      }
      if (!json || !cleHote) return;
      const cle = cleHote;
      fileReception = fileReception.then(async () => {
        const data = await dechiffrer(cle, json);
        if (data.t === 'qui') {
          // L'hôte ne nous connaît pas (encore) : on se présente.
          connecte = false;
          marquerConnecte();
        } else if (data.t === 'pong') {
          dernierHote = Date.now();
          // L'hôte nous connaît toujours : on se considère reconnecté.
          if (!connecte) marquerConnecte();
        } else if (data.t === 'ferme') {
          marquerPerdu();
        } else {
          marquerConnecte();
          handlers.message(data);
        }
      }).catch(() => { /* message illisible : ignoré */ });
    });

    client.on('offline', () => {
      marquerPerdu();
      handlers.erreur({ type: 'network' });
    });
    client.on('error', () => handlers.erreur({ type: 'network' }));

    minuterie = setInterval(() => {
      if (cleHote && client.connected) envoyer({ t: 'ping', v: handlers.version ? handlers.version() : undefined });
      if (connecte && Date.now() - dernierHote > SILENCE_MAX_MS) marquerPerdu();
    }, PING_MS);
  })();

  return {
    envoyer,
    fermer() {
      arrete = true;
      clearInterval(minuterie);
      clearTimeout(attenteHote);
      if (client) client.end();
    },
  };
}
