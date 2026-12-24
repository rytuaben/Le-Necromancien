// Couche réseau : le téléphone de l'hôte fait office de serveur.
// Les joueurs s'y connectent en pair-à-pair (WebRTC) grâce à PeerJS ;
// le serveur public de PeerJS ne sert qu'à se trouver, pas à faire transiter la partie.

/* global Peer */

const PREFIXE = 'eveil-necromancien-';

// Pour les tests : ?serveur=localhost:9000 utilise un serveur PeerJS local au lieu du serveur public.
const OPTIONS_PEER = (() => {
  try {
    const srv = new URLSearchParams(location.search).get('serveur') || sessionStorage.getItem('necro-serveur');
    if (!srv) return {};
    sessionStorage.setItem('necro-serveur', srv);
    const [host, port] = srv.split(':');
    return { host, port: Number(port || 9000), path: '/', secure: false };
  } catch {
    return {};
  }
})();

export function idPeerHote(code) {
  return PREFIXE + code.toUpperCase();
}

// Code de partie : 4 lettres faciles à dicter (sans I, O, Q ni lettres ambiguës).
export function nouveauCode() {
  const lettres = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) code += lettres[Math.floor(Math.random() * lettres.length)];
  return code;
}

// Démarre le serveur de l'hôte.
// handlers : { ouvert(), message(conn, data), deconnexion(conn), erreur(err) }
export function demarrerHote(code, handlers) {
  const peer = new Peer(idPeerHote(code), { debug: 1, ...OPTIONS_PEER });
  let detruit = false;

  peer.on('open', () => handlers.ouvert());
  peer.on('connection', (conn) => {
    conn.on('data', (data) => handlers.message(conn, data));
    conn.on('close', () => handlers.deconnexion(conn));
    conn.on('error', () => handlers.deconnexion(conn));
  });
  peer.on('disconnected', () => {
    // Perte du lien avec le serveur de mise en relation : les connexions déjà ouvertes continuent,
    // mais il faut se réenregistrer pour accepter de nouveaux joueurs.
    if (!detruit) setTimeout(() => !detruit && peer.reconnect(), 1500);
  });
  peer.on('error', (err) => handlers.erreur(err));

  return {
    fermer() {
      detruit = true;
      peer.destroy();
    },
  };
}

// Connexion d'un joueur à l'hôte, avec reconnexion automatique.
// handlers : { connecte(), message(data), perdu(), erreur(err) }
export function rejoindre(code, handlers) {
  let peer = null;
  let conn = null;
  let arrete = false;
  let essai = null;

  function planifier() {
    if (arrete || essai) return;
    essai = setTimeout(() => {
      essai = null;
      connecter();
    }, 2000);
  }

  function connecter() {
    if (arrete) return;
    if (!peer || peer.destroyed) {
      peer = new Peer({ debug: 1, ...OPTIONS_PEER });
      peer.on('open', ouvrirConnexion);
      peer.on('disconnected', () => !arrete && peer.reconnect());
      peer.on('error', (err) => {
        // « peer-unavailable » : l'hôte n'est pas (ou plus) joignable.
        handlers.erreur(err);
        planifier();
      });
    } else if (peer.open) {
      ouvrirConnexion();
    }
  }

  let surveillance = null;

  function ouvrirConnexion() {
    if (arrete) return;
    handlers.etape?.("Serveur de mise en relation joint. Recherche de l'hôte…");
    conn = peer.connect(idPeerHote(code), { reliable: true });
    const debut = Date.now();
    clearInterval(surveillance);
    // Suivi de la connexion directe : sans ce suivi, un échec WebRTC laisse l'écran figé.
    surveillance = setInterval(() => {
      if (!conn || conn.open) {
        clearInterval(surveillance);
        return;
      }
      const pc = conn.peerConnection;
      const ice = pc ? pc.iceConnectionState : 'en attente';
      handlers.etape?.(`Hôte trouvé, connexion directe en cours (${ice}, ${Math.round((Date.now() - debut) / 1000)} s)…`);
      if (ice === 'failed' || Date.now() - debut > 20000) {
        clearInterval(surveillance);
        handlers.erreur({ type: 'webrtc', ice });
        const c = conn;
        conn = null;
        try { c.close(); } catch { /* déjà fermée */ }
        planifier();
      }
    }, 1000);
    conn.on('open', () => {
      clearInterval(surveillance);
      handlers.connecte();
    });
    conn.on('data', (data) => handlers.message(data));
    conn.on('close', () => {
      handlers.perdu();
      planifier();
    });
    conn.on('error', () => {
      handlers.perdu();
      planifier();
    });
  }

  connecter();

  return {
    envoyer(data) {
      if (conn && conn.open) conn.send(data);
    },
    fermer() {
      arrete = true;
      clearTimeout(essai);
      clearInterval(surveillance);
      if (peer) peer.destroy();
    },
  };
}
