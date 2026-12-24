// Profils des joueurs (Ben, 24/12) : une carte à leur initiale, sur un dégradé diagonal à deux
// couleurs, comme le fond des jetons (clair en haut à gauche, sombre en bas à droite).
// Les couleurs sont prises dans la DA des cartes et des jetons.
export const PROFILS = [
  { id: 'nuit', nom: 'Bleu nuit', de: '#2e6eb4', a: '#0d253d' },
  { id: 'foret', nom: 'Vert forêt', de: '#4d891e', a: '#1f390e' },
  { id: 'sang', nom: 'Rouge sang', de: '#c81e14', a: '#3a0e06' },
  { id: 'ocre', nom: 'Ocre', de: '#d8965a', a: '#6e4423' },
  { id: 'cuivre', nom: 'Cuivre', de: '#e0884a', a: '#5a2410' },
  { id: 'or', nom: 'Or', de: '#e8c050', a: '#6b4a0e' },
  { id: 'lagon', nom: 'Lagon', de: '#2f9c94', a: '#0c3532' },
  { id: 'crepuscule', nom: 'Crépuscule', de: '#8a5aa8', a: '#2a1634' },
  { id: 'aube', nom: 'Aube', de: '#e0884a', a: '#3b2a4d' },
  { id: 'marais', nom: 'Marais', de: '#9aa03a', a: '#1f390e' },
];
const PAR_ID = new Map(PROFILS.map((p) => [p.id, p]));

export const profilValide = (id) => (PAR_ID.has(id) ? id : null);
export const profilAuHasard = () => PROFILS[Math.floor(Math.random() * PROFILS.length)].id;

export function styleProfil(id) {
  const p = PAR_ID.get(id) || PROFILS[0];
  return `background: linear-gradient(135deg, ${p.de}, ${p.a});`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// La carte du joueur : son initiale sur son dégradé.
export function avatar(nom, profil) {
  const initiale = (String(nom || '?').trim().replace(/^Bot\s+/, '')[0] || '?').toLocaleUpperCase('fr-BE');
  return `<div class="avatar" style="${styleProfil(profil)}"><span>${esc(initiale)}</span></div>`;
}
