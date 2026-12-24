// Voix du narrateur, jouée par le téléphone de l'hôte (synthèse vocale du navigateur).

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

// Dit un texte ; la promesse se résout quand la phrase est finie (ou tout de suite sans voix).
export function dire(texte) {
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

export function taire() {
  if (narrateurDisponible()) speechSynthesis.cancel();
}
