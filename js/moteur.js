// Moteur de jeu : toutes les règles de « L'éveil du Nécromancien », sans interface.
// Source : le document « Le Nécromancien : règles pour le moteur de jeu », cas tranchés par Ben.
//
// Le moteur avance par étapes. L'étape courante (`partie.jeu.courant`) dit qui doit agir
// et ce qui doit être dit. L'interface appelle :
//   - repondre(partie, token, reponse) quand un joueur (ou un bot) agit ;
//   - avancer(partie) quand l'hôte passe une étape sans action (pause, annonces, débat…).
// Tout est sérialisable en JSON : la partie survit à un rechargement de l'hôte.

import { ROLE_PAR_ID } from './roles.js?v=0.11.31';

export const REGLAGES_PAR_DEFAUT = {
  gardeToutesAttaques: true, // Ben : le Garde bloque toutes les attaques (sinon une seule)
  revelerEtatALaMort: true, // Ben (test du 24/12) : on apprend par défaut si le mort était infecté
  minuteurDebat: 180, // secondes
  succube: 'normal', // essai d'équilibrage : normal | nuit | soignable | revelee
  infecteAuDepart: true, // Ben (27/12) : un joueur au hasard commence la partie infecté
  maire: true, // Ben (31/12) : sans Maire, une égalité se règle par un second vote rapide
  minuteurSecondVote: 60, // secondes
};

// ------------------------------------------------------------------ Outils

const j = (partie, token) => partie.joueurs.find((x) => x.token === token);
const vivants = (partie) => partie.joueurs.filter((x) => x.vivant);
const nomRole = (joueur) => {
  if (joueur.role === 'fille-de-joie' && joueur.etat === 'infecte') return 'Succube';
  if (joueur.role === 'necromancien' && joueur.carte === 'fille-de-joie') return 'Succube (pouvoir du Nécromancien)';
  return ROLE_PAR_ID[joueur.role]?.nom || joueur.role;
};
// Carte posée devant le joueur : la Succube qui reprend le pouvoir du Nécromancien garde sa carte
// (elle gagne seulement le jeton Nécromancien).
const carteDe = (joueur) => joueur.carte || joueur.role;
const avecRole = (partie, role) => partie.joueurs.filter((x) => x.role === role);
const vivantAvecRole = (partie, role) => avecRole(partie, role).find((x) => x.vivant) || null;
const estDemoniaque = (joueur) => joueur.role === 'necromancien' || (joueur.role === 'fille-de-joie' && joueur.etat === 'infecte');

export function nomAffiche(joueur) {
  return nomRole(joueur);
}

function nouvelleEtape(jeu, etape) {
  jeu.compteur = (jeu.compteur || 0) + 1;
  return { id: jeu.compteur, reponses: {}, ...etape };
}

function voixRole(role, suffixe) {
  const noms = {
    fanatique: 'Le Fanatique',
    garde: 'Le Garde',
    tavernier: 'Le Tavernier',
    aveugle: "L'Aveugle",
    necromancien: 'Le Nécromancien',
    ermite: "L'Ermite",
    sorciere: 'La Sorcière',
    'savant-fou': 'Le Savant Fou',
    infectes: 'Les infectés',
    corbeau: 'Le Corbeau',
  };
  const pluriel = role === 'infectes';
  return `${noms[role]} ${suffixe === 'reveil' ? (pluriel ? 'se réveillent' : 'se réveille') : (pluriel ? 'se rendorment' : 'se rendort')}.`;
}

// ------------------------------------------------------------------ Démarrage

export function demarrerJeu(partie, reglages = {}) {
  for (const x of partie.joueurs) {
    x.roleInitial = x.role;
    x.vivant = true;
    x.etat = x.role === 'necromancien' ? 'infecte' : 'sain';
    x.revele = false;
    x.infos = [];
  }
  partie.phase = 'jeu';
  partie.jeu = {
    reglages: { ...REGLAGES_PAR_DEFAUT, ...reglages },
    nuit: 0,
    jour: 0,
    maire: null,
    potions: { soin: true, mort: true, infection: true },
    gardeDernier: null,
    corbeauCible: null,
    fanatiquesEnAttente: [], // Fanatiques sains morts : ils soignent la nuit suivante
    ermite: null, // { token, nuitsAgi, nuitInfection }
    file: [],
    courant: null,
    journal: [], // annonces publiques, dans l'ordre
    annonces: [], // annonces du matin en cours
    vainqueur: null,
    compteur: 0,
  };
  // Ben (27/12) : un joueur pris au hasard commence la partie déjà infecté (jamais la Fille de joie,
  // l'Ermite ni la Sorcière) ; en échange, le Nécromancien n'infecte qu'une personne la première nuit.
  // Ben (01/01) : seulement à partir de 8 joueurs ; en dessous, tout le monde commence sain.
  if (partie.jeu.reglages.infecteAuDepart && partie.joueurs.length >= 8) {
    const exclus = ['necromancien', 'fille-de-joie', 'ermite', 'sorciere'];
    const pool = partie.joueurs.filter((x) => !exclus.includes(x.role));
    if (pool.length) {
      const z = pool[Math.floor(Math.random() * pool.length)];
      z.etat = 'infecte';
      partie.jeu.infecteDepart = z.token;
    }
  }
  commencerNuit(partie);
  return partie.jeu;
}

// ------------------------------------------------------------------ Nuit

function commencerNuit(partie) {
  const jeu = partie.jeu;
  jeu.nuit += 1;
  jeu.ctx = {
    protege: null,
    protectionType: null, // 'sain' : contre mort et infection ; 'infecte' : contre mort et soin
    protectionServie: false,
    bruit: false,
    ciblesNecro: [],
    morts: [], // { token, cause }
    cris: false,
    nouveauxInfectes: [],
  };
  jeu.corbeauCible = null;
  const compo = new Set(partie.joueurs.map((x) => x.roleInitial));
  const plan = [];
  // Ben (25/12) : au tout début, l'œil apparaît sur chaque écran, prend les traits du personnage,
  // regarde à droite et à gauche, cligne deux fois et se ferme, avant que le village s'endorme.
  if (jeu.nuit === 1) plan.push({ type: 'intro-oeil', acteurs: [], duree: 9500 });
  plan.push({ type: 'voix', texte: 'Le village s’endort.', son: jeu.nuit === 1 ? 'nuit-1' : null, duree: 4000 });
  if (jeu.fanatiquesEnAttente.length) plan.push({ cle: 'fanatique' });
  // Ordre revu après le test de Ben (24/12) : les infectés se réveillent juste après le Nécromancien,
  // pour que les rôles infectés qui agissent ensuite sachent avec qui ils sont. L'Aveugle passe
  // après le Nécromancien : la première nuit, il ne peut plus le trouver à coup sûr.
  // Ben (25/12) : le Tavernier passe au début de la nuit, juste après le Garde et avant le Nécromancien.
  for (const cle of ['garde', 'tavernier', 'necromancien']) if (compo.has(cle)) plan.push({ cle });
  // L'Ermite en folie depuis une nuit précédente agit juste après le Nécromancien.
  if (jeu.ermite && jeu.ermite.nuitsAgi > 0 && jeu.ermite.nuitsAgi < 2 && j(partie, jeu.ermite.token)?.vivant && j(partie, jeu.ermite.token)?.etat === 'folie') {
    plan.push({ cle: 'ermite' });
  }
  // Ben (24/12) : avant chaque réveil des infectés, tout le monde regarde son état sur son
  // téléphone, tête baissée, puis referme les yeux : un joueur infecté cette nuit le découvre.
  plan.push({ cle: 'verification' }, { cle: 'infectes' });
  // Ben (25/12) : le Savant Fou ne doit pas savoir qui est infecté ; plus de réveil des infectés
  // entre la Sorcière et lui. Un seul second réveil, après le dernier rôle qui peut infecter, et
  // seulement si un rôle qui agit (pas une simple information) passe encore ensuite : le Corbeau.
  const infecteurs = [];
  if (compo.has('sorciere')) { plan.push({ cle: 'sorciere' }); infecteurs.push('sorciere'); }
  if (compo.has('savant-fou') && jeu.nuit >= 2) { plan.push({ cle: 'savant-fou' }); infecteurs.push('savant-fou'); }
  if (infecteurs.length && compo.has('corbeau')) {
    const encore = { encore: infecteurs, apres: 'corbeau' };
    plan.push({ cle: 'verification', ...encore }, { cle: 'infectes', ...encore });
  }
  // Ben : l'Aveugle, puis le Corbeau en tout dernier.
  if (compo.has('aveugle')) plan.push({ cle: 'aveugle' });
  if (compo.has('corbeau')) plan.push({ cle: 'corbeau' });
  plan.push({ type: 'voix', texte: 'Le jour se lève sur le village.', lever: true, duree: 50 });
  plan.push({ type: 'matin' });
  jeu.file = plan;
  suivante(partie);
}

// Construit l'étape concrète d'un rôle de nuit au moment où il est appelé.
function etapeDeNuit(partie, cle, options = {}) {
  const jeu = partie.jeu;
  const base = { type: 'nuit', role: cle, voix: voixRole(cle, 'reveil'), voixFin: voixRole(cle, 'dodo') };
  // Ben (26/12) : au premier réveil de certains rôles, le narrateur explique ce qu'ils font.
  const premiere = !jeu.reveils?.[cle];
  const appeler = (etape) => { jeu.reveils = { ...(jeu.reveils || {}), [cle]: true }; return etape; };
  if (premiere && ['fanatique', 'garde', 'tavernier', 'sorciere', 'savant-fou', 'corbeau', 'aveugle'].includes(cle)) base.voix = [base.voix, sonSeul(`${cle}-suite`)];
  const pause = () => ({ ...base, acteurs: [], factice: true, duree: 5000 + Math.floor(Math.random() * 4000) });
  const autres = (acteur) => vivants(partie).filter((x) => x.token !== acteur.token).map((x) => x.token);
  const tous = () => vivants(partie).map((x) => x.token);

  if (cle === 'fanatique') {
    appeler();
    const fan = jeu.fanatiquesEnAttente.map((t) => j(partie, t)).find((x) => x && x.etat === 'sain');
    jeu.fanatiquesEnAttente = [];
    if (!fan) return pause();
    const infectes = vivants(partie).filter((x) => x.etat === 'infecte' || x.etat === 'folie').map((x) => x.token);
    if (!infectes.length) return pause();
    return { ...base, acteurs: [fan.token], cibles: infectes, nb: 1, consigne: 'Voici les infectés. Choisis celui que tu soignes.', montrerInfectes: true, optionnel: true };
  }
  // Ben (24/12) : pas de second réveil si personne n'a pu infecter depuis le premier
  // (Sorcière et Savant Fou morts) : on ne se fonde que sur ce que tout le monde sait.
  if (options.encore && (cle === 'verification' || cle === 'infectes')) {
    if (!options.encore.some((r) => vivantAvecRole(partie, r))) return null;
    if (options.apres && !vivantAvecRole(partie, options.apres)) return null;
  }
  if (cle === 'verification') {
    return {
      ...base,
      role: null,
      voix: 'Tout le monde ouvre les yeux et regarde son téléphone, sans lever la tête.',
      voixFin: 'Fermez les yeux.',
      // Ben (24/12) : chacun coche « j'ai pris conscience de mon état » ; on continue quand tous l'ont fait.
      acteurs: vivants(partie).map((x) => x.token),
      verification: true,
    };
  }
  if (cle === 'infectes') {
    // Les infectés se voient : chacun sait qui sont les autres (le Nécromancien peut rester caché).
    const infectesVivants = vivants(partie).filter((x) => x.etat === 'infecte');
    for (const x of infectesVivants) {
      x.savoir = x.savoir || {};
      for (const y of infectesVivants) if (y !== x && y.role !== 'necromancien') x.savoir[y.token] = { ...(x.savoir[y.token] || {}), etat: 'infecte' };
    }
    // Un Nécromancien bot ouvre les yeux une fois sur deux : s'il le fait, ses infectés le connaissent.
    const necroBotOuvre = Math.random() < 0.5;
    const necroBot = infectesVivants.find((y) => y.role === 'necromancien' && y.estBot);
    if (necroBot && necroBotOuvre) for (const x of infectesVivants) if (x !== necroBot) x.savoir[necroBot.token] = { ...(x.savoir[necroBot.token] || {}), etat: 'infecte' };
    // Réveil à table : l'app attend pendant qu'ils se découvrent. L'Ermite n'en fait pas partie.
    if (options.encore) {
      return { ...base, voix: [parole('Les infectés se réveillent à nouveau. Le Nécromancien peut ouvrir les yeux, ou les garder fermés.', undefined, jeu.nuit === 1 ? 'infectes-bis-1' : null)], acteurs: [], factice: false, duree: 8000, infectes: true, necroBotOuvre };
    }
    return appeler({ ...base, voix: [parole('Les infectés se réveillent. Le Nécromancien peut ouvrir les yeux, ou les garder fermés pour cacher son identité.', undefined, premiere ? 'infectes-1' : null)], acteurs: [], factice: false, duree: 10000, infectes: true, necroBotOuvre });
  }
  const acteur = cle === 'ermite' ? j(partie, jeu.ermite?.token) : vivantAvecRole(partie, cle);
  // Ben (24/12) : un rôle mort est connu de tous, inutile de l'appeler la nuit.
  if (!acteur || !acteur.vivant) return null;
  appeler();

  switch (cle) {
    case 'garde': {
      const cibles = tous().filter((t) => t !== jeu.gardeDernier);
      const hier = jeu.gardeDernier && j(partie, jeu.gardeDernier);
      return { ...base, acteurs: [acteur.token], cibles, nb: 1, protegeHier: hier ? hier.token : null,
        consigne: hier ? `Choisis le joueur que tu protèges cette nuit. La nuit dernière, tu as protégé ${hier.nom} : pas deux fois de suite.` : 'Choisis le joueur que tu protèges cette nuit.' };
    }
    case 'tavernier':
      return { ...base, acteurs: [acteur.token], cibles: autres(acteur), nb: 1, consigne: 'Choisis un joueur : tu découvriras son rôle.' };
    case 'aveugle':
      return { ...base, acteurs: [acteur.token], cibles: autres(acteur), nb: 1, consigne: 'Choisis un joueur : tu découvriras son état.' };
    case 'necromancien': {
      // Ben (01/01) : une seule infection la 1re nuit, même sans infecté au départ (2 seulement si le réglage est coupé).
      const nb = jeu.nuit === 1 && jeu.reglages.infecteAuDepart === false ? 2 : 1;
      const cibles = vivants(partie).filter((x) => x.token !== acteur.token && x.etat === 'sain').map((x) => x.token);
      const succube = partie.joueurs.find((x) => x.vivant && x.role === 'fille-de-joie' && x.etat === 'infecte');
      // Ben (26/12) : au premier réveil, rappel que la Fille de joie peut espionner ; on lui dit ensuite de refermer les yeux.
      // Ben (31/12) : la première fois, 07 puis l'explication de la Succube ; ensuite, une seule phrase courte (08).
      const dejaSuccube = !!jeu.reveils?.succube;
      if (succube) jeu.reveils = { ...(jeu.reveils || {}), succube: true };
      const fille = premiere && !succube && partie.joueurs.some((x) => x.vivant && x.role === 'fille-de-joie');
      return {
        ...base,
        voix: fille ? [base.voix, sonSeul('necromancien-fille')] : succube ? [{ ...parole('Le Nécromancien et sa Succube se réveillent.'), avant: base.voix, son: 'necromancien-succube', court: dejaSuccube }] : base.voix,
        voixFin: succube ? [{ ...parole('Le Nécromancien et sa Succube se rendorment.'), avant: base.voixFin, son: 'necromancien-dodo-succube' }]
          : fille ? [base.voixFin, sonSeul('necromancien-dodo-fille')] : base.voixFin,
        acteurs: [acteur.token],
        observateurs: succube ? [succube.token] : [],
        cibles,
        // Le Nécromancien voit toujours qui est déjà infecté (en vert, non sélectionnable).
        dejaInfectes: vivants(partie).filter((x) => x.token !== acteur.token && x.etat === 'infecte').map((x) => x.token),
        nb: Math.min(nb, cibles.length),
        consigne: nb === 2 ? 'Première nuit : choisis les deux joueurs que tu infectes.' : 'Choisis le joueur que tu infectes.',
      };
    }
    case 'ermite':
      return { ...base, voix: [parole(base.voix, undefined, jeu.ermite.nuitsAgi ? 'ermite-2' : 'ermite-1')], acteurs: [acteur.token], cibles: autres(acteur), nb: 1, consigne: 'La folie te gagne. Choisis le joueur que tu tues.' };
    case 'sorciere': {
      const cibleNecro = jeu.ctx.ciblesNecro[0] || null;
      const options = [];
      if (acteur.etat === 'sain' && jeu.potions.soin && cibleNecro && j(partie, cibleNecro)?.vivant) options.push('soin');
      if (acteur.etat !== 'sain' && jeu.potions.infection) options.push('infection');
      if (jeu.potions.mort) options.push('mort');
      // Ben (27/12) : la première nuit, l'écran de la Sorcière s'ouvre dès la fin du premier vocal ;
      // l'explication (« suite ») est dite pendant qu'elle choisit.
      const suite = premiere && Array.isArray(base.voix) ? { voix: base.voix[0], voixPlus: { texte: [base.voix[1]], delai: 0 } } : {};
      return {
        ...base,
        ...suite,
        acteurs: [acteur.token],
        cibleNecro,
        potions: options,
        cibles: tous(),
        ciblesInfection: vivants(partie).filter((x) => x.etat === 'sain' && x.token !== acteur.token).map((x) => x.token),
        nb: 1,
        optionnel: true,
        consigne: cibleNecro ? 'Voici la cible du Nécromancien. Utilise une potion, ou ne fais rien.' : "Le Nécromancien n'a visé personne. Utilise une potion, ou ne fais rien.",
      };
    }
    case 'savant-fou':
      return { ...base, acteurs: [acteur.token], cibles: autres(acteur), nb: 1, consigne: 'Choisis le joueur qui subira ton expérience.' };
    case 'corbeau':
      return { ...base, acteurs: [acteur.token], cibles: tous(), nb: 1, consigne: 'Choisis le joueur qui aura un vote de plus contre lui demain (toi compris).' };
    default:
      return pause();
  }
}

// ------------------------------------------------------------------ Effets

function proteger(partie, cible, nature) {
  // nature : 'mort' | 'infection' | 'soin'
  const ctx = partie.jeu.ctx;
  if (ctx.protege !== cible) return false;
  if (ctx.protectionServie && !partie.jeu.reglages.gardeToutesAttaques) return false;
  const couvre = nature === 'mort' || (ctx.protectionType === 'sain' ? nature === 'infection' : nature === 'soin');
  if (!couvre) return false;
  ctx.protectionServie = true;
  if (nature !== 'soin') ctx.bruit = true;
  return true;
}

function infecter(partie, token) {
  const x = j(partie, token);
  if (!x || !x.vivant || x.etat !== 'sain') return false;
  if (proteger(partie, token, 'infection')) return false;
  const jeu = partie.jeu;
  if (x.role === 'ermite') {
    x.etat = 'folie';
    jeu.ermite = { token, nuitsAgi: 0, nuitInfection: jeu.nuit };
    jeu.ctx.cris = true;
    // La nuit de son infection, il se réveille juste après le rôle qui l'a infecté.
    jeu.file.unshift({ cle: 'ermite' });
    return true;
  }
  x.etat = 'infecte';
  jeu.ctx.nouveauxInfectes.push(token);
  return true;
}

function soigner(partie, token) {
  const x = j(partie, token);
  if (!x || !x.vivant || x.etat === 'sain') return false;
  if (proteger(partie, token, 'soin')) return false;
  // Ben (test du 24/12) : les démoniaques (Nécromancien, Succube) sont insensibles aux soins.
  // Variante « soignable » : tant qu'elle n'a pas hérité, un soin rend la Succube saine (Fille de joie).
  if (estDemoniaque(x) && !((partie.jeu.reglages?.succube || '').includes('soignable') && x.role === 'fille-de-joie')) return false;
  // Règle 8 : l'Ermite reste en folie jusqu'à sa mort, aucun soin ne le guérit.
  if (x.etat === 'folie') return false;
  x.etat = 'sain';
  return true;
}

// Toute mort passe par ici : si le Nécromancien meurt, sa Succube reprend aussitôt son rôle.
function mourir(partie, x, cause = null, par = null) {
  x.vivant = false;
  // Ben (01/01) : pour « Qui était qui » : quand et comment chacun est mort.
  const jeu = partie.jeu;
  const deNuit = !!jeu.enMatin || jeu.file.some((it) => it.type === 'matin');
  const acteur = par || (deNuit && jeu.courant?.acteurs?.length === 1 ? jeu.courant.acteurs[0] : null);
  x.mort = { cause, par: acteur, role: acteur ? j(partie, acteur)?.role : null, periode: deNuit ? 'nuit' : 'jour', n: deNuit ? jeu.nuit : jeu.jour };
  if (x.role === 'necromancien') {
    // Pour l'écran de fin : comment le (dernier) Nécromancien est mort.
    partie.jeu.mortNecro = { token: x.token, cause, par };
    const regle = partie.jeu.reglages?.succube || 'normal';
    const parLeVillage = cause === 'vote' || cause === 'emporte';
    const succube = (regle.includes('nuit') && parLeVillage) ? null
      : partie.joueurs.find((y) => y.vivant && y.role === 'fille-de-joie' && y.etat === 'infecte');
    if (succube) {
      if (regle.includes('revelee')) succube.revele = true;
      succube.role = 'necromancien';
      succube.carte = 'fille-de-joie';
      partie.jeu.eclipse = true;
    }
  }
}

function tuer(partie, token, cause, { ignorerGarde = false } = {}) {
  const x = j(partie, token);
  if (!x || !x.vivant) return false;
  if (!ignorerGarde && proteger(partie, token, 'mort')) return false;
  mourir(partie, x, cause);
  partie.jeu.ctx.morts.push({ token, cause });
  return true;
}

// ------------------------------------------------------------------ Réponses

// Applique la réponse d'un joueur à l'étape courante. Renvoie { ok } ou { ok: false, raison }.
export function repondre(partie, token, reponse = {}) {
  const jeu = partie.jeu;
  const e = jeu?.courant;
  if (!e) return { ok: false, raison: 'Aucune étape en cours.' };
  if (!(e.acteurs || []).includes(token)) return { ok: false, raison: "Ce n'est pas à toi d'agir." };
  if (e.reponses[token] !== undefined && e.type !== 'resultat' && e.type !== 'vote') return { ok: false, raison: 'Déjà répondu.' };

  // Accusé de lecture d'un résultat privé (Tavernier, Aveugle).
  if (e.type === 'resultat') {
    suivante(partie);
    return { ok: true };
  }

  const choix = Array.isArray(reponse.cibles) ? [...new Set(reponse.cibles)] : [];
  const valides = (liste) => choix.every((t) => liste.includes(t));

  if (e.type === 'nuit' && e.verification) {
    e.reponses[token] = true;
    if (Object.keys(e.reponses).length >= e.acteurs.length) suivante(partie);
    return { ok: true };
  }

  if (e.type === 'nuit') {
    if (e.role === 'sorciere') return repondreSorciere(partie, e, token, reponse);
    if (!choix.length && e.optionnel) {
      e.reponses[token] = null;
      return finirNuit(partie, e);
    }
    if (choix.length !== e.nb || !valides(e.cibles)) return { ok: false, raison: `Choisis ${e.nb} joueur${e.nb > 1 ? 's' : ''}.` };
    e.reponses[token] = choix;
    appliquerNuit(partie, e, token, choix);
    return { ok: true };
  }

  if (e.type === 'vote' || e.type === 'election') {
    // Ben (25/12) : on peut voter blanc au vote du village (le vote compte comme exprimé, contre personne).
    if (e.type === 'vote' && reponse.blanc) {
      e.reponses[token] = null;
      return { ok: true };
    }
    if (choix.length !== 1 || !e.cibles.includes(choix[0])) return { ok: false, raison: 'Choisis un joueur.' };
    if (choix[0] === token) return { ok: false, raison: 'Tu ne peux pas voter pour toi.' };
    e.reponses[token] = choix[0];
    // Le vote du village reste ouvert jusqu'à la fin du minuteur (on peut changer d'avis).
    if (e.type === 'election' && Object.keys(e.reponses).length >= e.acteurs.length) clotureVote(partie, e);
    return { ok: true };
  }

  if (e.type === 'departage' && e.blancPossible && reponse.blanc) {
    e.reponses[token] = null;
    annoncer(partie, 'Le Maire choisit le vote blanc : personne n’est condamné aujourd’hui.');
    jeu.file.unshift({ type: 'voix', texte: VOTE_BLANC, phrase: 'Le Maire choisit le vote blanc : personne n’est condamné aujourd’hui.', duree: 2000 });
    suivante(partie);
    return { ok: true };
  }
  if (e.type === 'departage' || e.type === 'emporte' || e.type === 'succession') {
    if (choix.length !== 1 || !e.cibles.includes(choix[0])) return { ok: false, raison: 'Choisis un joueur.' };
    e.reponses[token] = choix[0];
    if (e.type === 'departage') {
      condamner(partie, choix[0]);
      // Ben (25/12) : la carte choisie par le Maire grandit, les autres s'éloignent, puis elle se retourne.
      // S'il y a une Servante, elle joue d'abord, puis on revient à cette animation (voir executer).
      jeu.egaliteTranchee = [...e.cibles];
      if (jeu.file[0]?.type === 'execution') {
        jeu.file.shift();
        executer(partie, false);
      }
    } else if (e.type === 'emporte') {
      const x = j(partie, choix[0]);
      const fan = j(partie, token);
      mourir(partie, x, 'emporte', token);
      annoncer(partie, `${fan.nom} emporte ${x.nom} dans la tombe.`);
      const eclipse = jeu.eclipse;
      apresMorts(partie, [{ token: choix[0], cause: 'emporte' }]);
      // Ben (25/12) : c'est encore le jour, la mort est annoncée tout de suite.
      const etat = jeu.reglages.revelerEtatALaMort ? x.etat : null;
      const succube = eclipse ? partie.joueurs.find((y) => y.vivant && y.role === 'necromancien') : null;
      x.revele = true;
      jeu.file.unshift({ type: 'revelation', joueur: x.token, carte: carteDe(x), etat, nomRole: nomRole(x), duree: succube ? 16000 : 9000, eclipse: !!succube,
        titre: 'Emporté dans la tombe', phrase: `${fan.nom} emporte ${x.nom} dans la tombe.`,
        voix: [parole('Le Fanatique a choisi sa victime.', `${fan.nom} emporte ${x.nom} dans la tombe.`), ...parolesVictime(partie, x), ...(succube ? [TEXTE_ECLIPSE] : [])] });
    } else if (e.type === 'succession') {
      jeu.maire = choix[0];
      annoncer(partie, `${j(partie, choix[0]).nom} est ${estElle(j(partie, choix[0])) ? 'la nouvelle' : 'le nouveau'} Maire.`);
    }
    suivante(partie);
    return { ok: true };
  }

  if (e.type === 'servante') {
    e.reponses[token] = true;
    e.utilisee = true;
    suivante(partie);
    return { ok: true };
  }

  return { ok: false, raison: 'Action inattendue.' };
}

function repondreSorciere(partie, e, token, reponse) {
  const jeu = partie.jeu;
  const potion = reponse.potion || null;
  const cible = (reponse.cibles || [])[0] || null;
  if (!potion) {
    e.reponses[token] = null;
    return finirNuit(partie, e);
  }
  if (!e.potions.includes(potion)) return { ok: false, raison: 'Potion indisponible.' };
  if (potion === 'soin') {
    jeu.potions.soin = false;
    e.reponses[token] = { potion, cible: e.cibleNecro };
    // La potion de soin protège la cible du Nécromancien : elle n'est pas infectée.
    soigner(partie, e.cibleNecro);
  } else {
    const liste = potion === 'infection' ? e.ciblesInfection : e.cibles;
    if (!cible || !liste.includes(cible)) return { ok: false, raison: 'Choisis un joueur.' };
    jeu.potions[potion] = false;
    e.reponses[token] = { potion, cible };
    if (potion === 'mort') tuer(partie, cible, 'empoisonne');
    else infecter(partie, cible);
  }
  return finirNuit(partie, e);
}

function appliquerNuit(partie, e, token, choix) {
  const jeu = partie.jeu;
  const acteur = j(partie, token);
  switch (e.role) {
    case 'fanatique':
      soigner(partie, choix[0]);
      break;
    case 'garde':
      jeu.ctx.protege = choix[0];
      jeu.ctx.protectionType = acteur.etat === 'sain' ? 'sain' : 'infecte';
      jeu.gardeDernier = choix[0];
      // Le joueur protégé voit le bouclier du Garde parmi ses jetons jusqu'au prochain tour du Garde.
      jeu.bouclier = { token: choix[0], jeton: acteur.etat === 'sain' ? 'defense-sain' : 'defense-infecte' };
      break;
    case 'tavernier': {
      const c = j(partie, choix[0]);
      return montrerResultat(partie, e, token, `${c.nom} est ${nomRole(c)}.`, carteDe(c), null, c.token);
    }
    case 'aveugle': {
      const c = j(partie, choix[0]);
      // L'Ermite en folie apparaît sain.
      const etat = motEtat(c, c.etat === 'infecte' ? 'infecte' : 'sain');
      return montrerResultat(partie, e, token, `${c.nom} est ${etat}.`, null, c.etat === 'infecte' ? 'infecte' : 'sain', c.token);
    }
    case 'necromancien':
      jeu.ctx.ciblesNecro = [...choix];
      for (const t of choix) infecter(partie, t);
      break;
    case 'ermite':
      tuer(partie, choix[0], 'decapite');
      jeu.ermite.nuitsAgi += 1;
      break;
    case 'savant-fou': {
      const c = j(partie, choix[0]);
      const cibleInfectee = c.etat !== 'sain';
      if (acteur.etat === 'sain') {
        if (cibleInfectee) soigner(partie, c.token);
        else tuer(partie, c.token, 'overdose');
      } else if (cibleInfectee) tuer(partie, c.token, 'overdose');
      else infecter(partie, c.token);
      break;
    }
    case 'corbeau':
      jeu.corbeauCible = choix[0];
      break;
    default:
      break;
  }
  return finirNuit(partie, e);
}

function montrerResultat(partie, e, token, texte, role, etat, cible = null) {
  const x = j(partie, token);
  x.infos.push({ nuit: partie.jeu.nuit, texte });
  // Ce que le joueur sait désormais (sert aux bots pour jouer de façon cohérente).
  if (cible) {
    x.savoir = x.savoir || {};
    x.savoir[cible] = { ...(x.savoir[cible] || {}), ...(role ? { role } : {}), ...(etat ? { etat } : {}) };
  }
  partie.jeu.courant = nouvelleEtape(partie.jeu, {
    type: 'resultat', role: e.role, acteurs: [token], texte, carte: role, jeton: etat ? `etat-${etat}` : null, voixFin: e.voixFin, cible,
  });
  return { ok: true };
}

function finirNuit(partie) {
  suivante(partie);
  return { ok: true };
}

// ------------------------------------------------------------------ Matin

// `voix` : ce que dit le narrateur quand c'est différent du texte affiché (texte ou liste de paroles).
function annoncer(partie, texte, voix = texte) {
  partie.jeu.annonces.push(texte);
  (partie.jeu.paroles ||= []).push(...[voix].flat());
  const jeu = partie.jeu;
  const deNuit = !!jeu.enMatin || jeu.file.some((it) => it.type === 'matin');
  jeu.journal.push({ nuit: jeu.nuit, jour: jeu.jour, periode: deNuit ? 'nuit' : 'jour', n: deNuit ? jeu.nuit : jeu.jour, texte });
}

// Accords selon le pronom choisi par le joueur (Ben : « il » ou « elle »).
const estElle = (x) => x && x.pronom === 'elle';
const fem = (x) => (estElle(x) ? 'e' : '');
const ilElle = (x, maj = false) => (estElle(x) ? (maj ? 'Elle' : 'elle') : (maj ? 'Il' : 'il'));
const CAUSES = {
  empoisonne: (x) => `empoisonné${fem(x)}`,
  overdose: (x) => `mort${fem(x)} d'une overdose`,
  decapite: (x) => `décapité${fem(x)}`,
  desintegre: (x) => `désintégré${fem(x)}`,
  epuisement: (x) => `mort${fem(x)} d'épuisement`,
};
const motEtat = (x, etat = x.etat) => (etat === 'infecte' ? `infecté${fem(x)}` : etat === 'folie' ? 'en folie' : `sain${estElle(x) ? 'e' : ''}`);

function revelation(partie, x) {
  x.revele = true;
  const etat = partie.jeu.reglages.revelerEtatALaMort ? ` (${motEtat(x)})` : '';
  return `C'était ${nomRole(x)}${etat}.`;
}

// Parole à deux versions : `dire` est la phrase sans prénom que Ben peut enregistrer (voir phrases.js),
// `sinon` la phrase avec prénom, dite par la synthèse vocale tant qu'il n'y a pas d'enregistrement.
// `son` (facultatif) : enregistrement propre à ce moment du jeu, joué de préférence (voir SONS).
const parole = (dire, sinon = dire, son = null) => ({ dire, sinon, ...(son ? { son } : {}) });
// Son joué seulement s'il est enregistré.
const sonSeul = (son) => ({ son });

// Ben (26/12) : l'action et la victime sont deux enregistrements séparés, enchaînés par le narrateur.
const DE_ROLE = {
  villageois: 'd’un simple Villageois', necromancien: 'du Nécromancien', sorciere: 'de la Sorcière',
  tavernier: 'du Tavernier', aveugle: 'de l’Aveugle', 'savant-fou': 'du Savant Fou', fanatique: 'du Fanatique',
  ermite: 'de l’Ermite', 'fille-de-joie': 'de la Fille de joie', corbeau: 'du Corbeau', garde: 'du Garde', servante: 'de la Servante',
};
function parolesVictime(partie, x) {
  let de = DE_ROLE[x.role];
  if (x.role === 'fille-de-joie' && x.etat === 'infecte') de = 'de la Succube';
  if (x.role === 'necromancien' && x.carte === 'fille-de-joie') de = 'de la Succube, qui avait repris les pouvoirs du Nécromancien';
  const paroles = [parole(`Il s’agissait ${de}.`)];
  if (partie.jeu.reglages.revelerEtatALaMort) {
    const etat = { sain: 'saine', infecte: 'infectée', folie: 'en folie' }[x.etat];
    paroles.push(parole(`Cette personne était ${etat}.`, `${ilElle(x, true)} était ${motEtat(x)}.`));
  }
  return paroles;
}

const TEXTE_ECLIPSE = 'Une mystérieuse éclipse vous plonge subitement dans une nuit ténébreuse. Un rire démoniaque résonne : le Nécromancien transmet tous ses pouvoirs à sa Succube avant de rendre son dernier soupir. La partie continue.';

function preparerMatin(partie) {
  const jeu = partie.jeu;
  jeu.jour += 1;
  jeu.annonces = [];
  jeu.paroles = [];
  const ctx = jeu.ctx;

  // L'Ermite meurt d'épuisement le matin qui suit sa deuxième nuit de folie.
  if (jeu.ermite) {
    const er = j(partie, jeu.ermite.token);
    if (er && er.vivant && er.etat === 'folie' && jeu.ermite.nuitsAgi >= 2) {
      mourir(partie, er, 'epuisement');
      ctx.morts.push({ token: er.token, cause: 'epuisement' });
    }
  }

  if (!ctx.morts.length && !ctx.cris) annoncer(partie, 'Personne n’est mort cette nuit.');
  // Ben (24/12) : les cris et la victime de l'Ermite forment une seule annonce.
  const decapites = ctx.morts.filter((m) => m.cause === 'decapite').map((m) => j(partie, m.token));
  if (ctx.cris || decapites.length) {
    // Ben : « descendu » la première nuit (avec les cris), « redescendu » la deuxième.
    const debut = ctx.cris ? 'Cette nuit, vous avez entendu des cris de douleur qui ont résonné dans toute la vallée : l’Ermite est descendu au village' : 'L’Ermite est redescendu au village';
    // Phrase fixe d'abord (enregistrable par Ben), puis le nom de la victime.
    const suite = decapites.length ? `. Il a décapité ${decapites.map((x) => x.nom).join(' et ')}. ${decapites.map((x) => revelation(partie, x)).join(' ')}` : '. Mais personne n’a été décapité.';
    annoncer(partie, debut + suite, decapites.length
      ? [`${debut}.`, parole('Il a décapité quelqu’un.', `Il a décapité ${decapites.map((x) => x.nom).join(' et ')}.`), ...decapites.flatMap((x) => parolesVictime(partie, x))]
      : debut + suite);
  }
  for (const m of ctx.morts) {
    if (m.cause === 'decapite') continue;
    const x = j(partie, m.token);
    const cause = CAUSES[m.cause] ? CAUSES[m.cause](x) : `retrouvé${fem(x)} mort${fem(x)}`;
    const phrase = `${x.nom} ${/^mort/.test(cause) ? 'est' : 'a été'} ${cause}.`;
    const action = { empoisonne: 'Cette nuit, quelqu’un a été empoisonné.', overdose: 'Cette nuit, quelqu’un est mort d’une overdose.' }[m.cause] || phrase;
    // Seul l'Ermite meurt d'épuisement : son rôle et sa folie sont déjà dits par la phrase.
    const voix = m.cause === 'epuisement' ? parole('L’Ermite est mort d’épuisement.', `${x.nom}, l’Ermite, est ${cause}.`) : [parole(action, phrase), ...parolesVictime(partie, x)];
    annoncer(partie, `${phrase} ${revelation(partie, x)}`, voix);
  }
  if (ctx.bruit && ctx.protege && j(partie, ctx.protege)?.vivant) {
    const texte = `On a entendu du bruit dans la maison de ${j(partie, ctx.protege).nom}, mais ${ilElle(j(partie, ctx.protege))} semble aller bien.`;
    annoncer(partie, texte, parole('Cette nuit, on a entendu du bruit dans une maison du village, mais son habitant semble aller bien.', texte));
  }
  if (jeu.corbeauCible && j(partie, jeu.corbeauCible)?.vivant) {
    const texte = `Le Corbeau s'est posé sur la maison de ${j(partie, jeu.corbeauCible).nom} : un vote de plus contre ${estElle(j(partie, jeu.corbeauCible)) ? 'elle' : 'lui'} aujourd'hui.`;
    // `signal` : le jeton du Corbeau se dépose à l'écran quand le narrateur commence cette phrase.
    annoncer(partie, texte, { ...parole('Le Corbeau s’est posé sur une maison du village : un vote de plus contre son habitant aujourd’hui.', texte), signal: 'corbeau' });
  }
  apresMorts(partie, ctx.morts);
}

// Conséquences communes de morts : Nécromancien, Fanatique, Maire, victoire.
function apresMorts(partie, morts) {
  const jeu = partie.jeu;
  const urgentes = [];
  for (const m of morts) {
    const x = j(partie, m.token);
    if (!x) continue;
    if (!x.revele && m.cause === 'emporte') annoncer(partie, revelation(partie, x));
    if (x.role === 'fanatique') {
      if (x.etat === 'sain') jeu.fanatiquesEnAttente.push(x.token);
      else {
        const cibles = vivants(partie).map((y) => y.token);
        if (cibles.length) urgentes.push({ type: 'emporte', acteurs: [x.token], cibles, voix: [parole('Le Fanatique n’a pas dit son dernier mot.', `${x.nom} était le Fanatique. ${estElle(x) ? 'Elle emporte quelqu’un avec elle' : 'Il emporte quelqu’un avec lui'} dans la tombe.`)], consigne: 'Choisis le joueur que tu emportes dans la tombe.' });
      }
    }
    if (jeu.maire === x.token) {
      const cibles = vivants(partie).map((y) => y.token);
      jeu.maire = null;
      if (cibles.length) urgentes.push({ type: 'succession', acteurs: [x.token], cibles, voix: [parole('Le Maire est mort. Avant de partir, il désigne son successeur.', `${x.nom} était ${estElle(x) ? 'la' : 'le'} Maire. ${ilElle(x, true)} désigne son successeur.`)], consigne: 'Désigne ton successeur au poste de Maire.' });
    }
  }
  if (jeu.eclipse) {
    jeu.eclipse = false;
    annoncer(partie, TEXTE_ECLIPSE);
  }
  jeu.file.unshift(...urgentes);
}

// Ben (25/12) : l'écran de fin précise comment le Nécromancien est mort.
function mortDuNecro(partie) {
  const m = partie.jeu.mortNecro;
  const x = m && j(partie, m.token);
  if (!x) return null;
  const f = fem(x);
  const par = m.par && j(partie, m.par);
  const comment = {
    vote: `condamné${f} par le village`,
    empoisonne: `empoisonné${f} par la Sorcière`,
    decapite: `décapité${f} par l'Ermite`,
    desintegre: `désintégré${f} par le Savant Fou`,
    overdose: `mort${f} d'une overdose, à cause du Savant Fou`,
    emporte: `emporté${f} dans la tombe par ${par ? par.nom : 'le Fanatique'}`,
    epuisement: `mort${f} d'épuisement`,
  }[m.cause] || `mort${f}`;
  const titre = x.carte === 'fille-de-joie' ? 'la Succube, qui avait hérité du pouvoir du Nécromancien,' : 'le Nécromancien,';
  const verbe = /^mort/.test(comment) ? 'est' : 'a été';
  return `${x.nom}, ${titre} ${verbe} ${comment}.`;
}

export function verifierVictoire(partie) {
  const jeu = partie.jeu;
  if (jeu.vainqueur) return jeu.vainqueur;
  const necro = vivantAvecRole(partie, 'necromancien');
  if (!necro) {
    jeu.vainqueur = 'village';
    return jeu.vainqueur;
  }
  const v = vivants(partie);
  const ermiteFou = v.some((x) => x.etat === 'folie');
  if (!ermiteFou && v.every((x) => x.etat === 'infecte')) jeu.vainqueur = 'necromancien';
  return jeu.vainqueur;
}

// Ben (01/01) : « mort la nuit 2, empoisonné par Didine (Sorcière) ».
function texteMort(partie, x) {
  const m = x.mort;
  const f = fem(x);
  const par = m.par && j(partie, m.par);
  const qui = par ? `${par.nom} (${ROLE_NOM[m.role] || nomRole(par)})` : null;
  const comment = {
    vote: `condamné${f} par le village`,
    empoisonne: `empoisonné${f}${qui ? ` par ${qui}` : ' par la Sorcière'}`,
    decapite: `décapité${f}${qui ? ` par ${qui}` : ' par l’Ermite'}`,
    desintegre: `désintégré${f}${qui ? ` par ${qui}` : ' par le Savant Fou'}`,
    overdose: `mort${f} d’une overdose${qui ? `, à cause de ${qui}` : ''}`,
    emporte: `emporté${f} dans la tombe${qui ? ` par ${qui}` : ' par le Fanatique'}`,
    epuisement: `mort${f} d’épuisement`,
  }[m.cause] || `mort${f}`;
  const quand = m.periode === 'nuit' ? `nuit ${m.n}` : `jour ${m.n}`;
  return `${comment[0].toUpperCase()}${comment.slice(1)}, ${quand}.`;
}
const ROLE_NOM = { villageois: 'Villageois', necromancien: 'Nécromancien', sorciere: 'Sorcière', tavernier: 'Tavernier', aveugle: 'Aveugle',
  'savant-fou': 'Savant Fou', fanatique: 'Fanatique', ermite: 'Ermite', 'fille-de-joie': 'Fille de joie', corbeau: 'Corbeau', garde: 'Garde', servante: 'Servante' };

// ------------------------------------------------------------------ Jour

function etapeVote(partie, type) {
  const v = vivants(partie).map((x) => x.token);
  return {
    type,
    acteurs: v,
    cibles: v,
    voix: type === 'election' ? 'Le village élit son Maire. Votez sur votre téléphone.' : 'Le village débat. Votez sur votre téléphone, vous pouvez changer d’avis jusqu’à la fin du temps.',
    consigne: type === 'election' ? 'Vote pour le Maire.' : 'Débattez et votez contre le joueur à éliminer. Tu peux changer ton vote jusqu’à la fin du temps.',
    // Rappels du narrateur avant la fin du vote, s'ils sont enregistrés.
    ...(type === 'vote' ? { duree: partie.jeu.reglages.minuteurDebat * 1000, rappels: [120, 60, 30].filter((s) => s < partie.jeu.reglages.minuteurDebat).map((s) => ({ reste: s * 1000, voix: [sonSeul(`vote-${s}`)] })) } : {}),
  };
}

// Ben (31/12) : partie sans Maire : à égalité, le village revote vite, seulement entre les ex aequo.
function etapeSecondVote(partie, candidats) {
  const duree = (partie.jeu.reglages.minuteurSecondVote || 60) * 1000;
  const noms = candidats.map((t) => j(partie, t).nom);
  // Égalité entre un joueur et le vote blanc : on revote entre lui et le vote blanc.
  const liste = noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}` : `${noms[0]} et le vote blanc`;
  return {
    type: 'vote',
    second: true,
    acteurs: vivants(partie).map((x) => x.token),
    cibles: candidats,
    voix: [parole('Égalité ! Le village vote une seconde fois, seulement entre les joueurs à égalité.', `Égalité ! Le village vote une seconde fois, entre ${liste}.`, 'second-vote')],
    consigne: `Égalité : vote à nouveau, seulement entre ${liste}. Si l’égalité persiste, personne n’est condamné.`,
    duree,
    rappels: duree > 30000 ? [{ reste: 30000, voix: [sonSeul('vote-30')] }] : [],
  };
}

// Rythme du résultat du vote (partagé avec l'écran) : chaque rang a la scène pour lui PAS_RANG secondes,
// du 3e au 1er ; la carte du condamné se retourne T_RETOURNE_APRES secondes après l'arrivée du 1er.
export const PAS_RANG = 3.6;
export const T_RETOURNE_APRES = 5.6;
export const debutRangDepouillement = (n, r) => 0.3 + (n - 1 - r) * PAS_RANG;
export const debutPremier = (n) => debutRangDepouillement(n, 0);

// Ben (31/12) : audios 75 et 76, quand le vote ne condamne personne.
const VOTE_BLANC = 'Le vote blanc l’emporte : personne n’est condamné aujourd’hui.';
const PAS_D_ACCORD = 'Le village n’a pas réussi à se mettre d’accord : personne n’est condamné aujourd’hui.';

function clotureVote(partie, e, ecoule = false) {
  const jeu = partie.jeu;
  const compte = {};
  for (const c of Object.values(e.reponses)) if (c) compte[c] = (compte[c] || 0) + 1;
  if (e.type === 'vote' && jeu.corbeauCible && j(partie, jeu.corbeauCible)?.vivant) {
    compte[jeu.corbeauCible] = (compte[jeu.corbeauCible] || 0) + 1;
  }
  e.compte = compte;
  const max = Math.max(0, ...Object.values(compte));
  const tetes = Object.keys(compte).filter((t) => compte[t] === max);
  if (e.type === 'election') {
    // Ben (01/01) : à égalité, on revote une fois entre les ex aequo ; ensuite, le hasard départage.
    if (tetes.length > 1 && !e.second) {
      const noms = tetes.map((t) => j(partie, t).nom);
      const liste = `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
      jeu.file.unshift({ type: 'second-election', candidats: tetes, liste, votesPrecedents: Object.entries(e.reponses).map(([votant, cible]) => ({ votant, cible })) });
      suivante(partie);
      return;
    }
    const pool = tetes.length ? tetes : e.cibles;
    const elu = pool.length === 1 ? pool[0] : pool[Math.floor(Math.random() * pool.length)];
    jeu.maire = elu;
    annoncer(partie, `${j(partie, elu).nom} est élu${fem(j(partie, elu))} Maire${pool.length > 1 ? ' (égalité départagée au hasard)' : ''}.`);
    // Ben (25/12) : la carte de l'élu vient au centre de la table, grandit, et on l'annonce.
    jeu.file.unshift({ type: 'maire', acteurs: [], joueur: elu, egaliteHasard: pool.length > 1, duree: 9000,
      votes: Object.entries(e.reponses).map(([votant, cible]) => ({ votant, cible })),
      voixPlus: { delai: 1500, texte: [parole('Le village a un nouveau Maire.', `${j(partie, elu).nom} est élu${fem(j(partie, elu))} Maire du village.`)] } });
    suivante(partie);
    return;
  }
  // Ben (25/12) : dépouillement public avant la sentence : le 3e, le 2e puis le 1er, avec qui a voté pour qui.
  // Le vote blanc est un candidat comme un autre pour le podium ; à égalité avec le 1er, le Maire tranche.
  const corbeau = jeu.corbeauCible && j(partie, jeu.corbeauCible)?.vivant ? jeu.corbeauCible : null;
  const blancs = Object.values(e.reponses).filter((c) => c === null).length;
  const scores = { ...compte, ...(blancs ? { blanc: blancs } : {}) };
  const meilleur = Math.max(0, ...Object.values(scores));
  const enTete = Object.keys(scores).filter((t) => scores[t] === meilleur);
  const classement = Object.keys(scores).sort((a, b) => scores[b] - scores[a]).slice(0, 3).map((t) => ({
    token: t,
    blanc: t === 'blanc',
    votants: Object.keys(e.reponses).filter((v) => (t === 'blanc' ? e.reponses[v] === null : e.reponses[v] === t)),
    corbeau: t === corbeau,
    total: scores[t],
  }));
  const blancGagne = enTete.length === 1 && enTete[0] === 'blanc';
  // Ben (27/12) : égalité entre plus de 3 candidats = comme un vote blanc, personne ne meurt.
  const egaliteTotale = enTete.length > 3;
  const depouillement = classement.length || Object.keys(e.reponses).length ? {
    type: 'depouillement', acteurs: [], classement, blancs, blancGagne, egaliteTotale,
    // Ben : aucun vote n'est anonyme, chacun voit qui a voté contre qui.
    votes: Object.entries(e.reponses).map(([votant, cible]) => ({ votant, cible })),
    duree: Math.round((debutPremier(classement.length) + 16) * 1000), voix: [parole('Voici le résultat du vote.', undefined, jeu.jour === 1 && !e.second ? 'vote-resultat-1' : ecoule && Math.random() < 1 / 3 ? 'vote-ecoule' : null)],
  } : null;
  let sansCondamne = null;
  if (!enTete.length) {
    sansCondamne = PAS_D_ACCORD;
    annoncer(partie, 'Personne n’a reçu de vote : personne n’est condamné aujourd’hui.');
  } else if (egaliteTotale) {
    sansCondamne = PAS_D_ACCORD;
    annoncer(partie, `Égalité entre ${enTete.length} candidats : comme un vote blanc, personne n’est condamné aujourd’hui.`);
  } else if (blancGagne) {
    sansCondamne = VOTE_BLANC;
    // Ben (25/12) : si le vote blanc l'emporte, on ne tue personne.
    annoncer(partie, 'Le vote blanc l’emporte : personne n’est condamné aujourd’hui.');
  } else if (enTete.length === 1) {
    condamner(partie, enTete[0]);
  } else {
    const maire = j(partie, jeu.maire);
    const joueursEnTete = enTete.filter((t) => t !== 'blanc');
    const blancPossible = enTete.includes('blanc');
    if (jeu.reglages.maire === false && !e.second && joueursEnTete.length >= 1) {
      // Sans Maire : second vote entre les ex aequo (le vote blanc reste possible).
      jeu.file.unshift({ type: 'second-vote', candidats: joueursEnTete });
      if (depouillement) depouillement.secondVote = true;
    } else if (e.second) {
      if (depouillement) depouillement.encoreEgalite = true;
      sansCondamne = PAS_D_ACCORD;
      annoncer(partie, 'Encore une égalité : personne n’est condamné aujourd’hui.');
    } else if (maire && maire.vivant) {
      jeu.file.unshift({ type: 'departage', acteurs: [maire.token], cibles: joueursEnTete, blancPossible, voix: 'Égalité ! Le Maire doit trancher.',
        consigne: blancPossible ? 'Égalité avec le vote blanc : choisis qui est condamné, ou le vote blanc (personne).' : 'Égalité : choisis qui est condamné.' });
    } else {
      sansCondamne = PAS_D_ACCORD;
      annoncer(partie, 'Égalité : personne n’est condamné aujourd’hui.');
    }
  }
  // La voix le dit quand la phrase apparaît sous le podium ; sans aucun vote, il n'y a pas de podium.
  if (sansCondamne && depouillement) depouillement.voixPlus = { delai: Math.round((debutPremier(classement.length) + 2) * 1000), texte: [parole(sansCondamne)] };
  else if (sansCondamne) jeu.file.unshift({ type: 'voix', texte: sansCondamne, phrase: sansCondamne, duree: 2000 });
  if (depouillement) jeu.file.unshift(depouillement);
  suivante(partie);
}

function condamner(partie, token) {
  const jeu = partie.jeu;
  const x = j(partie, token);
  annoncer(partie, `Le village a condamné ${x.nom}.`);
  const servante = vivantAvecRole(partie, 'servante');
  jeu.condamne = token;
  const suite = [];
  if (servante && servante.token !== token) {
    suite.push({ type: 'servante', acteurs: [servante.token], cibles: [], duree: 10000, voix: 'Avant que sa carte soit retournée, la Servante peut se dévoiler pour prendre sa place.', consigne: `Veux-tu te dévoiler et reprendre le rôle de ${x.nom} ?`, optionnel: true });
  }
  suite.push({ type: 'execution' });
  jeu.file.unshift(...suite);
}

function executer(partie, servanteUtilisee, dejaCentre = false) {
  const jeu = partie.jeu;
  if (!jeu.condamne) return;
  const x = j(partie, jeu.condamne);
  jeu.condamne = null;
  const egalite = jeu.egaliteTranchee;
  jeu.egaliteTranchee = null;
  jeu.annonces = [];
  jeu.paroles = [];
  if (servanteUtilisee) {
    // La Servante reprend le rôle : pas de passation à la Succube.
    x.vivant = false;
  } else mourir(partie, x, 'vote');
  if (servanteUtilisee) {
    const servante = vivantAvecRole(partie, 'servante');
    annoncer(partie, `${servante.nom} se dévoile : c'était la Servante ! ${ilElle(servante, true)} reprend le rôle de ${x.nom}, qui meurt sans révéler sa carte.`);
    servante.role = x.role;
    if (x.carte) servante.carte = x.carte; else delete servante.carte;
    x.role = 'servante';
    delete x.carte;
    x.revele = true; // révélé comme Servante, rôle d'origine gardé secret
    if (estDemoniaque(servante) && servante.etat === 'sain') servante.etat = 'infecte';
    if (servante.role === 'fille-de-joie' && servante.etat === 'infecte') { /* devient Succube */ }
    apresMorts(partie, [{ token: x.token, cause: 'vote' }]);
    // Écran de mort : la carte montrée est celle de la Servante, l'état reste caché.
    // Ben (25/12) : la voix et l'écran disent la même chose.
    const phrase = `${servante.nom} se dévoile : c'était la Servante ! ${ilElle(servante, true)} reprend le rôle de ${x.nom}, qui meurt sans révéler sa carte.`;
    jeu.file.unshift({ type: 'revelation', joueur: x.token, carte: 'servante', etat: null, nomRole: 'la Servante', duree: 9000,
      titre: 'La Servante se dévoile', phrase, sansAnnonce: true,
      voix: [parole('La Servante se dévoile ! Elle reprend le rôle du condamné, qui meurt sans révéler sa carte.', phrase)] });
  } else {
    annoncer(partie, `${x.nom} meurt. ${revelation(partie, x)}`);
    const eclipse = jeu.eclipse;
    apresMorts(partie, [{ token: x.token, cause: 'vote' }]);
    const etat = jeu.reglages.revelerEtatALaMort ? x.etat : null;
    const succube = eclipse ? partie.joueurs.find((y) => y.vivant && y.role === 'necromancien') : null;
    const rev = { type: 'revelation', joueur: x.token, carte: carteDe(x), etat, nomRole: nomRole(x), duree: eclipse ? 16000 : 9000, eclipse: !!succube,
      voix: [parole('Le village a éliminé l’un des siens.', `${x.nom} est mort${fem(x)}.`), ...parolesVictime(partie, x), ...(succube ? [TEXTE_ECLIPSE] : [])] };
    if (egalite) jeu.file.unshift({ ...rev, egalite, dejaCentre, titre: 'Le Maire a tranché', voix: 'Le Maire a tranché.', voixPlus: { texte: rev.voix, delai: 3600 }, duree: rev.duree + 2500 });
    else jeu.file.unshift(rev);
  }
}

// ------------------------------------------------------------------ Enchaînement

// L'hôte passe l'étape courante (pause écoulée, annonces lues, débat terminé, temps de la Servante…).
// `ecoule` : le minuteur est arrivé au bout (l'hôte n'a pas passé l'étape lui-même).
export function avancer(partie, ecoule = false) {
  const e = partie.jeu?.courant;
  if (!e) return;
  if (e.type === 'servante') {
    suivante(partie);
    return;
  }
  if (e.type === 'vote' || e.type === 'election') {
    // Fin du temps de vote : les absents ne votent pas.
    clotureVote(partie, e, ecoule);
    return;
  }
  if (e.type === 'nuit' && !e.factice && e.acteurs.length) {
    // Temps écoulé sans réponse : le rôle ne fait rien cette nuit.
    suivante(partie);
    return;
  }
  suivante(partie);
}

function suivante(partie) {
  const jeu = partie.jeu;
  const precedente = jeu.courant;
  if (precedente && precedente.type === 'servante') {
    executer(partie, !!precedente.utilisee, !!precedente.choixMaire);
  }
  const pendantLaNuit = jeu.file.some((it) => it.type === 'matin');
  // L'écran de mort d'un condamné passe avant l'écran de fin.
  if (!pendantLaNuit && jeu.file[0]?.type !== 'revelation' && verifierVictoire(partie)) {
    jeu.file = [];
    const commentNecro = jeu.vainqueur === 'village' ? mortDuNecro(partie) : null;
    jeu.courant = nouvelleEtape(jeu, { type: 'fin', acteurs: [], vainqueur: jeu.vainqueur, commentNecro,
      voix: jeu.vainqueur === 'village' ? [parole('Le Nécromancien est mort.', commentNecro || undefined), 'Le village a gagné !'] : 'Tout le village est infecté. Le Nécromancien a gagné !' });
    partie.joueurs.forEach((x) => { x.revele = true; });
    return;
  }
  let item = jeu.file.shift();
  while (item) {
    if (item.type === 'execution') {
      // Exécution sans Servante en jeu.
      executer(partie, false);
      if (verifierVictoire(partie)) return suivante(partie);
      item = jeu.file.shift();
      continue;
    }
    break;
  }
  if (!item) {
    // Fin de la journée : la nuit tombe.
    return commencerNuit(partie);
  }
  if (item.cle) {
    const etape = etapeDeNuit(partie, item.cle, item);
    if (!etape) return suivante(partie);
    jeu.courant = nouvelleEtape(jeu, etape);
    return;
  }
  if (item.type === 'matin') {
    jeu.enMatin = true;
    preparerMatin(partie);
    jeu.enMatin = false;
    if (verifierVictoire(partie)) return suivante(partie);
    // Ben (01/01) : le matin passe tout seul au vote, sans attendre l'hôte (4 s après les annonces).
    jeu.courant = nouvelleEtape(jeu, { type: 'matin', acteurs: [], annonces: [...jeu.annonces], voix: [...(jeu.paroles || jeu.annonces)], duree: 4000 });
    // Puis la journée : élection du Maire le premier jour, débat, vote.
    const jour = [];
    if (jeu.jour === 1 && !jeu.maire && jeu.reglages.maire !== false) jour.push({ type: 'election' });
    jour.push({ type: 'vote' });
    jeu.file.push(...jour);
    return;
  }
  if (item.type === 'election' || item.type === 'vote') {
    jeu.annonces = [];
    jeu.paroles = [];
    jeu.courant = nouvelleEtape(jeu, etapeVote(partie, item.type));
    return;
  }
  if (item.type === 'second-election') {
    jeu.annonces = [];
    jeu.paroles = [];
    const candidats = item.candidats.filter((t) => j(partie, t)?.vivant);
    jeu.courant = nouvelleEtape(jeu, {
      ...etapeVote(partie, 'election'),
      second: true,
      cibles: candidats,
      votesPrecedents: item.votesPrecedents,
      voix: parole('Égalité ! Le village vote à nouveau pour son Maire, seulement entre les joueurs à égalité.', `Égalité ! Le village vote à nouveau pour son Maire, entre ${item.liste}.`),
      consigne: `Égalité : vote à nouveau pour le Maire, seulement entre ${item.liste}.`,
    });
    return;
  }
  if (item.type === 'second-vote') {
    jeu.annonces = [];
    jeu.paroles = [];
    const candidats = item.candidats.filter((t) => j(partie, t)?.vivant);
    if (!candidats.length) return suivante(partie);
    jeu.courant = nouvelleEtape(jeu, etapeSecondVote(partie, candidats));
    return;
  }
  if (item.type === 'debat') {
    jeu.courant = nouvelleEtape(jeu, { type: 'debat', acteurs: [], duree: jeu.reglages.minuteurDebat * 1000, voix: 'Le village débat.' });
    return;
  }
  // Ben (25/12 et 26/12) : pendant le choix de la Servante ou du Maire, le résumé du vote reste à l'écran.
  const resume = precedente?.type === 'depouillement' ? precedente : precedente?.podium;
  // Ben (27/12) : après le choix du Maire, la Servante joue devant ce choix (la carte choisie au centre),
  // pas devant le podium du vote.
  if (item.type === 'servante' && jeu.egaliteTranchee && jeu.condamne) {
    item.choixMaire = { egalite: [...jeu.egaliteTranchee], joueur: jeu.condamne };
  } else if ((item.type === 'servante' || item.type === 'departage') && resume) {
    const { votes, classement, blancs, blancGagne } = resume;
    item.podium = { votes, classement, blancs, blancGagne };
  }
  if (item.type === 'emporte' || item.type === 'succession' || item.type === 'departage' || item.type === 'servante') {
    // Un joueur mort entre-temps ne peut plus être visé.
    const cibles = item.type === 'servante' ? [] : item.cibles.filter((t) => j(partie, t)?.vivant || item.type === 'departage');
    jeu.courant = nouvelleEtape(jeu, { ...item, cibles });
    if (item.type !== 'servante' && !cibles.length) return suivante(partie);
    return;
  }
  if (item.type === 'voix') {
    const er = jeu.ermite && j(partie, jeu.ermite.token);
    const mort = item.lever && (jeu.ctx.morts.length > 0 || !!(er?.vivant && er.etat === 'folie' && jeu.ermite.nuitsAgi >= 2));
    jeu.courant = nouvelleEtape(jeu, { type: 'voix', acteurs: [], voix: [parole(item.texte, undefined, mort ? 'lever-mort' : item.son)], phrase: item.phrase || null, duree: item.duree });
    return;
  }
  if (item.type === 'depouillement' && jeu.file[0]?.type === 'execution') {
    // Ben (25/12) : la carte du condamné se retourne à la fin de l'animation du vote, sans « Continuer ».
    jeu.file.shift();
    executer(partie, false);
    if (jeu.file[0]?.type === 'revelation') {
      const rev = jeu.file.shift();
      item.mort = rev;
      item.duree += rev.eclipse ? 12000 : 6000;
      item.voixPlus = { texte: rev.voix, delai: Math.round((debutPremier(item.classement.length) + T_RETOURNE_APRES) * 1000) };
    }
  }
  if (item.type === 'revelation' && !item.voixPlus && !item.sansAnnonce && item.voix) {
    // Ben (25/12) : le rôle du mort est annoncé quand il apparaît à l'écran, pas avant que la carte se retourne.
    // La première parole (l'action) accompagne la phrase déjà affichée ; la victime attend sa carte.
    const [action, ...victime] = [item.voix].flat();
    item.voix = item.phrase ? [action] : null;
    item.voixPlus = { texte: item.phrase ? victime : [action, ...victime], delai: 3200 };
  }
  jeu.courant = nouvelleEtape(jeu, item);
}

// ------------------------------------------------------------------ Vues

// Ce que chaque joueur a le droit de voir. Jamais l'état ni le rôle des autres, sauf révélés.
export function vueJeu(partie, token) {
  const jeu = partie.jeu;
  if (!jeu) return null;
  const moi = j(partie, token);
  const e = jeu.courant;
  // Pendant le vote du village, un vivant peut changer d'avis jusqu'à la fin du minuteur.
  const monTour = !!(e && (e.acteurs || []).includes(token) && (e.reponses[token] === undefined || e.type === 'vote'));
  const observateur = !!(e && (e.observateurs || []).includes(token));
  const infecte = moi && (moi.etat === 'infecte');
  // Ben (24/12) : un mort de la nuit ne l'apprend (comme les autres) qu'au réveil.
  const pendantLaNuit = jeu.file.some((it) => it.type === 'matin');
  const mortsCaches = new Set(pendantLaNuit ? (jeu.ctx?.morts || []).map((m) => m.token) : []);
  // Le condamné reste « vivant » à l'écran tant que sa carte n'est pas retournée.
  if (e && e.type === 'depouillement' && e.mort) mortsCaches.add(e.mort.joueur);
  const dep = e && (e.type === 'depouillement' ? e : e.podium || null);
  if (e && e.type === 'revelation' && e.egalite) mortsCaches.add(e.joueur);
  const vivantVu = (x) => x.vivant || mortsCaches.has(x.token);
  // Ben (26/12) : la marque du Corbeau reste sur sa cible jusqu'à la fin du vote. Le matin, elle
  // n'apparaît qu'au moment de son annonce.
  const avantVote = e && (e.type === 'vote' || jeu.file.some((it) => it.type === 'vote'));
  const annonce = e && (e.type !== 'matin' || e.corbeauVu || e.debut);
  const vue = {
    corbeau: avantVote && annonce && jeu.corbeauCible && j(partie, jeu.corbeauCible)?.vivant ? partie.joueurs.findIndex((x) => x.token === jeu.corbeauCible) : null,
    nuit: jeu.nuit,
    jour: jeu.jour,
    maire: jeu.maire,
    vainqueur: jeu.vainqueur,
    potions: moi?.role === 'sorciere' ? { ...jeu.potions } : null,
    joueurs: partie.joueurs.map((x) => ({
      id: partie.joueurs.indexOf(x),
      nom: x.nom,
      profil: x.profil,
      pronom: x.pronom || 'il',
      vivant: vivantVu(x),
      estMaire: jeu.maire === x.token,
      // Ben (01/01) : un mort pas encore annoncé ne montre ni sa carte ni son état autour de la table.
      roleRevele: jeu.vainqueur || (x.revele && !mortsCaches.has(x.token)) ? nomRole(x) : null,
      carteRevelee: jeu.vainqueur || (x.revele && !mortsCaches.has(x.token)) ? carteDe(x) : null,
      etatRevele: jeu.vainqueur || (x.revele && !mortsCaches.has(x.token) && jeu.reglages.revelerEtatALaMort) ? x.etat : null,
      mort: jeu.vainqueur && x.mort ? texteMort(partie, x) : null,
    })),
    moi: moi ? {
      id: partie.joueurs.indexOf(moi),
      role: moi.role,
      carte: carteDe(moi),
      nomRole: nomRole(moi),
      etat: moi.etat,
      vivant: vivantVu(moi),
      infos: moi.infos,
      bouclier: jeu.bouclier && jeu.bouclier.token === moi.token ? jeu.bouclier.jeton : null,
    } : null,
    etape: e ? {
      id: e.id,
      type: e.type,
      role: e.role || null,
      duree: e.duree || null,
      debut: e.debut || null,
      monTour,
      observateur,
      second: !!e.second,
      annonces: e.annonces || null,
      vainqueur: e.vainqueur || null,
      commentNecro: e.commentNecro || null,
      blancPossible: !!e.blancPossible,
      maireElu: e.type === 'maire' ? partie.joueurs.findIndex((x) => x.token === e.joueur) : null,
      // Ben (01/01) : qui a voté pour qui à l'élection du Maire.
      votesElection: (e.type === 'maire' ? e.votes : e.type === 'election' ? e.votesPrecedents : null)?.map((v) => ({ votant: partie.joueurs.findIndex((x) => x.token === v.votant), cible: partie.joueurs.findIndex((x) => x.token === v.cible) })) || null,
      etapeNuit: ['nuit', 'resultat'].includes(e.type) ? (e.verification ? 'Chacun découvre son état' : e.infectes ? 'Réveil des infectés' : e.role && DE_ROLE[e.role] ? `Tour ${DE_ROLE[e.role]}` : null) : null,
      egaliteHasard: !!e.egaliteHasard,
      phrase: e.type === 'voix' ? e.phrase || null : null,
      egalite: e.type === 'departage' ? (e.cibles || []).map((t) => partie.joueurs.findIndex((x) => x.token === t)) : null,
      choixMaire: e.choixMaire ? { egalite: e.choixMaire.egalite.map((t) => partie.joueurs.findIndex((x) => x.token === t)), joueur: partie.joueurs.findIndex((x) => x.token === e.choixMaire.joueur) } : null,
      compte: e.compte || null,
      depouillement: dep ? {
        votes: (dep.votes || []).map((v) => ({ votant: partie.joueurs.findIndex((x) => x.token === v.votant), cible: v.cible ? partie.joueurs.findIndex((x) => x.token === v.cible) : null })),
        mort: e.mort ? {
          joueur: partie.joueurs.findIndex((x) => x.token === e.mort.joueur),
          carte: e.mort.carte,
          nomRole: e.mort.nomRole,
          etat: e.mort.etat,
          eclipse: !!e.mort.eclipse,
          jetonEtat: e.mort.etat ? (e.mort.etat === 'infecte' ? 'mort-infecte' : e.mort.etat === 'folie' ? 'mort-folie' : 'mort-sain') : null,
          jetonVivant: e.mort.etat ? (e.mort.carte === 'ermite' ? (e.mort.etat === 'folie' ? 'ermite-folie' : 'ermite-sain') : (e.mort.etat === 'infecte' ? 'etat-infecte' : 'etat-sain')) : null,
        } : null,
        blancs: dep.blancs,
        blancGagne: !!dep.blancGagne,
        egaliteTotale: !!dep.egaliteTotale,
        secondVote: !!dep.secondVote,
        encoreEgalite: !!dep.encoreEgalite,
        classement: dep.classement.map((c) => ({
          blanc: !!c.blanc,
          joueur: c.blanc ? null : partie.joueurs.findIndex((x) => x.token === c.token),
          corbeau: c.corbeau,
          total: c.total,
          votants: c.votants.map((v) => partie.joueurs.findIndex((x) => x.token === v)),
        })),
      } : null,
      revelation: e.type === 'revelation' ? {
        joueur: partie.joueurs.findIndex((x) => x.token === e.joueur),
        nom: j(partie, e.joueur)?.nom,
        titre: e.titre || null,
        phrase: e.phrase || null,
        sansAnnonce: !!e.sansAnnonce,
        egalite: e.egalite ? e.egalite.map((t) => partie.joueurs.findIndex((x) => x.token === t)) : null,
        dejaCentre: !!e.dejaCentre,
        carte: e.carte,
        nomRole: e.nomRole,
        etat: e.etat,
        eclipse: !!e.eclipse,
        jetonEtat: e.etat ? (e.etat === 'infecte' ? 'mort-infecte' : e.etat === 'folie' ? 'mort-folie' : 'mort-sain') : null,
          jetonVivant: e.etat ? (e.carte === 'ermite' ? (e.etat === 'folie' ? 'ermite-folie' : 'ermite-sain') : (e.etat === 'infecte' ? 'etat-infecte' : 'etat-sain')) : null,
      } : null,
    } : null,
    journal: jeu.journal.slice(-80),
  };
  if (e && monTour) {
    const ids = (liste) => (liste || []).map((t) => partie.joueurs.findIndex((x) => x.token === t));
    Object.assign(vue.etape, {
      consigne: e.consigne || null,
      cibles: ids(e.cibles),
      ciblesInfection: ids(e.ciblesInfection),
      nb: e.nb || 1,
      optionnel: !!e.optionnel,
      potions: e.potions || null,
      cibleNecro: e.cibleNecro ? ids([e.cibleNecro])[0] : null,
      infectesVisibles: e.montrerInfectes ? ids(e.cibles) : null,
      dejaInfectes: e.dejaInfectes ? ids(e.dejaInfectes) : null,
      protegeHier: e.protegeHier ? ids([e.protegeHier])[0] : null,
      texte: e.texte || null,
      carte: e.carte || null,
      jeton: e.jeton || null,
      cibleResultat: e.type === 'resultat' && e.cible ? ids([e.cible])[0] : null,
    });
  }
  if (e && e.type === 'nuit' && e.verification && moi?.vivant) {
    vue.etape.verifie = true;
  }
  if (e && e.type === 'nuit' && e.infectes && infecte) {
    vue.etape.ouvreLesYeux = true;
    // Ben (25/12) : en partie avec bots, on voit à l'écran quels bots ont « ouvert les yeux »
    // (les vrais joueurs, eux, se voient à table). Un Nécromancien bot les ouvre une fois sur deux.
    if (e.necroBotOuvre === undefined) e.necroBotOuvre = Math.random() < 0.5;
    const bots = vivants(partie).filter((x) => x.estBot && x.token !== token
      && (x.role === 'necromancien' ? e.necroBotOuvre : x.etat === 'infecte'));
    if (bots.length) vue.etape.botsYeuxOuverts = bots.map((x) => partie.joueurs.indexOf(x));
  }
  if (e && observateur && e.type === 'nuit' && e.role === 'necromancien') {
    const necro = vivantAvecRole(partie, 'necromancien');
    vue.etape.texte = `Tu te réveilles avec ton Nécromancien : ${necro?.nom}.`;
  }
  if (e && (e.type === 'vote' || e.type === 'election')) {
    vue.etape.aVote = e.reponses[token] !== undefined;
    // On ne vote jamais pour soi (Maire comme village).
    if (vue.etape.cibles && vue.moi) vue.etape.cibles = vue.etape.cibles.filter((id) => id !== vue.moi.id);
    if (e.type === 'vote' && e.acteurs.includes(token)) {
      vue.etape.monVote = e.reponses[token] ? partie.joueurs.findIndex((x) => x.token === e.reponses[token]) : null;
      vue.etape.monVoteBlanc = e.reponses[token] === null;
    }
    vue.etape.votants = Object.keys(e.reponses).length;
    // Ben (25/12) : un petit « v » à côté de ceux qui ont déjà voté (sans dire pour qui).
    vue.etape.ontVote = Object.keys(e.reponses).map((t) => partie.joueurs.findIndex((x) => x.token === t));
    vue.etape.total = e.acteurs.length;
  }
  return vue;
}

// Traduit une réponse venant du réseau (identifiants de position) en jetons de joueurs.
export function traduireReponse(partie, reponse) {
  const cibles = (reponse?.cibles || []).map((i) => partie.joueurs[i]?.token).filter(Boolean);
  return { ...reponse, cibles };
}
