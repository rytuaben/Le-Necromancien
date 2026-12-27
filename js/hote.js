// État de la partie tenu par le téléphone de l'hôte.
// Fonctions pures autant que possible, pour pouvoir les tester sans navigateur.

import { ROLE_PAR_ID, totalComposition } from './roles.js?v=0.11.18';
import { vueJeu } from './moteur.js?v=0.11.18';
import { PROFILS, profilValide, profilAuHasard } from './profils.js?v=0.11.18';

export const MAX_JOUEURS = 18;
export const MIN_JOUEURS_CONSEILLE = 6;

export function creerPartie(code, tokenHote, nomHote, pronom = 'il', profil = null) {
  return {
    code,
    phase: 'salon', // 'salon' puis 'cartes' (la partie elle-même arrivera à l'étape 3)
    joueurs: [{ token: tokenHote, nom: nomHote, pronom: pronom === 'elle' ? 'elle' : 'il', profil: profilValide(profil) || profilAuHasard(), estHote: true, role: null }],
    composition: {},
  };
}

function nomNormalise(nom) {
  return nom.trim().toLocaleLowerCase('fr-BE');
}

// Un joueur demande à entrer. Renvoie { ok: true } ou { ok: false, raison }.
export function accueillir(partie, token, nom, pronom, profil) {
  pronom = pronom === 'elle' ? 'elle' : 'il';
  profil = profilValide(profil) || profilAuHasard();
  const existant = partie.joueurs.find((j) => j.token === token);
  if (existant) {
    if (partie.phase === 'salon') { existant.pronom = pronom; existant.profil = profil; }
    return { ok: true, retour: true };
  }

  nom = (nom || '').trim().slice(0, 20);
  if (!nom) return { ok: false, raison: 'Choisis un prénom.' };
  if (partie.phase !== 'salon') {
    return { ok: false, raison: 'La partie a déjà commencé.' };
  }
  if (partie.joueurs.length >= MAX_JOUEURS) {
    return { ok: false, raison: `La partie est complète (${MAX_JOUEURS} joueurs).` };
  }
  if (partie.joueurs.some((j) => nomNormalise(j.nom) === nomNormalise(nom))) {
    return { ok: false, raison: `Le prénom « ${nom} » est déjà pris.` };
  }
  partie.joueurs.push({ token, nom, pronom, profil, estHote: false, role: null });
  return { ok: true, retour: false };
}

// Mode test : complète le salon avec des bots jusqu'à `total` joueurs (les vrais joueurs restent).
// Les bots joueront automatiquement à partir de l'étape 3.
const PRENOMS_BOTS = ['Claude', 'Camille', 'Dominique', 'Sacha', 'Alix', 'Morgan', 'Charlie', 'Lou', 'Noa', 'Robin', 'Eden', 'Andrea', 'Maxime', 'Gabriel', 'Jules', 'Louise', 'Léon', 'Margot'];
export function fixerBots(partie, total) {
  partie.joueurs = partie.joueurs.filter((j) => !j.estBot);
  total = Math.max(0, Math.min(MAX_JOUEURS, Math.floor(Number(total) || 0)));
  let n = 1;
  while (partie.joueurs.length < total) {
    // Ben : des prénoms plutôt que des numéros (« Bot Claude »).
    const prenom = () => `Bot ${PRENOMS_BOTS[(n - 1) % PRENOMS_BOTS.length]}${n > PRENOMS_BOTS.length ? ` ${Math.ceil(n / PRENOMS_BOTS.length)}` : ''}`;
    let nom = prenom();
    while (partie.joueurs.some((j) => nomNormalise(j.nom) === nomNormalise(nom))) { n++; nom = prenom(); }
    partie.joueurs.push({ token: `bot-${n}`, nom, pronom: 'il', profil: PROFILS[n % PROFILS.length].id, estHote: false, estBot: true, role: null });
    n++;
  }
}

// Places autour de la table : l'ordre de partie.joueurs suit le sens des aiguilles d'une montre
// (vu du dessus). Un joueur indique qui est assis juste à sa droite ; il se place juste après lui.
export function placer(partie, token, aDroiteToken) {
  if (partie.phase === 'jeu') return false;
  const i = partie.joueurs.findIndex((j) => j.token === token);
  if (i < 0 || token === aDroiteToken) return false;
  const [moi] = partie.joueurs.splice(i, 1);
  const k = partie.joueurs.findIndex((j) => j.token === aDroiteToken);
  if (k < 0) { partie.joueurs.splice(i, 0, moi); return false; }
  partie.joueurs.splice(k + 1, 0, moi);
  return true;
}

// Place un joueur à un siège précis. L'hôte reste au siège 0 (le repère de la table) :
// les autres sièges se comptent depuis lui, dans le sens des aiguilles d'une montre.
export function placerA(partie, token, index) {
  if (partie.phase === 'jeu') return false;
  const n = partie.joueurs.length;
  const i = partie.joueurs.findIndex((j) => j.token === token);
  if (i <= 0 || partie.joueurs[i].estHote) return false;
  index = Math.max(1, Math.min(n - 1, Math.round(Number(index))));
  if (!Number.isFinite(index) || index === i) return false;
  const [moi] = partie.joueurs.splice(i, 1);
  partie.joueurs.splice(index, 0, moi);
  return true;
}

// L'hôte décale un joueur d'une place (delta = -1 ou +1) autour de la table.
export function decaler(partie, token, delta) {
  if (partie.phase === 'jeu') return false;
  const n = partie.joueurs.length;
  const i = partie.joueurs.findIndex((j) => j.token === token);
  if (i < 0 || n < 2) return false;
  const k = (i + delta + n) % n;
  [partie.joueurs[i], partie.joueurs[k]] = [partie.joueurs[k], partie.joueurs[i]];
  return true;
}

export function retirer(partie, token) {
  partie.joueurs = partie.joueurs.filter((j) => j.estHote || j.token !== token);
}

export function changerComposition(partie, roleId, delta) {
  const role = ROLE_PAR_ID[roleId];
  if (!role) return;
  const actuel = partie.composition[roleId] || 0;
  let nouveau = Math.max(0, actuel + delta);
  if (role.unique) nouveau = Math.min(1, nouveau);
  if (nouveau === 0) delete partie.composition[roleId];
  else partie.composition[roleId] = nouveau;
}

// Raison qui empêche la distribution, ou null si tout est prêt.
export function problemeDistribution(partie) {
  const n = partie.joueurs.length;
  const total = totalComposition(partie.composition);
  if (n < 2) return 'Il faut au moins 2 joueurs.';
  if (!partie.composition.necromancien) return 'Il faut un Nécromancien.';
  if (total < n) return `Il manque ${n - total} carte${n - total > 1 ? 's' : ''} : ajoute des rôles.`;
  if (total > n) return `Il y a ${total - n} carte${total - n > 1 ? 's' : ''} de trop.`;
  return null;
}

// Mélange les cartes et en donne une à chaque joueur. `aleatoire` est injectable pour les tests.
export function distribuer(partie, aleatoire = Math.random) {
  const probleme = problemeDistribution(partie);
  if (probleme) throw new Error(probleme);
  const paquet = [];
  for (const [roleId, nombre] of Object.entries(partie.composition)) {
    for (let i = 0; i < nombre; i++) paquet.push(roleId);
  }
  for (let i = paquet.length - 1; i > 0; i--) {
    const k = Math.floor(aleatoire() * (i + 1));
    [paquet[i], paquet[k]] = [paquet[k], paquet[i]];
  }
  partie.joueurs.forEach((j, i) => {
    j.role = paquet[i];
  });
  partie.phase = 'cartes';
}

export function retourAuSalon(partie) {
  partie.phase = 'salon';
  delete partie.jeu;
  partie.joueurs.forEach((j) => {
    j.role = null;
    for (const cle of ['roleInitial', 'vivant', 'etat', 'revele', 'infos']) delete j[cle];
  });
}

// Ce qu'un joueur a le droit de savoir : la liste publique et SA carte, jamais celle des autres.
export function vuePour(partie, token, connectes) {
  const moi = partie.joueurs.find((j) => j.token === token);
  return {
    t: 'etat',
    v: partie.version || 0,
    code: partie.code,
    phase: partie.phase,
    moi: moi ? { nom: moi.nom, role: moi.role, place: partie.joueurs.indexOf(moi) } : null,
    jeu: partie.phase === 'jeu' ? vueJeu(partie, token) : null,
    joueurs: partie.joueurs.map((j) => ({
      nom: j.nom,
      profil: j.profil,
      estHote: j.estHote,
      estBot: !!j.estBot,
      connecte: j.estHote || j.estBot || connectes.has(j.token),
    })),
  };
}
