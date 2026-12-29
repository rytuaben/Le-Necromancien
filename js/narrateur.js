// Voix du narrateur, jouée par le téléphone de l'hôte : enregistrements de Ben, sinon synthèse vocale.

import { PHRASES, normaliser, versionsPermises } from './phrases.js?v=0.11.19';
import { contexte } from './sons.js?v=0.11.19';

let voix = null;
let actif = true;
let nuit = 0; // nuit en cours : certaines versions d'une phrase attendent la nuit 3
export function nuitDuNarrateur(n) { nuit = n || 0; }

// Voix françaises disponibles sur cet appareil (elles dépendent du navigateur et du système).
export function voixFrancaises() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith('fr'));
}

// La voix enregistrée de Ben est le choix par défaut ; une voix de synthèse la remplace entièrement.
export const VOIX_BEN = 'ben';
const CLE_VOIX = 'necro-voix-narrateur';
function choixRetenu() {
  try { return localStorage.getItem(CLE_VOIX) || VOIX_BEN; } catch { return VOIX_BEN; }
}
let voixChoisie = choixRetenu();
const voixDeBen = () => voixChoisie === VOIX_BEN || !voixFrancaises().some((v) => v.name === voixChoisie);

export function voixActuelle() {
  return voixDeBen() ? VOIX_BEN : voixChoisie;
}

// L'hôte choisit sa voix ; le choix est retenu sur ce téléphone.
export function choisirVoixParNom(nom) {
  voixChoisie = nom;
  try { localStorage.setItem(CLE_VOIX, nom); } catch { /* navigation privée */ }
  voix = choisirVoix();
}

function choisirVoix() {
  if (!('speechSynthesis' in window)) return null;
  const toutes = speechSynthesis.getVoices();
  const choisie = toutes.find((v) => v.name === voixChoisie);
  if (choisie) return choisie;
  return (
    toutes.find((v) => v.lang === 'fr-BE') ||
    toutes.find((v) => v.lang === 'fr-FR' && /google|natural|premium|enhanced/i.test(v.name)) ||
    toutes.find((v) => v.lang && v.lang.startsWith('fr')) ||
    null
  );
}

if ('speechSynthesis' in window) {
  voix = choisirVoix();
  speechSynthesis.addEventListener?.('voiceschanged', () => { voix = choisirVoix(); });
}

export function narrateurDisponible() {
  return 'speechSynthesis' in window || !!(window.AudioContext || window.webkitAudioContext);
}

export function activerNarrateur(oui) {
  actif = oui;
  if (!oui) taire();
}

export function narrateurActif() {
  return actif && narrateurDisponible();
}

// Sur iPhone, la voix doit être « débloquée » par un geste de l'utilisateur.
export function debloquerVoix() {
  contexte();
  prechargerVoix();
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}

// Synthèse vocale du navigateur.
function direSynthese(texte) {
  return new Promise((resolve) => {
    if (!texte || !narrateurActif() || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = voix?.lang || 'fr-FR';
    if (voix) u.voice = voix;
    u.rate = 0.95;
    u.pitch = 0.9;
    let fini = false;
    const finir = () => { if (!fini) { fini = true; resolve(); } };
    u.onend = finir;
    u.onerror = finir;
    // Filet de sécurité : certains navigateurs n'émettent jamais « onend ».
    setTimeout(finir, 1500 + texte.length * 90);
    speechSynthesis.speak(u);
  });
}

// ---------- Voix enregistrée (celle de Ben) ----------
// voix/voix.json liste les phrases enregistrées : { "fichiers": { "01": "voix/01.mp3", ... } }.
// Une phrase peut avoir plusieurs versions, tirées au hasard : { "45": ["voix/45.mp3", "voix/45b.mp3"] }.
// Les sons propres à un moment du jeu (voir SONS dans phrases.js) sont sous "sons" : { "vote-60": "voix/vote-60.mp3" }.
const enregistrements = new Map(); // phrase normalisée -> liste d'url
const sons = new Map(); // clé de SONS -> liste d'url
let urlIntro = null; // discours d'introduction de Ben : { "intro": "voix/intro.mp3" }
const manifeste = fetch('voix/voix.json', { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : null))
  .then((m) => {
    if (m && m.intro) urlIntro = m.intro;
    for (const [cle, urls] of Object.entries(m?.sons || {})) sons.set(cle, [urls].flat());
    if (!m || !m.fichiers) return;
    for (const [num, texte] of PHRASES) {
      const urls = [m.fichiers[num]].flat().filter(Boolean);
      if (urls.length) enregistrements.set(normaliser(texte), urls);
    }
  })
  .catch(() => { /* pas d'enregistrements : synthèse vocale */ });

// Les fichiers sont chargés à l'avance et joués avec WebAudio : deux morceaux s'enchaînent sans trou,
// et l'iPhone accepte de les jouer sans nouveau toucher.
const tampons = new Map(); // url -> promesse d'AudioBuffer (null si illisible)
function charger(url) {
  if (!tampons.has(url)) {
    tampons.set(url, fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
      .then((b) => contexte().decodeAudioData(b))
      .catch(() => { tampons.delete(url); return null; }));
  }
  return tampons.get(url);
}
function prechargerVoix() {
  manifeste.then(() => { for (const urls of [...enregistrements.values(), ...sons.values()]) urls.forEach(charger); });
}

let sourceCourante = null;
async function jouer(url, numero) {
  const tampon = await charger(url);
  if (numero !== generation) return true; // on a fait taire le narrateur entre-temps
  const c = tampon && contexte();
  if (!c) return false;
  // Contexte bloqué : resume() peut ne jamais répondre, on n'attend pas plus d'une demi-seconde.
  if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise((r) => { setTimeout(r, 500); })]);
  if (numero !== generation) return true;
  if (c.state !== 'running') return false;
  return new Promise((resolve) => {
    const source = c.createBufferSource();
    source.buffer = tampon;
    source.connect(c.destination);
    const finir = () => { if (sourceCourante === source) sourceCourante = null; resolve(true); };
    source.onended = finir;
    setTimeout(finir, tampon.duration * 1000 + 1500); // filet si le son est suspendu en cours de route
    sourceCourante = source;
    source.start();
  });
}

// Si une version d'une phrase ne se charge pas (fichier retiré, réseau coupé), on essaie les autres
// avant de passer à la synthèse vocale (Ben, 27/12 : 72a retiré, la synthèse avait pris le relais).
function autresVersions(url) {
  for (const liste of [...enregistrements.values(), ...sons.values()]) {
    if (liste.includes(url)) return versionsPermises(liste, nuit).filter((u) => u !== url);
  }
  return [];
}

const auHasard = (urls) => {
  const permises = versionsPermises(urls, nuit);
  return permises.length ? permises[Math.floor(Math.random() * permises.length)] : null;
};
const enregistrementDe = (texte) => (voixDeBen() ? auHasard(enregistrements.get(normaliser(texte))) : null);

// Découpe un texte en morceaux { texte, url } : les phrases enregistrées par Ben, le reste en synthèse vocale.
function decouper(texte) {
  const phrases = String(texte).match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)?.map((p) => p.trim()).filter(Boolean) || [];
  const morceaux = [];
  for (let i = 0; i < phrases.length;) {
    let j = phrases.length;
    let url = null;
    for (; j > i; j--) {
      url = enregistrementDe(phrases.slice(i, j).join(' '));
      if (url) break;
    }
    if (!url) j = i + 1;
    morceaux.push({ texte: phrases.slice(i, j).join(' '), url });
    i = j;
  }
  return morceaux;
}

function enMorceaux(p) {
  if (typeof p === 'string') return decouper(p);
  const propre = p.son && voixDeBen() && auHasard(sons.get(p.son));
  // `avant` : phrase habituelle dont ce son est la suite.
  if (propre) return [...(p.avant ? decouper(p.avant) : []), { texte: p.sinon || '', url: propre }];
  if (!p.dire) return [];
  const url = enregistrementDe(p.dire);
  return url ? [{ texte: p.sinon, url }] : decouper(p.sinon);
}

// Dit un texte, ou une liste de paroles : des textes et des { dire, sinon }. `dire` est joué s'il est
// enregistré ; à défaut, `sinon` (la version avec prénom) est dit.
// `surSignal(nom)` est appelé quand une parole qui porte un `signal` commence.
async function direMaintenant(paroles, numero, surSignal) {
  await manifeste;
  const morceaux = [paroles].flat().filter(Boolean).flatMap((p) => {
    const m = enMorceaux(p);
    return p.signal && m.length ? [{ ...m[0], signal: p.signal }, ...m.slice(1)] : m;
  });
  let attente = [];
  const viderAttente = async () => {
    if (attente.length) { const t = attente.join(' '); attente = []; await direSynthese(t); }
  };
  for (const m of morceaux) {
    if (numero !== generation || !narrateurActif()) return;
    if (m.signal) {
      await viderAttente();
      if (numero !== generation) return;
      surSignal?.(m.signal);
    }
    if (!m.url) { attente.push(m.texte); continue; }
    await viderAttente();
    if (numero !== generation) return;
    let joue = await jouer(m.url, numero);
    for (const autre of joue ? [] : autresVersions(m.url)) {
      if (numero !== generation) return;
      if ((joue = await jouer(autre, numero))) break;
    }
    if (!joue && m.texte) attente.push(m.texte);
  }
  if (numero === generation) await viderAttente();
}

// Les annonces passent l'une après l'autre, jamais en même temps.
let generation = 0;
let file = Promise.resolve();
function enFile(action) {
  const numero = generation;
  const p = file.then(() => (numero === generation && narrateurActif() ? action(numero) : false)).catch(() => false);
  file = p;
  return p;
}

export function dire(paroles, surSignal) {
  return enFile((numero) => direMaintenant(paroles, numero, surSignal));
}

// Discours d'introduction (remerciements aux testeurs), joué au lancement si l'hôte l'a activé.
export async function jouerIntro() {
  await manifeste;
  if (!urlIntro) return false;
  return enFile((numero) => jouer(urlIntro, numero));
}

export function taire() {
  generation++;
  file = Promise.resolve();
  if (sourceCourante) { try { sourceCourante.stop(); } catch { /* déjà fini */ } sourceCourante = null; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
