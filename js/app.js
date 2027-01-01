import qrcode from '../vendor/qrcode.mjs?v=0.11.30';
import { ROLES, ROLE_PAR_ID, imageRole, compositionProposee, compositionAleatoire, variationProfil, PROFILS_COMPO, totalComposition } from './roles.js?v=0.11.30';
import { nouveauCode, demarrerHote, rejoindre } from './net.js?v=0.11.30';
import * as H from './hote.js?v=0.11.30';
import * as M from './moteur.js?v=0.11.30';
import { choixBot } from './bots.js?v=0.11.30';
import { sonMort } from './sons.js?v=0.11.30';
import { ecranJeu, jetonEtat, tableRonde } from './jeu-ui.js?v=0.11.30';
import { dire, nuitDuNarrateur, taire, debloquerVoix, activerNarrateur, narrateurActif, narrateurDisponible, voixFrancaises, voixActuelle, choisirVoixParNom, VOIX_BEN, volumeNarrateur, reglerVolume, narrationComplete, choisirNarrationComplete } from './narrateur.js?v=0.11.30';
import { PROFILS, avatar, styleProfil, profilValide, profilAuHasard, initiales } from './profils.js?v=0.11.30';
import { activerJouets } from './jouets.js?v=0.11.30';
import { installerLivret, majLivret } from './livret.js?v=0.11.30';
import { installerLeger } from './leger.js?v=0.11.30';

const $app = document.getElementById('app');

// ---------- Mémoire locale du téléphone ----------

const stockage = {
  lire(cle) {
    try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; }
  },
  ecrire(cle, valeur) {
    try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch { /* navigation privée */ }
  },
  effacer(cle) {
    try { localStorage.removeItem(cle); } catch { /* idem */ }
  },
};

function monToken() {
  let t = stockage.lire('necro-token');
  if (!t) {
    t = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
    stockage.ecrire('necro-token', t);
  }
  return t;
}

const TOKEN = monToken();
const codeDansLien = (new URLSearchParams(location.search).get('partie') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

// ---------- État de l'interface ----------

const ui = {
  ecran: 'accueil', // 'accueil' | 'hote' | 'joueur'
  erreur: null,
  info: null,
  // hôte
  partie: null,
  serveur: null,
  serveurPret: false,
  connexions: new Map(), // token -> conn
  // joueur
  lien: null,
  vue: null,
  connecte: false,
  vueBot: null, // hôte en mode test : bot dont on regarde l'écran
};

// ---------- Outils ----------

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function lienPartie(code) {
  return `${location.origin}${location.pathname}?partie=${code}`;
}

function qrSvg(texte) {
  const qr = qrcode(0, 'M');
  qr.addData(texte);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}

let verrouEcran = null;
async function garderEcranAllume() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      verrouEcran = await navigator.wakeLock.request('screen');
    }
  } catch { /* refusé ou non pris en charge */ }
}
document.addEventListener('visibilitychange', () => {
  if (ui.ecran === 'hote' && document.visibilityState === 'visible') garderEcranAllume();
});

// ---------- Hôte ----------

function connectesHote() {
  return new Set(ui.connexions.keys());
}

function sauverPartie() {
  stockage.ecrire('necro-hote', ui.partie);
}

function diffuser() {
  // Numéro de version de l'état : un joueur qui a raté un message le rattrape à son prochain ping.
  ui.partie.version = (ui.partie.version || 0) + 1;
  sauverPartie();
  const connectes = connectesHote();
  for (const [token, conn] of ui.connexions) {
    if (conn.open) conn.send(H.vuePour(ui.partie, token, connectes));
  }
  render();
}

function lancerHote(partie) {
  ui.ecran = 'hote';
  ui.partie = partie;
  ui.erreur = null;
  ui.serveurPret = false;
  ui.connexions = new Map();
  sauverPartie();
  garderEcranAllume();
  history.replaceState(null, '', location.pathname);

  ui.serveur = demarrerHote(partie.code, {
    ouvert() {
      ui.serveurPret = true;
      ui.erreur = null;
      render();
      if (ui.partie?.jeu) {
        // Reprise après rechargement : on relance les minuteurs de l'étape en cours.
        pilote.etapeId = null;
        piloter();
      }
    },
    message(conn, data) {
      if (!data || typeof data !== 'object') return;
      if (data.t === 'entrer') {
        const r = H.accueillir(ui.partie, String(data.token || ''), String(data.nom || ''), data.pronom, data.profil);
        if (!r.ok) {
          conn.send({ t: 'refus', raison: r.raison });
          setTimeout(() => conn.close(), 500);
          return;
        }
        const ancienne = ui.connexions.get(data.token);
        if (ancienne && ancienne !== conn) ancienne.close();
        conn.metadata = { token: data.token };
        ui.connexions.set(data.token, conn);
        diffuser();
      } else if (data.t === 'place') {
        // Un joueur a fait glisser sa carte jusqu'à sa place autour de la table.
        const token = conn.metadata && conn.metadata.token;
        if (token && H.placerA(ui.partie, token, data.index)) diffuser();
      } else if (data.t === 'action') {
        const token = conn.metadata && conn.metadata.token;
        if (!token || ui.connexions.get(token) !== conn) return;
        agir(token, data.etape, M.traduireReponse(ui.partie, data.reponse));
      }
    },
    ping(conn, data) {
      const token = conn.metadata && conn.metadata.token;
      if (!token || ui.connexions.get(token) !== conn) return;
      if (data.v !== ui.partie.version) conn.send(H.vuePour(ui.partie, token, connectesHote()));
    },
    deconnexion(conn) {
      const token = conn.metadata && conn.metadata.token;
      if (token && ui.connexions.get(token) === conn) {
        ui.connexions.delete(token);
        diffuser();
      }
    },
    erreur(err) {
      if (err && err.type === 'unavailable-id') {
        ui.serveur.fermer();
        if (ui.partie.phase === 'salon' && ui.partie.joueurs.length === 1) {
          // Code déjà pris par une autre partie : on en tire un autre, personne ne l'a encore vu.
          ui.partie.code = nouveauCode();
          lancerHote(ui.partie);
        } else {
          ui.erreur = `Le code ${partie.code} est utilisé par une autre partie. Ferme cette partie et crées-en une nouvelle.`;
          render();
        }
        return;
      }
      if (err && err.type === 'network') {
        ui.erreur = 'Connexion au relais perdue. Vérifie ta connexion internet ; je réessaie toutes les 2 secondes.';
        ui.serveurPret = false;
        render();
      }
    },
  });
  render();
}

// ---------- Pilotage de la partie (hôte) ----------

const pilote = { etapeId: null, precedente: null, minuteries: [], bots: new Set() };

function viderMinuteries() {
  pilote.minuteries.forEach(clearTimeout);
  pilote.minuteries = [];
  pilote.bots.clear();
}

// Une action d'un joueur (réseau, bot ou l'hôte lui-même) sur l'étape `etapeId`.
function agir(token, etapeId, reponse) {
  const jeu = ui.partie?.jeu;
  if (!jeu || !jeu.courant || jeu.courant.id !== etapeId) return { ok: false };
  const r = M.repondre(ui.partie, token, reponse);
  if (r.ok) {
    diffuser();
    piloter();
  }
  return r;
}

function avancerEtape(etapeId, ecoule = false) {
  const jeu = ui.partie?.jeu;
  if (!jeu || !jeu.courant || (etapeId && jeu.courant.id !== etapeId)) return;
  M.avancer(ui.partie, ecoule);
  diffuser();
  piloter();
}

function planifierBots(e) {
  for (const t of e.acteurs || []) {
    const x = ui.partie.joueurs.find((y) => y.token === t);
    if (!x || !x.estBot || e.reponses[t] !== undefined || pilote.bots.has(`${e.id}:${t}`)) continue;
    pilote.bots.add(`${e.id}:${t}`);
    let delai = e.type === 'vote' || e.type === 'election' ? 2000 + Math.random() * 6000 : 2500 + Math.random() * 3500;
    // Bots contrôlés par l'hôte : ils attendent 30 s qu'il joue à leur place avant d'agir seuls.
    if (ui.partie.reglages?.controleBots && !e.verification) delai = 30000;
    pilote.minuteries.push(setTimeout(() => {
      const c = ui.partie?.jeu?.courant;
      if (!c || c.id !== e.id) return;
      const r = choixBot(ui.partie, t);
      if (r === null) return; // le bot laisse passer (Servante) : le minuteur de l'étape s'en charge
      agir(t, e.id, r);
    }, delai));
  }
}

// Appelé après chaque changement : dit les textes du narrateur et lance les minuteurs de l'étape.
function piloter() {
  const jeu = ui.partie?.jeu;
  const e = jeu?.courant;
  if (!e || ui.ecran !== 'hote') return;
  if (e.id === pilote.etapeId) {
    planifierBots(e);
    return;
  }
  viderMinuteries();
  nuitDuNarrateur(jeu.nuit);
  const prec = pilote.precedente;
  pilote.etapeId = e.id;
  pilote.precedente = { type: e.type, voixFin: e.voixFin || null };
  const textes = [];
  // Ben (31/12) : en narration réduite, rien une fois le village réveillé (seulement la nuit).
  const reduite = !narrationComplete();
  const deNuit = (x) => ['nuit', 'intro-oeil'].includes(x.type) || (x.type === 'voix' && !x.phrase);
  if (prec && prec.voixFin && !(prec.type === 'nuit' && e.type === 'resultat') && (!reduite || ['nuit', 'resultat'].includes(prec.type))) textes.push(prec.voixFin);
  if (e.voix && (!reduite || deNuit(e))) textes.push(e.voix);
  const id = e.id;
  (async () => {
    for (const t of textes) {
      if (ui.partie?.jeu?.courant?.id !== id) return;
      await dire(t, (signal) => {
        const c = ui.partie?.jeu?.courant;
        if (signal !== 'corbeau' || c?.id !== id) return;
        c.corbeauVu = true;
        diffuser();
      });
    }
    const c = ui.partie?.jeu?.courant;
    if (!c || c.id !== id) return;
    c.debut = Date.now();
    diffuser();
    let duree = c.duree;
    if (c.type === 'nuit' && !c.factice && c.acteurs.length) duree = c.verification ? 30000 : 120000; // filet pour agir (30 s pour vérifier son état)
    // L'étape attend la fin de son annonce avant de passer à la suivante.
    let annonce = null;
    if (duree) pilote.minuteries.push(setTimeout(async () => { await annonce; avancerEtape(id, true); }, duree));
    // Annonce placée au bon moment dans l'étape (ex. le rôle du condamné quand sa carte se retourne).
    if (c.voixPlus && (!reduite || deNuit(c))) pilote.minuteries.push(setTimeout(() => { if (ui.partie?.jeu?.courant?.id === id) annonce = dire(c.voixPlus.texte); }, c.voixPlus.delai));
    for (const r of reduite ? [] : c.rappels || []) pilote.minuteries.push(setTimeout(() => { if (ui.partie?.jeu?.courant?.id === id) dire(r.voix); }, duree - r.reste));
    planifierBots(c);
  })();
}

// Choix de la voix du narrateur parmi les voix françaises de l'appareil.
function choixVoix() {
  const liste = voixFrancaises();
  const actuelle = voixActuelle();
  const options = `<option value="${VOIX_BEN}" ${actuelle === VOIX_BEN ? 'selected' : ''}>Benjamin (voix enregistrée)</option>` + liste.map((v) => `<option value="${esc(v.name)}" ${v.name === actuelle ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})${v.localService ? '' : ' · en ligne'}</option>`).join('');
  return `
        <div class="ligne choix-voix">
          <label for="voix-narrateur">Voix du narrateur</label>
          <select id="voix-narrateur" data-action="choisir-voix">${options}</select>
          <button class="mini" data-action="tester-voix" aria-label="Écouter la voix">▶</button>
        </div>
        ${curseurVolume()}
        <label class="case"><input type="checkbox" data-action="narration-complete" ${narrationComplete() ? 'checked' : ''}> Narration complète (sinon, seulement les réveils et les rendormis de la nuit)</label>`;
}

function curseurVolume() {
  return `<div class="ligne volume-narrateur"><label for="volume-narrateur">Volume</label><input id="volume-narrateur" type="range" min="0" max="200" step="5" value="${Math.round(volumeNarrateur() * 100)}" aria-label="Volume du narrateur"></div>`;
}

const minuterieContinuer = { id: null };
function barreHote() {
  const jeu = ui.partie?.jeu;
  const e = jeu?.courant;
  if (!e) return '';
  const boutons = [];
  if (e.type === 'matin') boutons.push('<button class="btn" data-action="continuer">Continuer</button>');
  // Ben (25/12) : un clic trop tôt sur « Continuer » coupait l'animation du podium pour tout le monde.
  // Sur les écrans animés, le bouton n'apparaît qu'une fois l'animation terminée.
  if (e.type === 'revelation' || e.type === 'depouillement' || e.type === 'maire') {
    const finAnim = e.type === 'depouillement' ? (M.debutPremier(e.classement?.length || 1) + (e.mort ? 9 : 4)) * 1000
      : e.type === 'maire' ? 3000 : (e.egalite ? 7500 : 5000);
    const reste = e.debut ? finAnim - (Date.now() - e.debut) : finAnim;
    if (e.debut && reste <= 0) boutons.push('<button class="btn" data-action="continuer">Continuer</button>');
    else if (e.debut && minuterieContinuer.id !== e.id) {
      minuterieContinuer.id = e.id;
      setTimeout(() => { if (ui.partie?.jeu?.courant?.id === e.id) render(); }, reste + 50);
    }
  }
  if (e.type === 'debat') boutons.push('<button class="btn" data-action="continuer">Passer au vote</button>');
  if (e.type === 'vote' || e.type === 'election') boutons.push('<button class="btn secondaire" data-action="continuer">Clore le vote</button>');
  if (e.type === 'fin') boutons.push('<button class="btn" data-action="retour-salon">Revenir au salon</button>');
  const nuit = ['nuit', 'resultat', 'voix'].includes(e.type);
  let selecteur = '';
  if (ui.partie.reglages?.controleBots) {
    const onglets = ui.partie.joueurs.map((x, i) => {
      if (!x.estHote && !x.estBot) return '';
      const token = x.estHote ? null : x.token;
      const actif = (ui.vueBot || null) === token;
      const aJouer = ((e.acteurs || []).includes(x.token) && e.reponses[x.token] === undefined)
        || (e.type === 'nuit' && e.infectes && x.vivant && x.etat === 'infecte');
      return `<button class="onglet ${actif ? 'actif' : ''} ${aJouer ? 'a-jouer' : ''} ${x.vivant === false ? 'mort' : ''}" data-action="voir-bot" data-token="${x.estHote ? '' : esc(x.token)}"><img class="mini-jeton" src="jetons/${jetonEtat(x.role, x.etat)}.webp" alt="">${x.estHote ? 'Moi' : esc(x.nom)}</button>`;
    }).join('');
    selecteur = `<div class="onglets">${onglets}</div>`;
  }
  return `
    <section class="barre-hote ${nuit && !ui.partie.reglages?.controleBots ? 'discrete' : ''}">
      ${selecteur}
      ${boutons.join('')}
      <div class="ligne">
        ${narrateurDisponible() ? `<button class="mini large" data-action="voix">${narrateurActif() ? '🔊 Voix' : '🔇 Muet'}</button>${curseurVolume()}` : ''}
        ${nuit || ['emporte', 'succession', 'departage', 'servante'].includes(e.type) ? '<button class="mini large" data-action="debloquer">Débloquer</button>' : ''}
      </div>
    </section>`;
}

function quitterHote() {
  if (ui.serveur) ui.serveur.fermer();
  ui.serveur = null;
  ui.partie = null;
  stockage.effacer('necro-hote');
  ui.ecran = 'accueil';
  render();
}

// ---------- Joueur ----------

function lancerJoueur(code, nom) {
  ui.ecran = 'joueur';
  ui.erreur = null;
  ui.vue = null;
  ui.connecte = false;
  stockage.ecrire('necro-rejoint', { code, nom });
  history.replaceState(null, '', `${location.pathname}?partie=${code}`);

  ui.lien = rejoindre(code, {
    connecte() {
      ui.connecte = true;
      ui.erreur = null;
      ui.lien.envoyer({ t: 'entrer', token: TOKEN, nom, pronom: monPronom(), profil: monProfil() });
      render();
    },
    message(data) {
      if (!data || typeof data !== 'object') return;
      if (data.t === 'etat') {
        ui.vue = data;
        render();
      } else if (data.t === 'refus') {
        ui.lien.fermer();
        ui.lien = null;
        stockage.effacer('necro-rejoint');
        ui.ecran = 'accueil';
        ui.erreur = data.raison;
        render();
      }
    },
    perdu() {
      ui.connecte = false;
      render();
    },
    version() {
      return ui.vue?.v;
    },
    etape(texte) {
      if (ui.connecte) return;
      ui.erreur = texte;
      render();
    },
    erreur(err) {
      if (err && err.type === 'webrtc') {
        ui.erreur = 'Connexion impossible pour le moment. Nouvel essai…';
      } else if (err && err.type === 'peer-unavailable') {
        ui.erreur = `Aucune partie ${code} ouverte pour l'instant. Vérifie le code ; j'attends que l'hôte apparaisse.`;
      } else if (err && err.type === 'network') {
        ui.erreur = 'Connexion au relais impossible. Vérifie ta connexion internet ; je réessaie.';
      }
      ui.connecte = false;
      render();
    },
  });
  render();
}

function quitterJoueur() {
  if (ui.lien) ui.lien.fermer();
  ui.lien = null;
  ui.vue = null;
  stockage.effacer('necro-rejoint');
  ui.ecran = 'accueil';
  history.replaceState(null, '', location.pathname);
  render();
}

// ---------- Vues ----------

function vueAccueil() {
  const prenom = stockage.lire('necro-prenom') || '';
  const hoteSauve = stockage.lire('necro-hote');
  const rejoint = stockage.lire('necro-rejoint');
  const reprise = [];
  if (hoteSauve && hoteSauve.code) {
    reprise.push(`<button class="btn secondaire" data-action="reprendre-hote">Reprendre ma partie ${esc(hoteSauve.code)} (hôte)</button>`);
  }
  if (rejoint && rejoint.code && !codeDansLien) {
    reprise.push(`<button class="btn secondaire" data-action="reprendre-joueur">Revenir dans la partie ${esc(rejoint.code)}</button>`);
  }

  return `
    <header class="titre">
      <span class="titre-img"><img src="cartes/necromancien.webp" alt="" draggable="false"></span>
      <h1>L'éveil du Nécromancien</h1>
    </header>
    ${ui.erreur ? `<p class="alerte">${esc(ui.erreur)}</p>` : ''}
    <section class="panneau">
      <label for="prenom">Ton prénom</label>
      <input id="prenom" maxlength="20" autocomplete="given-name" value="${esc(prenom)}" placeholder="Ex. : Ben">
      <div class="choix-pronom" role="radiogroup" aria-label="Pronom">
        <span>Le narrateur dit :</span>
        ${['il', 'elle'].map((p) => `<label class="case"><input type="radio" name="pronom" value="${p}" ${(stockage.lire('necro-pronom') || 'il') === p ? 'checked' : ''}> ${p}</label>`).join('')}
      </div>
      <label>Ta couleur à table</label>
      <div class="choix-profil" role="radiogroup" aria-label="Couleur du profil">
        ${PROFILS.map((p) => `<label class="pastille" title="${p.nom}"><input type="radio" name="profil" value="${p.id}" ${monProfil() === p.id ? 'checked' : ''}><span style="${styleProfil(p.id)}">${esc(initiales(prenom))}</span></label>`).join('')}
      </div>
    </section>
    ${codeDansLien ? `
      <section class="panneau">
        <p>Tu es invité dans la partie <strong class="code-inline">${esc(codeDansLien)}</strong>.</p>
        <button class="btn" data-action="rejoindre" data-code="${esc(codeDansLien)}">Rejoindre la partie</button>
      </section>
    ` : `
      <section class="panneau">
        <button class="btn" data-action="creer">Créer une partie</button>
      </section>
      <section class="panneau">
        <label for="code">Rejoindre avec un code</label>
        <div class="ligne">
          <input id="code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="ABCD" class="champ-code">
          <button class="btn" data-action="rejoindre">Rejoindre</button>
        </div>
      </section>
    `}
    ${reprise.length ? `<section class="panneau">${reprise.join('')}</section>` : ''}
  `;
}

// Table du salon, vue depuis la place de l'hôte (en bas) : c'est le repère commun.
// Chacun fait glisser sa carte autour du cercle jusqu'à sa vraie place ; l'hôte peut placer
// n'importe qui (bots compris), lui-même ne bouge pas.
function placesAutourDeLaTable(joueurs, moi, { hote = false } = {}) {
  const n = joueurs.length;
  if (n < 2) return '';
  const table = tableRonde(n, 0, (i) => {
    const mobile = i !== 0 && (hote || i === moi);
    return `
    <div class="siege ${i === moi ? 'moi' : ''} ${mobile ? 'mobile' : ''}" data-cle="${esc(joueurs[i].nom)}" ${mobile ? `data-glisser="${i}"` : ''}>
      ${avatar(joueurs[i].nom, joueurs[i].profil)}
      <span class="nom-place">${esc(joueurs[i].nom)}</span>
      ${i === 0 ? '<span class="etiquette">hôte</span>' : i === moi ? '<span class="etiquette">toi</span>' : ''}
    </div>`;
  });
  return `
    <section class="panneau">
      <h2>Autour de la table</h2>
      <p class="note">${hote
        ? 'Tu es en bas du cercle. Chaque joueur fait glisser sa carte jusqu’à sa vraie place autour de toi ; tu peux aussi déplacer n’importe qui (les bots par exemple).'
        : 'L’hôte est en bas du cercle. Fais glisser ta carte jusqu’à ta vraie place autour de la table, par rapport à lui.'}</p>
      <div class="table-salon">${table}</div>
    </section>`;
}

function listeJoueurs(joueurs, { retirable = false, rolesBots = false } = {}) {
  return `
    <ul class="joueurs">
      ${joueurs.map((j) => `
        <li>
          <span class="pastille ${j.connecte ? 'ok' : ''}" title="${j.connecte ? 'Connecté' : 'Déconnecté'}"></span>
          <span class="nom">${esc(j.nom)}</span>
          ${j.estHote ? '<span class="etiquette">hôte</span>' : ''}
          ${j.estBot ? `<span class="etiquette bot">bot${rolesBots && j.role ? ` · ${esc(ROLE_PAR_ID[j.role].nom)}` : ''}</span>` : ''}
          ${retirable && !j.estHote ? `<button class="mini" data-action="retirer" data-token="${esc(j.token)}" aria-label="Retirer ${esc(j.nom)}">✕</button>` : ''}
        </li>`).join('')}
    </ul>
  `;
}

function vueCarte(roleId, nom) {
  const role = ROLE_PAR_ID[roleId];
  return `
    <section class="panneau centre">
      <p class="consigne">Ta carte, ${esc(nom)}. <strong>Garde le doigt appuyé</strong> pour la voir, à l'abri des regards.</p>
      <div class="carte" data-carte>
        <div class="retournement">
          <img class="face verso" src="cartes/verso.webp" alt="Dos de carte" draggable="false">
          <img class="face recto" src="${imageRole(roleId)}" alt="" draggable="false">
        </div>
      </div>
      <div class="description" data-description>
        <h2>${esc(role.nom)}${role.nomInfecte ? ` <small>/ ${esc(role.nomInfecte)}</small>` : ''}</h2>
        <p class="classe">${esc(role.classe)}</p>
        <p>${esc(role.pouvoir)}</p>
      </div>
    </section>
  `;
}

function vueHote() {
  const p = ui.partie;
  const connectes = connectesHote();
  const joueurs = p.joueurs.map((j) => ({ ...j, connecte: j.estHote || j.estBot || connectes.has(j.token) }));
  const nbBots = p.joueurs.filter((j) => j.estBot).length;
  const lien = lienPartie(p.code);

  if (p.phase === 'jeu') {
    const moi = p.joueurs.find((j) => j.estHote);
    if (ui.vueBot && !p.reglages?.controleBots) ui.vueBot = null;
    const vue = M.vueJeu(p, ui.vueBot || moi.token);
    const rolesBots = {};
    const etatTexte = { sain: 'sain', infecte: 'infecté', folie: 'en folie' };
    p.joueurs.forEach((j, i) => {
      // Mode test avec contrôle des bots : l'hôte voit aussi l'état de chacun.
      if (p.reglages?.controleBots) rolesBots[i] = `${M.nomAffiche(j)} · ${etatTexte[j.etat] || j.etat}`;
      else if (j.estBot) rolesBots[i] = M.nomAffiche(j);
    });
    const bandeauBot = ui.vueBot ? `<p class="bandeau">Tu vois l'écran de ${esc(p.joueurs.find((j) => j.token === ui.vueBot)?.nom)} et tu joues à sa place.</p>` : '';
    return `${ui.erreur ? `<p class="alerte">${esc(ui.erreur)}</p>` : ''}${ecranJeu(vue, selectionPour(vue), { hote: barreHote() + bandeauBot, rolesBots })}
      ${p.jeu?.vainqueur ? '' : '<section class="panneau sortie"><button class="btn secondaire" data-action="interrompre">Interrompre la partie</button></section>'}`;
  }

  if (p.phase === 'cartes') {
    const moi = p.joueurs.find((j) => j.estHote);
    const r = p.reglages || {};
    return `
      ${bandeauHote()}
      ${vueCarte(moi.role, moi.nom)}
      <section class="panneau">
        <h2>Réglages de la partie</h2>
        <label class="case"><input type="checkbox" data-action="reglage" data-cle="sansMaire" ${r.sansMaire ? '' : 'checked'} data-inverse="1"> Élire un Maire (il tranche les égalités ; sinon, second vote rapide)</label>
        ${p.joueurs.some((j) => j.estBot) ? `<label class="case"><input type="checkbox" data-action="reglage" data-cle="controleBots" ${r.controleBots ? 'checked' : ''}> Mode test : voir l'écran des bots et jouer à leur place</label>` : ''}
        <div class="ligne reglage-bots">
          <label>Débat et vote</label>
          <button class="mini" data-action="debat-moins">−</button>
          <span class="nombre">${(r.minuteurDebat || 180) / 60} min</span>
          <button class="mini" data-action="debat-plus">+</button>
        </div>
        ${choixVoix()}
        <button class="btn" data-action="lancer-jeu">Lancer la partie</button>
        <p class="note">Le narrateur parle depuis ce téléphone : monte le son.</p>
      </section>
      <section class="panneau">
        <h2>Joueurs</h2>
        ${listeJoueurs(joueurs, { rolesBots: true })}
        <button class="btn secondaire" data-action="retour-salon">Revenir au salon et redistribuer</button>
      </section>
    `;
  }

  const total = totalComposition(p.composition);
  const probleme = H.problemeDistribution(p);
  const avertissement = !probleme && p.joueurs.length < H.MIN_JOUEURS_CONSEILLE
    ? `<p class="note">Moins de ${H.MIN_JOUEURS_CONSEILLE} joueurs : très bien pour tester, un peu juste pour jouer.</p>` : '';

  return `
    ${bandeauHote()}
    <section class="panneau centre">
      <p class="consigne">Code de la partie</p>
      <p class="code">${esc(p.code)}</p>
      <div class="qr">${qrSvg(lien)}</div>
      <p class="note">Les joueurs scannent ce QR code, ou ouvrent l'app et tapent le code.</p>
      <button class="btn secondaire" data-action="copier-lien">Copier le lien d'invitation</button>
    </section>
    <section class="panneau">
      <h2>Joueurs <span class="compteur">${p.joueurs.length}</span></h2>
      ${listeJoueurs(joueurs, { retirable: true })}
    </section>
    ${placesAutourDeLaTable(p.joueurs, p.joueurs.findIndex((j) => j.estHote), { hote: true })}
    <section class="panneau">
      <label class="case">
        <input type="checkbox" data-action="mode-test" ${nbBots ? 'checked' : ''}>
        Mode test : compléter avec des bots
      </label>
      ${nbBots ? `
        <div class="ligne reglage-bots">
          <label>Nombre total de joueurs</label>
          <button class="mini" data-action="bots-moins" aria-label="Un joueur de moins">−</button>
          <span class="nombre">${p.joueurs.length}</span>
          <button class="mini" data-action="bots-plus" ${p.joueurs.length >= H.MAX_JOUEURS ? 'disabled' : ''} aria-label="Un joueur de plus">+</button>
        </div>
        <p class="note">${nbBots} bot${nbBots > 1 ? 's' : ''}. Leurs rôles s'affichent sur ton écran après la distribution, pour suivre la partie de test.</p>
      ` : ''}
    </section>
    <section class="panneau">
      <h2>Cartes en jeu <span class="compteur ${total === p.joueurs.length ? 'ok' : ''}">${total} / ${p.joueurs.length}</span></h2>
      <p class="note">Composition proposée pour ${p.joueurs.length} joueurs :</p>
      <div class="profils-compo">
        ${PROFILS_COMPO.map((pr) => `<button class="mini-btn ${ui.profilCompo === pr.id ? 'actif' : ''}" data-action="proposer" data-profil="${pr.id}">${esc(pr.nom)}</button>`).join('')}
        <button class="mini-btn ${ui.profilCompo === 'aleatoire' ? 'actif' : ''}" data-action="composition-aleatoire">🎲 Aléatoire</button>
      </div>
      ${ui.profilCompo ? `<p class="note">${esc(ui.profilCompo === 'aleatoire' ? 'Une sélection au hasard, mais jouable : toujours un rôle d’enquête, pas trop de rôles qui infectent.' : (PROFILS_COMPO.find((x) => x.id === ui.profilCompo)?.description || '') + ' Clique encore pour une variante.')}</p>` : ''}
      <ul class="roles">
        ${ROLES.map((r) => {
          const n = p.composition[r.id] || 0;
          return `
            <li class="${n ? 'actif' : ''}">
              <img src="${imageRole(r.id)}" alt="" draggable="false">
              <span class="nom">${esc(r.nom)}</span>
              <span class="reglage">
                <button class="mini" data-action="moins" data-role="${r.id}" ${n === 0 ? 'disabled' : ''} aria-label="Retirer un ${esc(r.nom)}">−</button>
                <span class="nombre">${n}</span>
                <button class="mini" data-action="plus" data-role="${r.id}" ${r.unique && n >= 1 ? 'disabled' : ''} aria-label="Ajouter un ${esc(r.nom)}">+</button>
              </span>
            </li>`;
        }).join('')}
      </ul>
      ${probleme ? `<p class="note">${esc(probleme)}</p>` : avertissement}
      <button class="btn" data-action="distribuer" ${probleme ? 'disabled' : ''}>Distribuer les cartes</button>
    </section>
    <section class="panneau">
      <button class="btn danger" data-action="fermer-partie">Fermer la partie</button>
    </section>
  `;
}

function bandeauHote() {
  const etat = ui.erreur
    ? `<p class="alerte">${esc(ui.erreur)}</p>`
    : (ui.serveurPret ? '<p class="bandeau discret">Partie ouverte ✓</p>' : '<p class="bandeau">Ouverture de la partie…</p>');
  return `${etat}<p class="bandeau discret">Garde cet écran ouvert : ton téléphone héberge la partie.</p>`;
}

function vueJoueur() {
  const v = ui.vue;
  const statut = ui.connecte ? '' : `<p class="bandeau">${ui.erreur ? esc(ui.erreur) : 'Connexion à la partie…'}</p>`;
  if (!v) {
    return `
      ${statut}
      <section class="panneau centre"><p>Connexion à la partie ${esc(stockage.lire('necro-rejoint')?.code || '')}…</p></section>
      <section class="panneau"><button class="btn secondaire" data-action="quitter">Annuler</button></section>
    `;
  }
  if (v.phase === 'jeu' && v.jeu) {
    return `${statut}${ecranJeu(v.jeu, selectionPour(v.jeu))}
      <section class="panneau sortie"><button class="btn secondaire" data-action="quitter-confirme">Quitter la partie</button></section>`;
  }
  if (v.phase === 'cartes' && v.moi && v.moi.role) {
    return `
      ${statut}
      ${vueCarte(v.moi.role, v.moi.nom)}
      <section class="panneau">
        <h2>Joueurs</h2>
        ${listeJoueurs(v.joueurs)}
      </section>
      <section class="panneau sortie"><button class="btn secondaire" data-action="quitter-confirme">Quitter la partie</button></section>
    `;
  }
  return `
    ${statut}
    <section class="panneau centre">
      <p class="consigne">Partie</p>
      <p class="code">${esc(v.code)}</p>
      <p>Bienvenue, <strong>${esc(v.moi?.nom)}</strong>. L'hôte va bientôt distribuer les cartes.</p>
    </section>
    <section class="panneau">
      <h2>Joueurs <span class="compteur">${v.joueurs.length}</span></h2>
      ${listeJoueurs(v.joueurs)}
    </section>
    ${placesAutourDeLaTable(v.joueurs, v.moi?.place ?? 0)}
    <section class="panneau"><button class="btn secondaire" data-action="quitter">Quitter la partie</button></section>
  `;
}

const VERSION = '0.11.30';

function render() {
  let html;
  if (ui.ecran === 'hote') html = vueHote();
  else if (ui.ecran === 'joueur') html = vueJoueur();
  else html = vueAccueil();
  // Ben : une mise à jour (un vote de plus…) ne doit pas couper une animation en cours.
  // On ne remplace donc que les morceaux de l'écran qui ont réellement changé.
  const modele = document.createElement('template');
  modele.innerHTML = `${html}<p class="version">version ${VERSION}</p>`;
  majDOM($app, modele.content);
  animerPlaces();
  figerAnimations();
  ambiance();
  glasSiJeMeurs();
  majLivret();
}

// Ben : quand l'ordre des places change, les cartes glissent jusqu'à leur nouvelle place
// au lieu de sauter d'un coup (positions relatives à la table, pour ignorer le défilement).
let placesConnues = new Map();
let placesAvant = null;
function positionsPlaces(racine) {
  const m = new Map();
  for (const table of (racine.matches?.('.table-ronde') ? [racine] : racine.querySelectorAll('.table-ronde'))) {
    const t = table.getBoundingClientRect();
    for (const el of table.querySelectorAll('[data-cle]')) {
      const r = el.getBoundingClientRect();
      m.set(el.dataset.cle, { x: r.left - t.left, y: r.top - t.top });
    }
  }
  return m;
}
function animerPlaces() {
  const maintenant = positionsPlaces($app);
  const avant = placesAvant || placesConnues;
  placesAvant = null;
  for (const el of $app.querySelectorAll('.table-ronde [data-cle]')) {
    const a = avant.get(el.dataset.cle);
    const b = maintenant.get(el.dataset.cle);
    if (!a || !b) continue;
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3, .7, .3, 1.05)' });
  }
  placesConnues = maintenant;
}

const sources = new WeakMap();
const attributs = (el) => [...el.attributes].map((a) => `${a.name}=${a.value}`).join('\u0001');
function memoriser(n) {
  if (n.nodeType !== 1) return;
  sources.set(n, { html: n.outerHTML, attrs: attributs(n) });
  for (const c of n.children) memoriser(c);
}
function majDOM(ancien, nouveau) {
  const anciens = [...ancien.childNodes];
  const nouveaux = [...nouveau.childNodes];
  for (let i = 0; i < Math.max(anciens.length, nouveaux.length); i++) {
    const o = anciens[i];
    const n = nouveaux[i];
    if (!n) { o.remove(); continue; }
    if (!o) { memoriser(n); ancien.appendChild(n); continue; }
    if (o.nodeType === 3 && n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; continue; }
    const s = o.nodeType === 1 && n.nodeType === 1 && o.tagName === n.tagName ? sources.get(o) : null;
    if (!s) { memoriser(n); o.replaceWith(n); continue; }
    const html = n.outerHTML;
    if (s.html === html) continue; // identique : on n'y touche pas, l'animation continue
    const attrs = attributs(n);
    if (s.attrs !== attrs) {
      for (const a of [...o.attributes]) if (!n.hasAttribute(a.name)) o.removeAttribute(a.name);
      for (const a of n.attributes) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    }
    sources.set(o, { html, attrs });
    majDOM(o, n);
  }
}

// Le glas sonne sur mon téléphone au moment où ma mort est révélée (au réveil, ou après le vote).
let mortSonnee = false;
function glasSiJeMeurs() {
  let moi = null;
  let etape = null;
  if (ui.ecran === 'joueur') { moi = ui.vue?.jeu?.moi; etape = ui.vue?.jeu?.etape; }
  else if (ui.ecran === 'hote' && ui.partie?.jeu) {
    const v = M.vueJeu(ui.partie, ui.partie.joueurs.find((j) => j.estHote).token);
    moi = v?.moi; etape = v?.etape;
  }
  if (!moi) return;
  // Choisi par le Maire : le glas sonne quand sa carte se retourne.
  if (etape?.type === 'revelation' && etape.revelation?.egalite && etape.revelation.joueur === moi.id) {
    if (!mortSonnee && etape.debut) {
      mortSonnee = true;
      setTimeout(sonMort, 2900);
    }
    return;
  }
  // Condamné au vote : le glas sonne quand sa carte se retourne, à la fin de l'animation du vote.
  if (etape?.type === 'depouillement' && etape.depouillement?.mort?.joueur === moi.id) {
    if (!mortSonnee && etape.debut) {
      mortSonnee = true;
      setTimeout(sonMort, (M.debutPremier(etape.depouillement.classement.length) + M.T_RETOURNE_APRES + 0.5) * 1000);
    }
    return;
  }
  if (moi.vivant) { mortSonnee = false; return; }
  if (mortSonnee) return;
  mortSonnee = true;
  // Après le vote, on attend que la carte se soit retournée.
  setTimeout(sonMort, etape?.type === 'revelation' ? 1300 : 300);
}

// Fond nuit / jour et œil animé qui s'ouvre quand on peut ouvrir les yeux.
// Œil dans la DA des cartes : aplats, papier ocre, cadre noir, iris bleu/vert comme le verso.
const OEIL_SVG = `
<svg viewBox="-62 -36 124 72" aria-hidden="true">
  <defs>
    <clipPath id="amande"><path d="M-56 0 L-30 -22 L0 -30 L30 -22 L56 0 L30 22 L0 30 L-30 22Z"/></clipPath>
  </defs>
  <g clip-path="url(#amande)">
    <rect class="blanc" x="-62" y="-36" width="124" height="72"/>
    <g class="regard">
      <circle class="iris" r="19"/>
      <circle r="19" fill="none" stroke="#000" stroke-width="3"/>
      <g class="parallaxe">
        <path class="pupille ronde" d="M0 -11 C4 -11 5.5 -6 5.5 0 C5.5 6 4 11 0 11 C-4 11 -5.5 6 -5.5 0 C-5.5 -6 -4 -11 0 -11Z" fill="#000"/>
        <path class="pupille losange" d="M0 -13 L4 0 L0 13 L-4 0Z" fill="#000"/>
        <path class="pupille losange-doux" d="M0 -12.5 Q3.2 -6 4.6 0 Q3.2 6 0 12.5 Q-3.2 6 -4.6 0 Q-3.2 -6 0 -12.5Z" fill="#000"/>
      </g>
    </g>
    <path class="paupiere haut" d="M-62 -37 H62 V1 H-62Z"/>
    <path class="paupiere bas" d="M-62 -1 H62 V37 H-62Z"/>
    <path class="clignement haut" d="M-62 -36 H62 V0 H-62Z"/>
    <path class="clignement bas" d="M-62 0 H62 V36 H-62Z"/>
  </g>
  <path class="contour" d="M-56 0 L-30 -22 L0 -30 L30 -22 L56 0 L30 22 L0 30 L-30 22Z" fill="none" stroke="#000" stroke-width="5" stroke-linejoin="round"/>
</svg>`;
let $oeil = null;
let transitionAmbiance = 0;
let finTransition = null;
let finRendort = null;
// Recalcule la composition quand le nombre de joueurs change, avec le dernier profil choisi.
function recomposer(p) {
  if (ui.profilCompo === 'aleatoire') return compositionAleatoire(p.joueurs.length);
  return compositionProposee(p.joueurs.length, ui.profilCompo || 'equilibre');
}

let introJouee = null;
// Ben (25/12) : au lever du jour, un œil neutre (qui ne dévoile aucun rôle) s'ouvre puis s'efface
// pour laisser la place à l'écran ; à la tombée de la nuit, l'inverse : il apparaît ouvert et se ferme.
let $passage = null;
let minuteriesPassage = [];
function oeilDePassage(mode) {
  if (!$passage) {
    $passage = document.createElement('div');
    $passage.className = 'oeil passage neutre';
    $passage.dataset.etat = 'sain';
    $passage.dataset.blanc = 'sain';
    $passage.innerHTML = OEIL_SVG;
    document.body.appendChild($passage);
  }
  minuteriesPassage.forEach(clearTimeout);
  const plus = (ms, f) => minuteriesPassage.push(setTimeout(f, ms));
  // Ben (25/12) : un mort a déjà son œil de mort la nuit ; pas de second œil. Le sien apparaît
  // seul, en fondu, avec le reste de l'écran.
  if (mode === 'nuit' && $app.querySelector('.place-oeil')?.dataset.oeil === 'mort') {
    $passage.className = 'oeil passage neutre';
    if ($oeil) {
      $oeil.classList.add('retenu');
      plus(3600, () => $oeil?.classList.remove('retenu'));
    }
    return;
  }
  // Aspect du joueur (rôle et état), comme son œil de la nuit.
  const moi = vueCourante()?.moi;
  const etat = moi?.etat || 'sain';
  const blanc = moi?.role === 'necromancien' ? 'necro' : etat;
  $passage.dataset.etat = etat;
  $passage.dataset.blanc = blanc;
  if (mode === 'jour') {
    // Lever : l'œil du joueur s'ouvre, prend vite l'aspect neutre, puis s'efface.
    $passage.className = 'oeil passage';
    void $passage.offsetWidth;
    $passage.classList.add('visible', 'ouvert');
    plus(900, () => $passage.classList.add('neutre'));
    plus(2900, () => $passage.classList.remove('visible'));
    plus(3800, () => $passage.classList.remove('ouvert'));
  } else {
    // Coucher : l'œil neutre est déjà ouvert, prend vite l'aspect du joueur en se fermant.
    $passage.className = 'oeil passage neutre fixe ouvert';
    void $passage.offsetWidth;
    $passage.classList.add('visible');
    plus(1300, () => { $passage.classList.remove('neutre'); $passage.classList.add('rendort'); $passage.classList.remove('ouvert', 'fixe'); });
    plus(3400, () => $passage.classList.remove('visible'));
    plus(4300, () => $passage.classList.remove('rendort'));
  }
}
// Une fois l'apparition finie, on retire l'animation : sinon chaque panneau reste un calque
// de la carte graphique pour toujours (Ben, 27/12 : baisses de fps).
let finEntree = null;
function retirerEntree() {
  for (const el of $app.querySelectorAll(':scope > .entree')) { el.classList.remove('entree'); el.style.animationDelay = ''; }
}
function ambiance() {
  const entete = $app.querySelector('.entete-jeu');
  const mode = entete ? (entete.classList.contains('nuit') ? 'nuit' : 'jour') : '';
  const avant = document.body.dataset.ambiance || '';
  if (avant !== mode) {
    document.body.dataset.ambiance = mode;
    // Lever ou coucher de soleil, puis les éléments de l'écran apparaissent un à un.
    if (avant && mode) {
      document.body.classList.remove('lever', 'coucher');
      void document.body.offsetWidth;
      document.body.classList.add(mode === 'jour' ? 'lever' : 'coucher');
      transitionAmbiance = Date.now();
      clearTimeout(finTransition);
      finTransition = setTimeout(() => document.body.classList.remove('lever', 'coucher'), 5000);
      oeilDePassage(mode);
    }
  }
  const ecoule = (Date.now() - transitionAmbiance) / 1000;
  if (ecoule < 8) {
    // L'écran apparaît une fois que l'œil de passage s'est effacé.
    [...$app.children].forEach((el, i) => {
      el.classList.add('entree');
      el.style.animationDelay = `${(4.2 + i * 0.35 - ecoule).toFixed(2)}s`;
    });
    clearTimeout(finEntree);
    finEntree = setTimeout(retirerEntree, (8.5 - ecoule) * 1000);
  } else retirerEntree();
  const place = $app.querySelector('.place-oeil');
  if (!$oeil) {
    $oeil = document.createElement('div');
    $oeil.className = 'oeil';
    $oeil.innerHTML = OEIL_SVG;
    document.body.appendChild($oeil);
  }
  if (!place) { $oeil.classList.remove('visible', 'ouvert'); return; }
  const r = place.getBoundingClientRect();
  $oeil.style.top = `${r.top + window.scrollY}px`;
  $oeil.classList.add('visible');
  // Ouverture de la partie : œil neutre, puis celui du personnage ; il regarde à droite, à gauche,
  // cligne deux fois et se ferme tranquillement.
  if (place.dataset.oeil === 'intro') {
    const id = ui.ecran === 'hote' ? ui.partie?.jeu?.courant?.id : ui.vue?.jeu?.etape?.id;
    if (introJouee !== id) {
      introJouee = id;
      $oeil.dataset.etat = place.dataset.etat;
      $oeil.dataset.blanc = place.dataset.blanc;
      $oeil.classList.remove('rendort', 'entrouvert', 'mort');
      $oeil.classList.add('visible', 'ouvert', 'neutre', 'intro');
      setTimeout(() => $oeil.classList.remove('neutre'), 1800);
      setTimeout(() => { $oeil.classList.remove('ouvert', 'intro'); $oeil.classList.add('rendort'); }, 6600);
      setTimeout(() => $oeil.classList.remove('rendort'), 9000);
    }
    const r2 = place.getBoundingClientRect();
    $oeil.style.top = `${r2.top + window.scrollY}px`;
    return;
  }
  const etaitOuvert = $oeil.classList.contains('ouvert');
  const ouvert = place.dataset.oeil === 'ouvert';
  if (etaitOuvert && !ouvert && place.dataset.oeil === 'ferme') {
    $oeil.classList.add('rendort');
    clearTimeout(finRendort);
    finRendort = setTimeout(() => $oeil.classList.remove('rendort'), 2100);
  }
  if (ouvert) $oeil.classList.remove('rendort');
  $oeil.classList.toggle('ouvert', ouvert);
  $oeil.classList.toggle('entrouvert', place.dataset.oeil === 'entrouvert');
  $oeil.classList.toggle('mort', place.dataset.oeil === 'mort');
  if ($oeil.dataset.etat !== place.dataset.etat) $oeil.dataset.etat = place.dataset.etat;
  if ($oeil.dataset.blanc !== place.dataset.blanc) $oeil.dataset.blanc = place.dataset.blanc;
}

// Une animation d'entrée ne joue qu'une fois, même si l'écran est redessiné entre-temps.
const animationsJouees = new Map();
// Une animation déjà commencée reprend là où elle en était si l'écran est redessiné
// (sinon elle sautait à la fin ou recommençait) ; au-delà de 8 s, on affiche l'état final.
function figerAnimations() {
  const maintenant = performance.now();
  // Hors d'une partie (salon) : on oublie tout, pour que la partie suivante rejoue ses animations.
  if (!$app.querySelector('.entete-jeu, [data-anim]')) animationsJouees.clear();
  for (const el of $app.querySelectorAll('[data-anim]')) {
    const debut = animationsJouees.get(el.dataset.anim);
    if (debut === undefined) {
      animationsJouees.set(el.dataset.anim, maintenant);
      // Ben (27/12) : un écran peut exister avant que son animation démarre (égalité en attente du
      // Maire) ; tout repart de zéro au moment où l'animation commence vraiment.
      for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSAnimation) a.currentTime = 0;
      // L'arrivée du Corbeau se passe dans le cercle du village, souvent plus bas que les annonces.
      if (el.classList.contains('corbeau-arrive')) {
        const table = el.closest('.table-ronde');
        const r = table.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) table.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      continue;
    }
    const ecoule = maintenant - debut;
    if (ecoule > 30000) { el.classList.add('sans-anim'); continue; }
    for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSAnimation) a.currentTime = ecoule; // pas les jouets (js/jouets.js)
  }
}

// ---------- Actions ----------

// Choix en cours sur l'étape affichée (remis à zéro à chaque nouvelle étape).
let selection = { etapeId: null, ids: [], potion: null };
function selectionPour(vue) {
  const id = vue?.etape?.id ?? null;
  if (selection.etapeId !== id) selection = { etapeId: id, ids: [], potion: null };
  return selection;
}

function tokenActeurHote() {
  return ui.vueBot || ui.partie.joueurs.find((j) => j.estHote).token;
}

function vueCourante() {
  if (ui.ecran === 'hote') return M.vueJeu(ui.partie, tokenActeurHote());
  return ui.vue?.jeu || null;
}

// Envoie mon action : directement au moteur si je suis l'hôte, sinon à l'hôte par le réseau.
function envoyerAction(reponse) {
  const vue = vueCourante();
  const etapeId = vue?.etape?.id;
  if (!etapeId) return;
  if (ui.ecran === 'hote') {
    agir(tokenActeurHote(), etapeId, M.traduireReponse(ui.partie, reponse));
  } else if (ui.lien) {
    ui.lien.envoyer({ t: 'action', etape: etapeId, reponse });
    // Affichage immédiat en attendant la confirmation de l'hôte.
    selection.envoye = true;
  }
}

function monProfil() {
  let p = profilValide(stockage.lire('necro-profil'));
  if (!p) { p = profilAuHasard(); stockage.ecrire('necro-profil', p); }
  return p;
}

function monPronom() {
  return stockage.lire('necro-pronom') === 'elle' ? 'elle' : 'il';
}

function lirePrenom() {
  const champ = document.getElementById('prenom');
  const nom = (champ ? champ.value : '').trim();
  if (!nom) {
    ui.erreur = "Indique d'abord ton prénom.";
    render();
    document.getElementById('prenom')?.focus();
    return null;
  }
  stockage.ecrire('necro-prenom', nom);
  const pronom = document.querySelector('input[name="pronom"]:checked')?.value;
  if (pronom) stockage.ecrire('necro-pronom', pronom);
  const profil = document.querySelector('input[name="profil"]:checked')?.value;
  if (profil) stockage.ecrire('necro-profil', profil);
  return nom;
}

const actions = {
  creer() {
    const nom = lirePrenom();
    if (!nom) return;
    lancerHote(H.creerPartie(nouveauCode(), TOKEN, nom, monPronom(), monProfil()));
  },
  rejoindre(el) {
    const nom = lirePrenom();
    if (!nom) return;
    const code = (el.dataset.code || document.getElementById('code')?.value || '')
      .toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 4) {
      ui.erreur = 'Le code de la partie compte 4 lettres.';
      render();
      return;
    }
    lancerJoueur(code, nom);
  },
  'reprendre-hote'() {
    const p = stockage.lire('necro-hote');
    if (p) lancerHote(p);
  },
  'reprendre-joueur'() {
    const r = stockage.lire('necro-rejoint');
    if (r) lancerJoueur(r.code, r.nom);
  },
  'choisir-voix'(el) {
    choisirVoixParNom(el.value);
    taire();
    debloquerVoix();
    dire('Le village s’endort. Le Nécromancien se réveille.');
  },
  'narration-complete'(el) {
    choisirNarrationComplete(el.checked);
  },
  'tester-voix'() {
    taire();
    debloquerVoix();
    dire('Le village s’endort. Le Nécromancien se réveille.');
  },
  quitter() {
    quitterJoueur();
  },
  'quitter-confirme'() {
    if (!confirm('Quitter la partie ? Tu pourras la rejoindre à nouveau avec le code.')) return;
    quitterJoueur();
  },
  interrompre() {
    if (!confirm('Interrompre la partie pour tout le monde ? Chacun revient au salon.')) return;
    viderMinuteries();
    taire();
    H.retourAuSalon(ui.partie);
    selection = { etapeId: null, ids: [], potion: null };
    ui.vueBot = null;
    diffuser();
  },
  'fermer-partie'() {
    if (ui.partie.joueurs.length > 1 && !confirm('Fermer la partie pour tout le monde ?')) return;
    quitterHote();
  },
  retirer(el) {
    const token = el.dataset.token;
    const conn = ui.connexions.get(token);
    if (conn) {
      conn.send({ t: 'refus', raison: "L'hôte t'a retiré de la partie." });
      setTimeout(() => conn.close(), 300);
      ui.connexions.delete(token);
    }
    H.retirer(ui.partie, token);
    diffuser();
  },
  'mode-test'(el) {
    const p = ui.partie;
    const reels = p.joueurs.filter((j) => !j.estBot).length;
    H.fixerBots(p, el.checked ? Math.max(reels + 1, H.MIN_JOUEURS_CONSEILLE + 2) : 0);
    p.composition = recomposer(p);
    diffuser();
  },
  'bots-plus'() {
    H.fixerBots(ui.partie, ui.partie.joueurs.length + 1);
    ui.partie.composition = recomposer(ui.partie);
    diffuser();
  },
  'bots-moins'() {
    const p = ui.partie;
    const reels = p.joueurs.filter((j) => !j.estBot).length;
    H.fixerBots(p, Math.max(reels + 1, p.joueurs.length - 1));
    p.composition = recomposer(p);
    diffuser();
  },
  'voir-bot'(el) {
    ui.vueBot = el.dataset.token || null;
    render();
  },
  choisir(el) {
    const id = Number(el.dataset.id);
    const max = Number(el.dataset.max) || 1;
    selection.blanc = false;
    if (selection.ids.includes(id)) selection.ids = selection.ids.filter((x) => x !== id);
    else if (max === 1) selection.ids = [id];
    else if (selection.ids.length < max) selection.ids.push(id);
    render();
  },
  'vote-blanc'() {
    selection.blanc = !selection.blanc;
    if (selection.blanc) selection.ids = [];
    render();
  },
  potion(el) {
    selection.potion = el.dataset.potion;
    selection.ids = [];
    render();
  },
  valider() {
    const vue = vueCourante();
    if (vue?.etape?.role === 'sorciere' && vue.etape.type === 'nuit') {
      // Le jeton de la potion utilisée se retourne (côté « usée ») avant l'envoi.
      const reponse = { potion: selection.potion, cibles: selection.ids };
      const bouton = $app.querySelector(`.potion[data-potion="${selection.potion}"]`);
      if (!bouton?.querySelector('.plein')) return envoyerAction(reponse);
      bouton.classList.add('utilisee');
      $app.querySelectorAll('[data-action="valider"], [data-action="rien"]').forEach((b) => { b.disabled = true; });
      setTimeout(() => envoyerAction(reponse), 2600);
    }
    else if (selection.blanc && ['vote', 'departage'].includes(vue?.etape?.type)) envoyerAction({ cibles: [], blanc: true });
    else envoyerAction({ cibles: selection.ids });
  },
  rien() {
    envoyerAction({ cibles: [], potion: null });
  },
  vu() {
    envoyerAction({});
  },
  servante() {
    envoyerAction({});
  },
  continuer() {
    avancerEtape(ui.partie?.jeu?.courant?.id);
  },
  debloquer() {
    if (confirm("Passer l'étape en cours ? (à utiliser si un joueur est bloqué)")) {
      taire(); // les annonces des étapes passées ne s'accumulent pas
      avancerEtape(ui.partie?.jeu?.courant?.id);
    }
  },
  voix() {
    activerNarrateur(!narrateurActif());
    render();
  },
  reglage(el) {
    ui.partie.reglages = { ...(ui.partie.reglages || {}), [el.dataset.cle]: el.dataset.inverse ? !el.checked : el.checked };
    sauverPartie();
  },
  'debat-plus'() {
    const r = ui.partie.reglages = ui.partie.reglages || {};
    r.minuteurDebat = Math.min(600, (r.minuteurDebat || 180) + 60);
    diffuser();
  },
  'debat-moins'() {
    const r = ui.partie.reglages = ui.partie.reglages || {};
    r.minuteurDebat = Math.max(60, (r.minuteurDebat || 180) - 60);
    diffuser();
  },
  'lancer-jeu'() {
    debloquerVoix();
    const r = ui.partie.reglages || {};
    M.demarrerJeu(ui.partie, {
      gardeToutesAttaques: true, // Ben (31/12) : option « une seule attaque » retirée
      maire: !r.sansMaire,
      revelerEtatALaMort: true, // Ben : toujours annoncé, sinon personne ne sait s'il avance
      minuteurDebat: r.minuteurDebat || 180,
    });
    pilote.etapeId = null;
    pilote.precedente = null;
    diffuser();
    piloter();
  },
  plus(el) {
    H.changerComposition(ui.partie, el.dataset.role, +1);
    diffuser();
  },
  moins(el) {
    H.changerComposition(ui.partie, el.dataset.role, -1);
    diffuser();
  },
  proposer(el) {
    const profil = el?.dataset?.profil || 'equilibre';
    // Nouveau clic sur le même profil : une variante proche (Ben, 25/12).
    const n = ui.partie.joueurs.length;
    ui.partie.composition = ui.profilCompo === profil ? variationProfil(n, profil, ui.partie.composition) : compositionProposee(n, profil);
    ui.profilCompo = profil;
    diffuser();
  },
  'composition-aleatoire'() {
    ui.profilCompo = 'aleatoire';
    ui.partie.composition = compositionAleatoire(ui.partie.joueurs.length, ui.partie.composition);
    diffuser();
  },
  distribuer() {
    H.distribuer(ui.partie);
    diffuser();
  },
  'retour-salon'() {
    if (ui.partie.phase === 'jeu' && !ui.partie.jeu?.vainqueur && !confirm('Abandonner la partie en cours ?')) return;
    viderMinuteries();
    taire();
    H.retourAuSalon(ui.partie);
    diffuser();
  },
  async 'copier-lien'(el) {
    const lien = lienPartie(ui.partie.code);
    try {
      if (navigator.share) await navigator.share({ title: "L'éveil du Nécromancien", url: lien });
      else {
        await navigator.clipboard.writeText(lien);
        el.textContent = 'Lien copié !';
      }
    } catch { /* partage annulé */ }
  },
};

// Glisser sa carte autour de la table du salon.
let glisse = null;
$app.addEventListener('pointerdown', (e) => {
  const siege = e.target.closest('[data-glisser]');
  if (!siege) return;
  const table = siege.closest('.table-ronde');
  const place = siege.closest('.place');
  glisse = { index: Number(siege.dataset.glisser), table, place, n: table.querySelectorAll('.place').length, cible: null };
  place.classList.add('glisse');
  siege.setPointerCapture?.(e.pointerId);
  e.preventDefault();
});
$app.addEventListener('pointermove', (e) => {
  if (!glisse) return;
  const r = glisse.table.getBoundingClientRect();
  const x = e.clientX - (r.left + r.width / 2);
  const y = e.clientY - (r.top + r.height / 2);
  const a = Math.atan2(y, x);
  const rayon = 50 - parseFloat(glisse.place.style.getPropertyValue('--taille')) * 0.62;
  glisse.place.style.left = `${50 + rayon * Math.cos(a)}%`;
  glisse.place.style.top = `${50 + rayon * Math.sin(a)}%`;
  // Siège le plus proche (0 = l'hôte, en bas), sans jamais prendre celui de l'hôte.
  const pas = (2 * Math.PI) / glisse.n;
  let k = Math.round((((a - Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / pas) % glisse.n;
  if (k === 0) k = (((a - Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)) < Math.PI) ? 1 : glisse.n - 1;
  glisse.cible = k;
});
function finGlisse() {
  if (!glisse) return;
  const { index, cible, table } = glisse;
  glisse = null;
  // Les cartes partent de là où elles sont (la carte lâchée : là où le doigt l'a laissée)…
  placesAvant = positionsPlaces(table);
  // …et la table est redessinée au propre (la carte déplacée gardait sa position du glisser).
  for (let el = table; el && el !== $app; el = el.parentElement) sources.delete(el);
  if (cible === null || cible === index) return render();
  if (ui.ecran === 'hote') {
    const j = ui.partie.joueurs[index];
    if (j && H.placerA(ui.partie, j.token, cible)) diffuser(); else render();
  } else if (ui.lien) {
    ui.lien.envoyer({ t: 'place', index: cible });
    render();
  }
}
$app.addEventListener('pointerup', finGlisse);
$app.addEventListener('pointercancel', finGlisse);

$app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.tagName !== 'SELECT' || !el.dataset.action) return;
  const action = actions[el.dataset.action];
  if (action) action(el);
});

$app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled || el.tagName === 'SELECT') return;
  const action = actions[el.dataset.action];
  if (action) action(el);
});

// L'initiale des pastilles de couleur suit le prénom tapé.
$app.addEventListener('input', (e) => {
  if (e.target.id === 'volume-narrateur') { reglerVolume(Number(e.target.value) / 100); return; }
  if (e.target.id !== 'prenom') return;
  const i = initiales(e.target.value);
  for (const el of $app.querySelectorAll('.pastille span')) el.textContent = i;
});

$app.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || ui.ecran !== 'accueil') return;
  const bouton = $app.querySelector('[data-action="rejoindre"]');
  if (e.target.id === 'code' || codeDansLien) bouton?.click();
});

// Carte : visible uniquement tant que le doigt reste appuyé.
function montrerCarte(visible) {
  $app.querySelector('[data-carte]')?.classList.toggle('revelee', visible);
  $app.querySelector('[data-description]')?.classList.toggle('visible', visible);
}
$app.addEventListener('pointerdown', (e) => {
  if (e.target.closest('[data-carte]')) {
    e.preventDefault();
    montrerCarte(true);
  }
});
for (const evt of ['pointerup', 'pointercancel', 'pointerleave']) {
  document.addEventListener(evt, () => montrerCarte(false));
}
$app.addEventListener('contextmenu', (e) => {
  if (e.target.closest('[data-carte]')) e.preventDefault();
});

// Minuteurs affichés (débat, Servante) : mis à jour chaque seconde sans tout redessiner.
setInterval(() => {
  for (const el of $app.querySelectorAll('.minuteur[data-fin]')) {
    const reste = Math.max(0, Math.round((Number(el.dataset.fin) - Date.now()) / 1000));
    el.textContent = `${Math.floor(reste / 60)}:${String(reste % 60).padStart(2, '0')}`;
  }
}, 500);

// ---------- Démarrage ----------

// Mise à jour automatique : si une version plus récente est en ligne, on recharge une fois
// en forçant le navigateur à oublier sa copie en cache de la page.
async function verifierMiseAJour() {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const { version } = await r.json();
    if (version && version !== VERSION && sessionStorage.getItem('necro-maj') !== version) {
      sessionStorage.setItem('necro-maj', version);
      await fetch(location.pathname, { cache: 'reload' });
      location.reload();
      return true;
    }
  } catch { /* hors ligne : on garde la version actuelle */ }
  return false;
}
verifierMiseAJour();

// Après un rechargement ou une mise en veille, on reprend automatiquement là où on était.
{
  const hoteSauve = stockage.lire('necro-hote');
  const rejoint = stockage.lire('necro-rejoint');
  if (hoteSauve && hoteSauve.code && (!codeDansLien || codeDansLien === hoteSauve.code)) {
    lancerHote(hoteSauve);
  } else if (rejoint && rejoint.code && (!codeDansLien || codeDansLien === rejoint.code)) {
    lancerJoueur(rejoint.code, rejoint.nom);
  } else {
    render();
  }
}

// Les voix arrivent parfois après le premier affichage : on redessine pour remplir la liste.
if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => { if (ui.ecran === 'hote') render(); });

// Objets qui réagissent au doigt (cartes, jetons, avatars, œil) : pur plaisir, aucun effet sur la partie.
activerJouets($app, () => $oeil);

// Livret des règles : avant la partie, pendant la journée, et à tout moment pour les morts.
installerLeger();
installerLivret(() => {
  const entete = $app.querySelector('.entete-jeu');
  if (!entete || entete.classList.contains('jour')) return true;
  const moi = vueCourante()?.moi;
  return !!moi && !moi.vivant;
});
