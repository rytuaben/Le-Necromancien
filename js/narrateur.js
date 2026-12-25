// Voix du narrateur, jouée par le téléphone de l'hôte : enregistrements de Ben, sinon synthèse vocale.

import { PHRASES, normaliser } from './phrases.js?v=0.10.0';

let voix = null;
let actif = true;

// Voix françaises disponibles sur cet appareil (elles dépendent du navigateur et du système).
export function voixFrancaises() {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang && v.lang.toLowerCase().startsWith('fr'));
}

export function voixActuelle() {
  return voix?.name || null;
}

// L'hôte choisit sa voix ; le choix est retenu sur ce téléphone.
export function choisirVoixParNom(nom) {
  try { localStorage.setItem('necro-voix', nom); } catch { /* navigation privée */ }
  voix = choisirVoix();
}

function choisirVoix() {
  if (!('speechSynthesis' in window)) return null;
  const toutes = speechSynthesis.getVoices();
  let prefere = null;
  try { prefere = localStorage.getItem('necro-voix'); } catch { /* rien */ }
  const choisie = prefere && toutes.find((v) => v.name === prefere);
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
  return 'speechSynthesis' in window;
}

export function activerNarrateur(oui) {
  actif = oui;
  if (!oui && narrateurDisponible()) speechSynthesis.cancel();
}

export function narrateurActif() {
  return actif && narrateurDisponible();
}

// Sur iPhone, la voix doit être « débloquée » par un geste de l'utilisateur.
export function debloquerVoix() {
  if (!narrateurDisponible()) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}

// Synthèse vocale du navigateur.
function direSynthese(texte) {
  return new Promise((resolve) => {
    if (!texte || !narrateurActif()) {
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
const enregistrements = new Map(); // phrase normalisée -> url
let urlIntro = null; // discours d'introduction de Ben : { "intro": "voix/intro.mp3" }
fetch('voix/voix.json', { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : null))
  .then((m) => {
    if (m && m.intro) urlIntro = m.intro;
    if (!m || !m.fichiers) return;
    for (const [num, texte] of PHRASES) if (m.fichiers[num]) enregistrements.set(normaliser(texte), m.fichiers[num]);
  })
  .catch(() => { /* pas d'enregistrements : synthèse vocale */ });

let audioCourant = null;
function jouer(url, max = 30000) {
  return new Promise((resolve) => {
    const a = new Audio(url);
    audioCourant = a;
    let fini = false;
    const finir = (ok) => { if (!fini) { fini = true; resolve(ok); } };
    a.onended = () => finir(true);
    a.onerror = () => finir(false);
    a.play().catch(() => finir(false));
    setTimeout(() => finir(true), max);
  });
}

// Dit un texte : les phrases enregistrées par Ben sont jouées telles quelles,
// le reste (prénoms, annonces variables) passe par la synthèse vocale.
export async function dire(texte) {
  if (!texte || !narrateurActif()) return;
  const phrases = String(texte).match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)?.map((p) => p.trim()).filter(Boolean) || [];
  let attente = [];
  const viderAttente = async () => {
    if (attente.length) { const t = attente.join(' '); attente = []; await direSynthese(t); }
  };
  for (let i = 0; i < phrases.length;) {
    let trouve = null;
    for (let j = phrases.length; j > i && !trouve; j--) {
      const url = enregistrements.get(normaliser(phrases.slice(i, j).join(' ')));
      if (url) trouve = { url, j };
    }
    if (trouve) {
      await viderAttente();
      const ok = await jouer(trouve.url);
      if (!ok) await direSynthese(phrases.slice(i, trouve.j).join(' '));
      i = trouve.j;
    } else {
      attente.push(phrases[i]);
      i++;
    }
  }
  await viderAttente();
}

// Discours d'introduction (remerciements aux testeurs), joué au lancement si l'hôte l'a activé.
export async function jouerIntro() {
  if (!urlIntro || !narrateurActif()) return false;
  return jouer(urlIntro, 10 * 60 * 1000);
}

export function taire() {
  if (audioCourant) { audioCourant.pause(); audioCourant = null; }
  if (narrateurDisponible()) speechSynthesis.cancel();
}
