// Profils des joueurs (Ben, 24/12) : une carte à leur initiale, sur un dégradé diagonal à deux
// couleurs, comme le fond des jetons (clair en haut à gauche, sombre en bas à droite).
// Les couleurs sont prises dans la DA des cartes et des jetons.
// Ben (31/12) : des dégradés bien distincts les uns des autres, quitte à être plus « exotiques ».
export const PROFILS = [
  { id: 'nuit', nom: 'Bleu nuit', de: '#2e6eb4', a: '#0d1f3d' },
  { id: 'glace', nom: 'Glacier', de: '#a8dcef', a: '#24507e' },
  { id: 'lagon', nom: 'Lagon', de: '#2fb5a2', a: '#0a3a3a' },
  { id: 'foret', nom: 'Vert forêt', de: '#5c9a22', a: '#16300b' },
  { id: 'marais', nom: 'Poison', de: '#b8d838', a: '#3a1456' },
  { id: 'or', nom: 'Or', de: '#f0c84a', a: '#6b440a' },
  { id: 'cuivre', nom: 'Braise', de: '#f28a24', a: '#5c0c14' },
  { id: 'sang', nom: 'Rouge sang', de: '#d42418', a: '#2e0806' },
  { id: 'aube', nom: 'Aube', de: '#f07a9c', a: '#3a2470' },
  { id: 'crepuscule', nom: 'Crépuscule', de: '#9a62c4', a: '#1e1030' },
  { id: 'ocre', nom: 'Ocre', de: '#dca468', a: '#5e3c1e' },
  { id: 'ardoise', nom: 'Ardoise', de: '#98a4b0', a: '#22262e' },
];
const PAR_ID = new Map(PROFILS.map((p) => [p.id, p]));

export const profilValide = (id) => (PAR_ID.has(id) ? id : null);
export const profilAuHasard = () => PROFILS[Math.floor(Math.random() * PROFILS.length)].id;

export function styleProfil(id) {
  const p = PAR_ID.get(id) || PROFILS[0];
  return `background: linear-gradient(135deg, ${p.de}, ${p.a});`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Ben (31/12) : deux lettres sur la carte : les initiales des deux premiers mots du pseudo,
// ou ses deux premières lettres s'il n'a qu'un mot.
export function initiales(nom) {
  const propre = String(nom || '').trim().replace(/^Bot\s+/, '');
  const mots = propre.split(/[\s\-_.'’]+/).filter(Boolean);
  const lettres = mots.length >= 2 ? [...mots[0]][0] + [...mots[1]][0] : [...(mots[0] || '?')].slice(0, 2).join('');
  const deux = [...lettres];
  return (deux[0] || '?').toLocaleUpperCase('fr-BE') + (deux[1] ? (mots.length >= 2 ? deux[1].toLocaleUpperCase('fr-BE') : deux[1].toLocaleLowerCase('fr-BE')) : '');
}

// La carte du joueur : ses initiales sur son dégradé.
export function avatar(nom, profil) {
  const i = initiales(nom);
  return `<div class="avatar" style="${styleProfil(profil)}"><span${[...i].length > 1 ? ' class="deux"' : ''}>${esc(i)}</span></div>`;
}
