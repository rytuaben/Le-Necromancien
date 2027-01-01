// Écrans de la partie (nuit, matin, débat, votes, fin), pour chaque joueur.
// Ne fait qu'afficher la vue envoyée par l'hôte ; les clics passent par app.js (data-action).

import { imageRole, ROLE_PAR_ID } from './roles.js?v=0.11.31';
import { debutPremier, debutRangDepouillement, PAS_RANG, T_RETOURNE_APRES } from './moteur.js?v=0.11.31';
import { avatar } from './profils.js?v=0.11.31';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jeton = (nom) => `jetons/${nom}.webp`;

function nom(vue, id) {
  return vue.joueurs[id]?.nom ?? '?';
}

function minuteur(etape) {
  if (!etape.duree || !etape.debut) return '';
  const fin = etape.debut + etape.duree;
  return `<p class="minuteur" data-fin="${fin}"></p>`;
}

// Table ronde vue depuis ma place : je suis en bas, les autres suivent dans le sens des aiguilles
// d'une montre (mon voisin de gauche est donc à gauche de l'écran), comme autour de la vraie table.
// `siege(i)` renvoie le contenu d'une place ; `moi` est ma place (index), ou 0 si je n'en ai pas.
export function positionPlace(n, moi, i) {
  const taille = Math.min(21, Math.max(10, 150 / n));
  const rayon = 50 - taille * 0.62;
  const k = (i - (moi ?? 0) + n) % n;
  const angle = Math.PI / 2 + (k * 2 * Math.PI) / n;
  return { x: 50 + rayon * Math.cos(angle), y: 50 + rayon * Math.sin(angle), taille };
}

// Jeton du Corbeau (Ben, 26/12) : posé sur la place du joueur qui a un vote de plus.
const marqueCorbeau = () => `<img class="jeton-corbeau" src="${jeton('corbeau')}" alt="Jeton du Corbeau : un vote de plus" draggable="false">`;

export function tableRonde(n, moi, siege, centre = '') {
  if (!n) return '';
  const places = [];
  for (let i = 0; i < n; i++) {
    const { x, y, taille } = positionPlace(n, moi, i);
    places.push(`<div class="place" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--taille:${taille.toFixed(2)}cqw">${siege(i)}</div>`);
  }
  return `<div class="table-ronde"><div class="plateau"></div>${places.join('')}${centre}</div>`;
}

// Choix d'un ou plusieurs joueurs, sur la table ronde. Les joueurs non sélectionnables restent
// à leur place (grisés) pour que le cercle corresponde toujours à ce qu'on voit devant soi.
function listeCibles(vue, ids, selection, max, actuel = null, verts = null, marque = null, centre = '', texteVert = 'infecté') {
  const moi = vue.moi?.id ?? 0;
  return tableRonde(vue.joueurs.length, moi, (id) => {
    const j = vue.joueurs[id];
    const visuel = j.carteRevelee ? `<img src="${imageRole(j.carteRevelee)}" alt="" draggable="false">` : avatar(j.nom, j.profil);
    const aVote = vue.etape?.ontVote?.includes(id) ? '<span class="a-vote" title="A voté">✓</span>' : '';
    const etiquettes = `${aVote}${j.estMaire ? '<span class="etiquette">maire</span>' : ''}${id === moi ? '<span class="etiquette">toi</span>' : ''}`;
    const contenu = `${visuel}${vue.corbeau === id ? marqueCorbeau() : ''}<span class="nom-place">${esc(j.nom)}</span>${etiquettes}`;
    if (verts?.includes(id)) {
      return `<div class="siege infecte">${contenu}<span class="etiquette">${texteVert}</span></div>`;
    }
    if (!ids.includes(id)) {
      const bouclier = marque && marque.id === id ? `<img class="marque" src="${jeton(marque.jeton)}" alt=""><span class="etiquette">${esc(marque.texte)}</span>` : '';
      return `<div class="siege inactif ${j.vivant ? '' : 'mort'}">${contenu}${bouclier}</div>`;
    }
    const choisi = selection.ids.includes(id);
    return `<button class="siege cible ${choisi ? 'choisie' : ''} ${id === actuel ? 'actuel' : ''}" data-action="choisir" data-id="${id}" data-max="${max}">${contenu}</button>`;
  }, centre);
}

// Jeton d'état d'un mort, et celui qu'il avait de son vivant.
const jetonDuMort = (etat) => (etat === 'infecte' ? 'mort-infecte' : etat === 'folie' ? 'mort-folie' : 'mort-sain');
const jetonDuVivant = (carte, etat) => (carte === 'ermite' ? (etat === 'folie' ? 'ermite-folie' : 'ermite-sain') : (etat === 'infecte' ? 'etat-infecte' : 'etat-sain'));

// Mon identité, visible seulement en gardant le doigt appuyé (comme la carte au salon).
function maCarte(vue) {
  const m = vue.moi;
  if (!m) return '';
  let jetonEtat = m.etat === 'infecte' ? 'etat-infecte' : 'etat-sain';
  if (m.role === 'ermite') jetonEtat = m.etat === 'folie' ? 'ermite-folie' : 'ermite-sain';
  const jetons = m.vivant ? [jetonEtat] : [jetonDuMort(m.etat)];
  if (m.role === 'garde') jetons.push(m.etat === 'sain' ? 'defense-sain' : 'defense-infecte');
  if (m.role === 'necromancien') jetons.push('necromancien');
  // Le Garde qui s'est protégé lui-même n'a pas besoin d'un second bouclier (Ben, 25/12).
  const protegeSoi = m.role === 'garde' && m.bouclier;
  if (m.bouclier && !protegeSoi) jetons.push(m.bouclier);
  if (vue.potions) {
    for (const p of ['soin', 'mort', 'infection']) jetons.push(vue.potions[p] ? `potion-${p}` : `potion-${p}-usee`);
  }
  return `
    <div class="ma-carte" data-carte>
      <div class="mini-carte ${m.vivant ? '' : 'morte'}">
        <div class="retournement">
          <img class="face verso" src="cartes/verso.webp" alt="" draggable="false">
          <img class="face recto" src="${imageRole(m.carte || m.role)}" alt="" draggable="false">
        </div>
      </div>
      <div class="description" data-description>
        <strong>${esc(m.nomRole)}</strong> · ${m.etat === 'infecte' ? 'infecté' : m.etat === 'folie' ? 'en folie' : 'sain'}${m.vivant ? '' : ' · mort'}
        <p class="pouvoir">${esc(ROLE_PAR_ID[m.carte || m.role]?.pouvoir || '')}${m.role === 'necromancien' && m.carte === 'fille-de-joie' ? ' Tu détiens maintenant le pouvoir du Nécromancien : chaque nuit, tu infectes un joueur sain.' : ''}</p>
        ${protegeSoi ? `<p class="note">Tu t'es protégé${vue.joueurs?.[m.id]?.pronom === 'elle' ? 'e' : ''} toi-même jusqu'à ton prochain tour.</p>` : ''}
        <div class="jetons">${jetons.map((n, i) => (/^(etat-|ermite-|mort-|necromancien$)/.test(n)
          ? jeton3D(n, 'jeton-carte', { retourne: false })
          : `<img src="${jeton(n)}" alt="${n}" style="animation-delay:${120 + i * 110}ms">`)).join('')}</div>
      </div>
      <span class="astuce">Appuie longuement pour voir ta carte</span>
    </div>`;
}

// Emplacement de l'œil animé (l'œil lui-même vit hors du rendu pour que ses animations ne redémarrent pas).
// Blanc de l'œil : jaune pour le détenteur du pouvoir du Nécromancien (Succube comprise), teinté pour les infectés.
let teinteOeil = 'sain';
// Tranche des jetons quand ils se retournent : six faces latérales autour de l'hexagone, pour une
// épaisseur proche de celle d'une pièce de 2 € (2,2 mm pour 25,75 mm, soit 8,5 %).
// Couleur de chaque côté calculée d'avance (au lieu d'un filtre brightness, que la carte graphique
// doit appliquer à chaque image) : même rendu, moins de travail.
const teinteCote = (l) => `rgb(${[87, 82, 76].map((c) => Math.round(c * l)).join(',')})`;
const EPAISSEUR = [0, 60, 120, 180, 240, 300].map((a) => `<i class="cote" style="--a:${a}deg;background:${teinteCote(0.62 + 0.18 * Math.cos((a + 90) * Math.PI / 180))}"></i>`).join('');
// Jeton d'état en 3D (épais, verso au dos). Sans nom : posé face cachée. « retourne » : il se
// retourne à l'apparition (délai --d) ; sinon il est déjà posé face visible.
function jeton3D(nom, classe = '', { retourne = true, delai = 0.3 } = {}) {
  const etat = !nom ? 'cache' : retourne ? 'se-retourne' : 'visible';
  return `<span class="jeton3d ${etat} ${classe}" style="--d:${delai}s"><span class="retournement"><img class="face dos-jeton" src="jetons/jeton-verso.webp" alt="" draggable="false">${EPAISSEUR}<img class="face recto" src="${nom ? jeton(nom) : 'jetons/jeton-verso.webp'}" alt="" draggable="false"></span></span>`;
}
// Jeton d'un joueur qui meurt (Ben, 26/12) : le verso se retourne sur l'état en vie, puis le jeton
// fait un tour complet sur lui-même et montre la version morte.
const facesDuMort = (vivant, mort) => `<span class="retournement"><img class="face dos-jeton" src="jetons/jeton-verso.webp" alt="" draggable="false">${EPAISSEUR}<img class="face recto" src="${jeton(vivant || mort)}" alt="" draggable="false"><img class="face recto devient-mort" src="${jeton(mort)}" alt="" draggable="false"></span>`;
// Jeton de potion (rectangle debout) : quatre côtés ; le verso montre la potion consommée.
const TRANCHE_POTION = ['g', 'd', 'h', 'b'].map((c) => `<i class="cote-potion ${c}"></i>`).join('');
const placeOeil = (mode, etat) => `<div class="place-oeil" data-oeil="${mode}" data-etat="${etat || 'sain'}" data-blanc="${etat === 'mort' ? `mort-${teinteOeil === 'sain' ? 'sain' : 'infecte'}` : teinteOeil}"></div>`;

// La carte (Tavernier) ou le jeton (Aveugle) du joueur choisi quitte sa place, glisse au centre
// de la table en grandissant, puis se retourne.
function decouverteSurLaTable(vue, etape) {
  const n = vue.joueurs.length;
  const moi = vue.moi?.id ?? 0;
  const cible = etape.cibleResultat;
  const face = etape.carte
    ? `<img class="face recto" src="${imageRole(etape.carte)}" alt="" draggable="false">`
    : `<img class="face recto" src="${jeton(etape.jeton)}" alt="" draggable="false">`;
  const dos = etape.carte ? '<img class="face verso" src="cartes/verso.webp" alt="" draggable="false">' : '<img class="face dos-jeton" src="jetons/jeton-verso.webp" alt="" draggable="false">' + EPAISSEUR;
  if (cible === null || cible === undefined) {
    return `<div class="${etape.carte ? 'carte-decouverte' : 'jeton-decouvert'}"><div class="retournement">${dos}${face}</div></div>`;
  }
  const p = positionPlace(n, moi, cible);
  const voyage = `<div class="voyage ${etape.carte ? '' : 'jeton'}" style="--x0n:${p.x.toFixed(2)};--y0n:${p.y.toFixed(2)};--t0n:${p.taille.toFixed(2)}"><div class="retournement">${dos}${face}</div></div>`;
  return tableRonde(n, moi, (i) => `
    <div class="siege inactif ${i === cible ? 'vide' : ''}">
      ${avatar(vue.joueurs[i].nom, vue.joueurs[i].profil)}
      <span class="nom-place">${esc(vue.joueurs[i].nom)}</span>
    </div>`, voyage);
}

function ecranIntroOeil(vue, etape) {
  teinteOeil = vue.moi?.role === 'necromancien' ? 'necro' : vue.moi?.etat || 'sain';
  return `${placeOeil('intro', vue.moi?.etat)}
    <section class="ecran-nuit">
      <p class="grand">Cet œil te guide pendant la nuit.</p>
      <p class="note">Ouvert, il t'indique que tu peux ouvrir les yeux ; fermé, garde-les fermés. Sa couleur te rappelle ton état.</p>
    </section>`;
}

function ecranNuit(vue, etape, selection) {
  teinteOeil = vue.moi?.role === 'necromancien' ? 'necro' : vue.moi?.etat || 'sain';
  // L'œil ne s'ouvre qu'une fois que le narrateur a appelé le rôle (debut est fixé après la voix).
  if (etape.type === 'nuit' && !etape.debut && !(vue.moi && !vue.moi.vivant)) {
    return etapeDeNuit(etape) + placeOeil('ferme', vue.moi?.etat) + ecranNuitCorps(vue, { ...etape, monTour: false, verifie: false, ouvreLesYeux: false, observateur: false }, selection);
  }
  const yeuxOuverts = etape.monTour || etape.ouvreLesYeux || (etape.observateur && etape.texte);
  // La Fille de joie saine peut espionner pendant le tour du Nécromancien : l'œil s'entrouvre.
  const espionne = !yeuxOuverts && vue.moi?.vivant && vue.moi.role === 'fille-de-joie' && vue.moi.etat === 'sain' && etape.role === 'necromancien';
  // Ben : un mort a un œil mi-clos, iris pâle, sans pupille.
  if (vue.moi && !vue.moi.vivant) return placeOeil('mort', 'mort') + etapeDeNuit(etape) + ecranNuitCorps(vue, etape, selection);
  return etapeDeNuit(etape) + placeOeil(yeuxOuverts ? 'ouvert' : espionne ? 'entrouvert' : 'ferme', vue.moi?.etat) + (yeuxOuverts ? monEtat(vue, etape) : '') + ecranNuitCorps(vue, etape, selection);
}

// Ben (01/01) : une phrase dit l'étape de la nuit en cours (le narrateur l'annonce de toute façon).
const etapeDeNuit = (etape) => (etape.etapeNuit ? `<p class="etape-nuit">${esc(etape.etapeNuit)}</p>` : '');

// Quand on ouvre les yeux la nuit, on voit tout de suite son jeton d'état : on sait dans quel camp on est.
export function jetonEtat(role, etat) {
  if (role === 'ermite') return etat === 'folie' ? 'ermite-folie' : 'ermite-sain';
  return etat === 'infecte' ? 'etat-infecte' : 'etat-sain';
}
function monEtat(vue, etape) {
  const m = vue.moi;
  if (!m) return '';
  // Le détenteur du pouvoir du Nécromancien voit le jeton Nécromancien à la place de son jeton d'état.
  const necro = m.role === 'necromancien';
  const texte = necro ? 'Tu détiens le pouvoir du Nécromancien' : m.etat === 'infecte' ? 'Tu es infecté' : m.etat === 'folie' ? 'Tu es en folie' : 'Tu es sain';
  const img = necro ? 'necromancien' : jetonEtat(m.role, m.etat);
  return `<div class="mon-etat ${m.etat}" data-anim="etat-${etape.id}">${jeton3D(img, 'jeton-etat', { delai: 0.2 })}<span>${texte}</span></div>`;
}

function ecranNuitCorps(vue, etape, selection) {
  if (etape.verifie) {
    if (!etape.monTour) {
      return `
      <section class="panneau centre ecran-nuit">
        <p class="grand">Referme les yeux.</p>
        <p class="note">On attend que tout le monde ait vu son état.</p>
      </section>`;
    }
    return `
      <section class="panneau centre">
        <p class="grand">Regarde ton état, garde la tête baissée.</p>
        <p class="note">Cache ton écran contre toi.</p>
        ${vue.moi?.etat === 'folie' ? '<p class="avertissement-nuit">Tu es en folie, mais tu n’es pas infecté : ne te réveille pas avec les infectés.</p>' : ''}
        ${vue.moi?.role === 'fille-de-joie' && vue.moi.etat === 'sain' ? '<p class="avertissement-nuit">Tu es saine : ne te réveille pas avec les infectés. Tu peux seulement entrouvrir les yeux pendant le tour du Nécromancien pour l\'espionner.</p>' : ''}
        <button class="btn" data-action="vu">J'ai pris conscience de mon état</button>
      </section>`;
  }
  if (etape.type === 'resultat' && etape.monTour) {
    return `
      <section class="panneau centre">
        <p class="consigne">Résultat</p>
        <div class="decouverte" data-anim="decouverte-${etape.id}">
          ${decouverteSurLaTable(vue, etape)}
          <p class="grand texte-decouverte">${esc(etape.texte)}</p>
        </div>
        <button class="btn" data-action="vu">J'ai vu, je me rendors</button>
      </section>`;
  }
  if (etape.monTour && etape.role === 'sorciere') return ecranSorciere(vue, etape, selection);
  if (etape.monTour) {
    return `
      <section class="panneau">
        <p class="consigne">${esc(etape.consigne)}</p>
        ${etape.infectesVisibles ? '<p class="note">Infectés encore en vie :</p>' : ''}
        ${listeCibles(vue, etape.cibles, selection, etape.nb, null, etape.dejaInfectes, etape.protegeHier !== null && etape.protegeHier !== undefined ? { id: etape.protegeHier, jeton: vue.moi?.etat === 'sain' ? 'defense-sain' : 'defense-infecte', texte: 'hier' } : null)}
        <button class="btn" data-action="valider" ${selection.ids.length === etape.nb ? '' : 'disabled'}>${['tavernier', 'aveugle'].includes(etape.role) ? 'Révéler' : 'Valider'}</button>
        ${etape.optionnel ? '<button class="btn secondaire" data-action="rien">Ne rien faire</button>' : ''}
      </section>`;
  }
  if (etape.ouvreLesYeux) {
    return `
      <section class="panneau centre nuit-infectes">
        <div data-anim="infectes-${etape.id}">${jeton3D('etat-infecte', 'jeton-grand', { delai: 0.4 })}</div>
        ${vue.moi?.role === 'necromancien'
          ? `<p class="grand">Les infectés ouvrent les yeux.</p>
        <p>À toi de voir : ouvre les yeux pour les découvrir, ou garde-les fermés pour cacher ton identité. Tu sais déjà qui est infecté : ils sont en vert quand tu choisis ta cible.</p>`
          : `<p class="grand">Ouvre les yeux : tu es infecté.</p>
        <p>Repère les autres infectés autour de la table, en silence.</p>`}
        ${etape.botsYeuxOuverts ? `<p class="note">Bots qui ont les yeux ouverts :</p>${listeCibles(vue, [], { ids: [] }, 0, null, etape.botsYeuxOuverts, null, '', 'yeux ouverts')}` : ''}
      </section>`;
  }
  if (etape.observateur && etape.texte) {
    return `<section class="panneau centre"><p class="grand">${esc(etape.texte)}</p></section>`;
  }
  // Ben : un mort ne doit pas lire « Ferme les yeux » ; il garde le message des morts.
  if (vue.moi && !vue.moi.vivant) {
    return `
    <section class="ecran-nuit">
      <p class="lune">☾</p>
      <p class="grand">Tu es mort.</p>
      <p class="note">Tu peux suivre la partie, mais plus parler ni voter.</p>
    </section>`;
  }
  return `
    <section class="ecran-nuit">
      <p class="lune">☾</p>
      <p class="grand">Ferme les yeux.</p>
      <p class="note">Ton téléphone restera muet. Quand c'est ton tour, ton action t'attendra ici.</p>
    </section>`;
}

function ecranSorciere(vue, etape, selection) {
  const potion = selection.potion;
  const bouton = (p, texte) => {
    const dispo = etape.potions.includes(p);
    // Potion interdite par mon état : barrée (le Soin quand je suis infectée, l'Infection quand je suis saine).
    const etat = vue.moi?.etat;
    const interdite = (p === 'soin' && etat !== 'sain') || (p === 'infection' && etat === 'sain');
    const usee = vue.potions && !vue.potions[p];
    return `<button class="potion ${potion === p ? 'choisie' : ''} ${interdite ? 'barree' : ''}" data-action="potion" data-potion="${p}" ${dispo ? '' : 'disabled'}>
      <span class="potion-jeton ${usee ? 'usee' : ''}">
        <span class="bascule"><span class="avant"><img class="vide" src="${jeton(`potion-${p}-vide`)}" alt=""><img class="plein" src="${jeton(`potion-${p}`)}" alt=""></span>${TRANCHE_POTION}<span class="arriere"><img src="${jeton(`potion-${p}-usee`)}" alt=""></span></span>
        <img class="couchee" src="${jeton(`potion-${p}-usee`)}" alt="">
        <i class="bulle"></i><i class="bulle"></i><i class="bulle"></i><i class="bulle"></i><i class="bulle"></i><i class="bulle"></i>
      </span><span>${texte}</span></button>`;
  };
  let suite = '';
  if (potion === 'soin') {
    suite = `<p>Tu sauves <strong>${esc(nom(vue, etape.cibleNecro))}</strong>.</p><button class="btn" data-action="valider">Utiliser la potion de soin</button>`;
  } else if (potion === 'mort' || potion === 'infection') {
    const ids = potion === 'mort' ? etape.cibles : etape.ciblesInfection;
    suite = `<p class="note">Sur qui ?</p>${listeCibles(vue, ids, selection, 1)}
      <button class="btn" data-action="valider" ${selection.ids.length === 1 ? '' : 'disabled'}>Utiliser la potion</button>`;
  }
  return `
    <section class="panneau">
      <p class="consigne">${esc(etape.consigne)}</p>
      ${etape.cibleNecro !== null ? `<p class="grand centre">Cible du Nécromancien : <strong>${esc(nom(vue, etape.cibleNecro))}</strong></p>` : ''}
      <div class="potions">
        ${bouton('soin', 'Soin')}${bouton('mort', 'Mort')}${bouton('infection', 'Infection')}
      </div>
      ${suite}
      <button class="btn secondaire" data-action="rien">Ne rien faire</button>
    </section>`;
}

// Quand la mort d'un joueur est mise en scène à l'écran, sa place autour de la table attend ce moment
// pour changer (secondes). null : la scène n'a pas encore commencé, la place ne montre rien.
function attenteDuMort(vue, id) {
  const e = vue.etape;
  if (e?.type === 'depouillement' && e.depouillement?.mort?.joueur === id) {
    return e.debut ? debutPremier(e.depouillement.classement.length) + T_RETOURNE_APRES : null;
  }
  if (e?.type === 'revelation' && e.revelation?.joueur === id) {
    if (!e.revelation.egalite) return 1.3;
    return e.debut ? 2.2 : null;
  }
  return 0.4;
}

export function listeVillage(vue, { rolesBots = null } = {}) {
  // Ben (25/12) : le village en cercle, comme autour de la vraie table.
  const moi = vue.moi?.id ?? 0;
  return tableRonde(vue.joueurs.length, moi, (id) => {
    const j = vue.joueurs[id];
    const etat = j.etatRevele;
    const attente = j.vivant ? null : attenteDuMort(vue, id);
    const enSursis = !j.vivant && attente === null;
    const meurt = !j.vivant && !enSursis && j.carteRevelee;
    const jet = etat ? jetonDuVivant(j.carteRevelee, etat) : null;
    const visuel = meurt
      ? `<span class="visuel-place"><img src="${imageRole(j.carteRevelee)}" alt="" draggable="false"><span class="avant-mort">${avatar(j.nom, j.profil)}</span>${etat ? `<span class="jeton3d jeton-place meurt">${facesDuMort(jet, jetonDuMort(etat))}</span>` : ''}</span>`
      : j.carteRevelee && !enSursis
      ? `<span class="visuel-place"><img src="${imageRole(j.carteRevelee)}" alt="" draggable="false">${jet ? jeton3D(jet, 'jeton-place', { delai: 0.4 }) : ''}</span>`
      : vue.corbeau === id
        ? `<span class="visuel-place corbeau-arrive" data-anim="corbeau-jour-${vue.jour}">${avatar(j.nom, j.profil)}${jeton3D(null, 'jeton-place')}${marqueCorbeau()}</span>`
        : `<span class="visuel-place">${avatar(j.nom, j.profil)}${jeton3D(null, 'jeton-place')}</span>`;
    const role = j.roleRevele && !enSursis ? `${j.roleRevele}${etat ? ` · ${etat === 'infecte' ? 'infecté' : etat === 'folie' ? 'folie' : 'sain'}` : ''}` : (rolesBots?.[j.id] || '');
    return `<div class="siege village-place ${j.vivant || enSursis ? '' : 'mort'}" ${meurt ? `data-anim="mort-village-${id}" style="--t:${attente.toFixed(2)}s"` : ''}>${visuel}<span class="nom-place">${esc(j.nom)}</span>${j.estMaire ? '<span class="etiquette">maire</span>' : ''}${id === moi ? '<span class="etiquette">toi</span>' : ''}${role ? `<span class="role-place ${j.roleRevele ? '' : 'bot'}">${esc(role)}</span>` : ''}</div>`;
  });
}

// Résultat du vote (Ben, 25/12) : le 1er en haut ; on révèle de bas en haut (3e, 2e, puis 1er).
// Pour le 1er, les cartes des votants (et celle du Corbeau) foncent sur la sienne, la frappent, puis
// s'alignent dessous. S'il est condamné, les autres glissent vers le bas et disparaissent, ses votants
// descendent, sa carte grandit puis se retourne et son état apparaît. Aucun vote n'est anonyme.
// Ben (25/12) : une seule scène. Le 3e arrive au centre, prend son temps, puis se réduit et se range
// dans un coin pour laisser la place au 2e ; rebelote, puis le 1er arrive.
const accordEtat = (etat, elle) => (etat === 'infecte' ? `infecté${elle ? 'e' : ''}` : etat === 'folie' ? 'en folie' : `sain${elle ? 'e' : ''}`);
// Le résultat du vote dans son état final, sans animation.
function podiumFige(vue, etape) {
  return ecranDepouillement(vue, { ...etape, debut: etape.debut || 1 })
    .replace('panneau centre depouillement', 'panneau centre depouillement sans-anim')
    .replace(/data-anim="[^"]*"/, '');
}

function ecranDepouillement(vue, etape) {
  const d = etape.depouillement;
  if (!etape.debut) {
    return '<section class="panneau centre depouillement"><h2>Le résultat du vote</h2><p class="note">Dépouillement…</p></section>';
  }
  const moi = vue.moi?.id;
  const mort = d.mort && d.classement[0] && d.mort.joueur === d.classement[0].joueur ? d.mort : null;
  const titres = ['Le plus de votes', 'Deuxième', 'Troisième'];
  const parLigne = 5;
  const n = d.classement.length;
  const t1 = debutPremier(n);
  const T_FIN = t1 + 4.4; // les autres s'effacent
  const T_RETOURNE = t1 + T_RETOURNE_APRES; // la carte du condamné se retourne
  const lignesPremier = Math.max(1, Math.ceil(((d.classement[0]?.votants.length || 0) + (d.classement[0]?.corbeau ? 1 : 0)) / parLigne));
  const hautPremier = 190 + lignesPremier * 64;
  // Les rangs réduits se rangent juste sous le 1er ; s'il est condamné, ils s'effacent et il prend leur place.
  const hauteur = hautPremier + (n > 1 || mort ? 150 : 0);
  const blocs = d.classement.map((c, r) => {
    const j = c.blanc ? { nom: 'Vote blanc' } : vue.joueurs[c.joueur];
    const debutRang = debutRangDepouillement(n, r);
    const premier = r === 0;
    // Le Corbeau vote comme une carte anonyme à son image.
    const entrees = [...c.votants.map((id) => ({ id })), ...(c.corbeau ? [{ corbeau: true }] : [])];
    const votants = entrees.map((v, i) => {
      const ligne = Math.floor(i / parLigne);
      const dansLigne = Math.min(parLigne, entrees.length - ligne * parLigne);
      const col = i % parLigne;
      const x = (col - (dansLigne - 1) / 2) * 60;
      const y = ligne * 64;
      // Point d'impact : le centre de la carte votée, au-dessus de la rangée.
      const style = `left:calc(50% + ${x}px - 22px);top:${y}px;--hx:${-x}px;--hy:${-(y + 122)}px;--sx:${(col - (dansLigne - 1) / 2) * 70 + (i % 2 ? 60 : -60)}px;--sy:${150 + ligne * 30}px;--d:${(premier ? debutRang + 0.8 + i * 0.12 : debutRang + 0.5 + i * 0.08).toFixed(2)}s`;
      const visuel = v.corbeau
        ? `<img class="carte-corbeau" src="${imageRole('corbeau')}" alt=""><span>Corbeau</span>`
        : `${avatar(vue.joueurs[v.id].nom, vue.joueurs[v.id].profil)}<span>${v.id === moi ? 'toi' : esc(vue.joueurs[v.id].nom)}</span>`;
      return `<div class="votant ${premier ? 'charge' : ''}" style="${style}">${visuel}</div>`;
    }).join('');
    const lignes = Math.max(1, Math.ceil(entrees.length / parLigne));
    const coup = premier && entrees.length ? `--coup:${(debutRang + 0.8 + 0.55).toFixed(2)}s;` : '';
    const carte = premier && mort
      ? `<div class="carte-vote"><div class="retournement">
          <div class="face verso-avatar">${avatar(j.nom, j.profil)}</div>
          <img class="face recto" src="${imageRole(mort.carte)}" alt="" draggable="false">
        </div>${mort.jetonEtat ? `<div class="jeton-vote">${facesDuMort(mort.jetonVivant, mort.jetonEtat)}</div>` : ''}</div>`
      : c.blanc ? '<div class="carte-blanche">Vote<br>blanc</div>' : avatar(j.nom, j.profil);
    return `
      <div class="rang ${premier ? 'premier' : 'part'} ${premier && mort ? 'condamne' : ''}" style="--d:${debutRang}s;--fin:${T_FIN.toFixed(2)}s;--p:${(debutRang + PAS_RANG - 0.4).toFixed(2)}s;--dx:${r === 1 ? 26 : -26}%;--dy:${hautPremier + 6}px">
        <p class="titre-rang">${titres[r]} · ${c.total} vote${c.total > 1 ? 's' : ''}</p>
        <div class="vote-cible ${coup ? 'frappee' : ''}" style="${coup}">${carte}${c.blanc ? '' : `<span class="nom-vote">${c.joueur === moi ? 'Toi' : esc(j.nom)}</span>`}</div>
        <p class="vote-par">${entrees.length ? 'voté par' : 'voté par personne'}</p>
        <div class="votants" style="height:${entrees.length ? lignes * 64 : 0}px">${votants}</div>
      </div>`;
  }).join('');
  // Ben (25/12) : à la fin, le détail complet de tous les votes (qui a voté contre qui), du plus visé au moins visé.
  const groupes = new Map();
  for (const v of d.votes || []) {
    const cle = v.cible === null ? 'blanc' : v.cible;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(v.votant);
  }
  const corbeauSur = d.classement.find((c) => c.corbeau && !c.blanc)?.joueur;
  if (corbeauSur !== undefined && !groupes.has(corbeauSur)) groupes.set(corbeauSur, []);
  const total = (cle, ids) => ids.length + (cle === corbeauSur ? 1 : 0);
  const nomDe = (id) => (id === moi ? 'toi' : esc(vue.joueurs[id].nom));
  const lignesAutres = [...groupes].sort((a, b) => total(b[0], b[1]) - total(a[0], a[1])).map(([cle, ids]) => {
    const qui = [...ids.map(nomDe), ...(cle === corbeauSur ? ['le Corbeau'] : [])];
    const n = total(cle, ids);
    return `<li class="${cle === moi ? 'contre-moi' : ''}"><strong>${cle === 'blanc' ? 'Vote blanc' : cle === moi ? 'Contre toi' : esc(vue.joueurs[cle].nom)}</strong> (${n}) : ${qui.join(', ')}</li>`;
  }).join('');
  const tAutres = mort ? t1 + 8 : t1 + 3.4;
  const jm = mort ? vue.joueurs[mort.joueur] : null;
  return `
    <section class="panneau centre depouillement ${mort ? 'avec-mort' : ''}" data-anim="depouillement-${etape.id}" style="--t1:${t1.toFixed(2)}s">
      <h2>Le résultat du vote</h2>
      <div class="scene-vote" style="height:${hauteur}px">${blocs}</div>
      ${mort ? `<p class="annonce-vote" style="--d:${(T_RETOURNE + 4.6).toFixed(2)}s">C'était <strong>${esc(mort.nomRole)}</strong>${mort.etat ? `, <strong>${accordEtat(mort.etat, jm?.pronom === 'elle')}</strong>` : ''}.</p>` : ''}
      ${mort?.eclipse ? `<p class="annonce-vote eclipse" style="--d:${(T_RETOURNE + 5.8).toFixed(2)}s">Une mystérieuse éclipse plonge le village dans une nuit ténébreuse. Un rire démoniaque résonne : le Nécromancien a transmis tous ses pouvoirs à sa Succube. La partie continue.</p>` : ''}
      ${d.blancGagne ? `<p class="grand annonce-vote" style="--d:${(t1 + 2).toFixed(2)}s">Le vote blanc l’emporte : personne n’est condamné.</p>` : ''}
      ${d.egaliteTotale ? `<p class="grand annonce-vote" style="--d:${(t1 + 2).toFixed(2)}s">Égalité entre plus de trois : comme un vote blanc, personne n’est condamné.</p>` : ''}
      ${d.secondVote ? `<p class="grand annonce-vote" style="--d:${(t1 + 2).toFixed(2)}s">Égalité : le village vote une seconde fois, seulement entre les ex aequo.</p>` : ''}
      ${d.encoreEgalite ? `<p class="grand annonce-vote" style="--d:${(t1 + 2).toFixed(2)}s">Encore une égalité : personne n’est condamné aujourd’hui.</p>` : ''}
      ${lignesAutres ? `<div class="autres-votes" style="--d:${tAutres}s"><p class="titre-rang">Détail des votes</p><ul>${lignesAutres}</ul></div>` : ''}
    </section>`;
}

// Égalité (Ben, 25/12) : les cartes à égalité quittent le podium et se placent côte à côte ;
// le Maire touche celle qu'il condamne (ou le vote blanc, si le blanc est à égalité).
const ECART_EGALITE = 104;
function ecranDepartage(vue, etape, selection) {
  const k = etape.egalite.length;
  const cartes = etape.egalite.map((id, i) => {
    const j = vue.joueurs[id];
    const x = (i - (k - 1) / 2) * ECART_EGALITE;
    const contenu = `${avatar(j.nom, j.profil)}<span class="nom-vote">${id === vue.moi?.id ? 'Toi' : esc(j.nom)}</span>`;
    const style = `left:calc(50% + ${x}px - 40px);--i:${i}`;
    return etape.monTour
      ? `<button class="carte-egalite ${selection.ids.includes(id) ? 'choisie' : ''}" style="${style}" data-action="choisir" data-id="${id}" data-max="1">${contenu}</button>`
      : `<div class="carte-egalite" style="${style}">${contenu}</div>`;
  }).join('');
  return `
    <section class="panneau centre departage" data-anim="egalite-${etape.id}">
      <h2>Égalité</h2>
      <div class="rangee-egalite">${cartes}</div>
      ${etape.monTour ? `
        <p class="consigne">${esc(etape.consigne)}</p>
        ${etape.blancPossible ? `<button class="btn secondaire ${selection.blanc ? 'choisi' : ''}" data-action="vote-blanc">${selection.blanc ? '✓ ' : ''}Vote blanc : personne n'est condamné</button>` : ''}
        <button class="btn" data-action="valider" ${selection.ids.length === 1 || selection.blanc ? '' : 'disabled'}>Trancher</button>`
      : '<p class="note">Le Maire tranche…</p>'}
    </section>`;
}

// Après le choix du Maire : la carte choisie grandit au centre, les autres s'éloignent et disparaissent,
// puis elle se retourne et le personnage meurt.
function ecranTranche(vue, etape) {
  const r = etape.revelation;
  const k = r.egalite.length;
  const pret = !!etape.debut;
  const cartes = r.egalite.map((id, i) => {
    const j = vue.joueurs[id];
    const x = (i - (k - 1) / 2) * ECART_EGALITE;
    if (id !== r.joueur) {
      return `<div class="carte-egalite ecartee" style="left:calc(50% + ${x}px - 40px);--x:${x}px">${avatar(j.nom, j.profil)}<span class="nom-vote">${esc(j.nom)}</span></div>`;
    }
    return `<div class="carte-egalite elue" style="left:calc(50% - 40px);--x:${x}px">
      <div class="carte-vote"><div class="retournement">
        <div class="face verso-avatar">${avatar(j.nom, j.profil)}</div>
        <img class="face recto" src="${imageRole(r.carte)}" alt="" draggable="false">
      </div>${r.jetonEtat ? `<div class="jeton-vote">${facesDuMort(r.jetonVivant, r.jetonEtat)}</div>` : ''}</div>
      <span class="nom-vote">${r.joueur === vue.moi?.id ? 'Toi' : esc(j.nom)}</span></div>`;
  }).join('');
  const jm = vue.joueurs[r.joueur];
  return `
    <section class="panneau centre tranche ${r.dejaCentre ? 'deja-centre' : ''} ${pret ? '' : 'en-attente'}" ${pret ? `data-anim="tranche-${etape.id}"` : ''}>
      <h2>${esc(r.titre || 'Le Maire a tranché')}</h2>
      <div class="rangee-egalite grande">${cartes}</div>
      <p class="annonce-vote" style="--d:6.8s">C'était <strong>${esc(r.nomRole)}</strong>${r.etat ? `, <strong>${accordEtat(r.etat, jm?.pronom === 'elle')}</strong>` : ''}.</p>
      ${r.eclipse ? '<p class="annonce-vote eclipse" style="--d:8s">Une mystérieuse éclipse plonge le village dans une nuit ténébreuse. Un rire démoniaque résonne : le Nécromancien a transmis tous ses pouvoirs à sa Succube. La partie continue.</p>' : ''}
    </section>`;
}

// Ben (27/12) : le choix du Maire reste affiché pendant que la Servante décide : la carte choisie
// vient au centre, face cachée ; elle ne se retourne qu'ensuite (ecranTranche, déjà au centre).
function ecranChoixMaire(vue, etape) {
  const c = etape.choixMaire;
  const k = c.egalite.length;
  const pret = !!etape.debut;
  const cartes = c.egalite.map((id, i) => {
    const j = vue.joueurs[id];
    const x = (i - (k - 1) / 2) * ECART_EGALITE;
    if (id !== c.joueur) return `<div class="carte-egalite ecartee" style="left:calc(50% + ${x}px - 40px);--x:${x}px">${avatar(j.nom, j.profil)}<span class="nom-vote">${esc(j.nom)}</span></div>`;
    return `<div class="carte-egalite elue" style="left:calc(50% - 40px);--x:${x}px">
      <div class="carte-vote"><div class="retournement"><div class="face verso-avatar">${avatar(j.nom, j.profil)}</div></div></div>
      <span class="nom-vote">${c.joueur === vue.moi?.id ? 'Toi' : esc(j.nom)}</span></div>`;
  }).join('');
  return `
    <section class="panneau centre tranche choix-maire ${pret ? '' : 'en-attente'}" ${pret ? `data-anim="choix-maire-${etape.id}"` : ''}>
      <h2>Le Maire a tranché</h2>
      <div class="rangee-egalite grande">${cartes}</div>
    </section>`;
}

// Ben (01/01) : le journal classé par nuit et par jour, plutôt qu'une simple liste.
function journalParPeriode(journal) {
  const groupes = [];
  for (const l of journal) {
    const periode = l.periode || (l.jour < l.nuit ? 'nuit' : 'jour');
    const n = l.n ?? (periode === 'nuit' ? l.nuit : l.jour);
    const titre = `${periode === 'nuit' ? 'Nuit' : 'Jour'} ${n}`;
    const dernier = groupes[groupes.length - 1];
    if (dernier && dernier.titre === titre) dernier.lignes.push(l.texte);
    else groupes.push({ titre, periode, lignes: [l.texte] });
  }
  return groupes.map((g) => `<div class="journal-periode ${g.periode}"><p class="titre-periode">${g.titre}</p><ul>${g.lignes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`).join('');
}

// Ben (01/01) : qui a voté pour qui à l'élection du Maire.
function detailVotesElection(vue, votes, d = null) {
  if (!votes?.length) return '';
  const groupes = new Map();
  for (const v of votes) { if (v.cible < 0) continue; if (!groupes.has(v.cible)) groupes.set(v.cible, []); groupes.get(v.cible).push(v.votant); }
  const moi = vue.moi?.id;
  const nomDe = (id) => (id === moi ? 'toi' : esc(vue.joueurs[id]?.nom || '?'));
  const lignes = [...groupes].sort((a, b) => b[1].length - a[1].length).map(([cible, ids]) =>
    `<li><strong>${cible === moi ? 'Toi' : esc(vue.joueurs[cible].nom)}</strong> (${ids.length}) : ${ids.map(nomDe).join(', ')}</li>`).join('');
  return `<div class="autres-votes" ${d !== null ? `style="--d:${d}s"` : 'style="--d:0s"'}><p class="titre-rang">Détail des votes</p><ul>${lignes}</ul></div>`;
}

// Élection du Maire (Ben, 25/12) : la carte de l'élu quitte sa place, vient au centre de la table
// et grandit, puis le texte apparaît.
function ecranMaire(vue, etape) {
  const n = vue.joueurs.length;
  const moi = vue.moi?.id ?? 0;
  const elu = etape.maireElu;
  const j = vue.joueurs[elu];
  const pret = !!etape.debut;
  const p = positionPlace(n, moi, elu);
  const voyage = pret ? `<div class="voyage jeton maire-voyage" style="--x0n:${p.x.toFixed(2)};--y0n:${p.y.toFixed(2)};--t0n:${p.taille.toFixed(2)}">${avatar(j.nom, j.profil)}</div>` : '';
  const table = tableRonde(n, moi, (i) => `
    <div class="siege inactif ${pret && i === elu ? 'vide' : ''}">
      ${avatar(vue.joueurs[i].nom, vue.joueurs[i].profil)}
      <span class="nom-place">${i === moi ? 'Toi' : esc(vue.joueurs[i].nom)}</span>
    </div>`, voyage);
  return `
    <section class="panneau centre election-maire" ${pret ? `data-anim="maire-${etape.id}"` : ''}>
      <h2>Le Maire</h2>
      <div class="decouverte">${table}</div>
      ${pret ? `<p class="grand annonce-vote" style="--d:1.6s">${elu === moi ? 'Tu es' : `<strong>${esc(j.nom)}</strong> est`} ${elu === moi ? 'le Maire du village' : `${j.pronom === 'elle' ? 'la' : 'le'} Maire du village`}.</p>
      ${etape.egaliteHasard ? '<p class="note annonce-vote" style="--d:2.2s">Égalité départagée au hasard.</p>' : ''}
      ${detailVotesElection(vue, etape.votesElection, 2.6)}` : ''}
    </section>`;
}

function ecranJour(vue, etape, selection, debut) {
  const moi = vue.moi;
  if (etape.type === 'depouillement' && etape.depouillement) return ecranDepouillement(vue, etape);
  if (etape.type === 'maire' && etape.maireElu !== null) return ecranMaire(vue, etape);
  if (etape.type === 'revelation' && etape.revelation?.egalite) return ecranTranche(vue, etape);
  if (etape.type === 'revelation' && etape.revelation) {
    const r = etape.revelation;
    const etatTexte = r.etat === 'infecte' ? 'infecté' : r.etat === 'folie' ? 'en folie' : r.etat ? 'sain' : null;
    return `
      <section class="panneau centre revelation" data-anim="mort-${etape.id}">
        <h2>${esc(r.titre || 'Le village a tranché')}</h2>
        <p class="grand">${r.phrase ? esc(r.phrase) : `<strong>${esc(r.nom)}</strong> est mort.`}</p>
        <div class="scene-mort">
          <div class="carte-mort"><div class="retournement">
            <img class="face verso" src="cartes/verso.webp" alt="" draggable="false">
            <img class="face recto" src="${imageRole(r.carte)}" alt="" draggable="false">
          </div></div>
          <div class="jeton-mort ${r.jetonEtat ? 'revele' : ''}" style="--t:1.3s">${r.jetonEtat
            ? facesDuMort(r.jetonVivant, r.jetonEtat)
            : `<span class="retournement"><img class="face dos-jeton" src="jetons/jeton-verso.webp" alt="" draggable="false">${EPAISSEUR}</span>`}</div>
        </div>
        ${r.sansAnnonce ? '' : `<p class="annonce-mort">C'était <strong>${esc(r.nomRole)}</strong>${etatTexte ? `, <strong>${etatTexte}</strong>` : ''}.</p>`}
        ${r.eclipse ? '<p class="annonce-mort eclipse">Une mystérieuse éclipse plonge le village dans une nuit ténébreuse. Un rire démoniaque résonne : le Nécromancien a transmis tous ses pouvoirs à sa Succube. La partie continue.</p>' : ''}
      </section>`;
  }
  if (etape.type === 'matin') {
    return `
      <section class="panneau">
        <h2>Le jour se lève</h2>
        <ul class="annonces">${(etape.annonces || []).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
      </section>`;
  }
  if (etape.type === 'debat') {
    return `
      <section class="panneau centre">
        <h2>Débat</h2>
        ${minuteur(etape)}
        <p>Discutez autour de la table : qui est le Nécromancien ?</p>
      </section>`;
  }
  if (etape.type === 'vote' || etape.type === 'election') {
    const titre = etape.type === 'election' ? (etape.second ? 'Élection du Maire : second tour' : 'Élection du Maire') : etape.second ? 'Second vote' : 'Vote du village';
    const premierTour = etape.type === 'election' && etape.second ? detailVotesElection(vue, etape.votesElection) : '';
    if (etape.monTour) {
      const dejaVote = (etape.monVote !== null && etape.monVote !== undefined) || etape.monVoteBlanc;
      const blanc = etape.type === 'vote'
        ? `<button class="vote-blanc ${selection.blanc ? 'choisi' : ''} ${etape.monVoteBlanc ? 'actuel' : ''}" data-action="vote-blanc">Vote<br>blanc</button>`
        : '';
      const pret = selection.blanc ? !etape.monVoteBlanc : selection.ids.length === 1 && selection.ids[0] !== etape.monVote;
      return `
        <section class="panneau">
          <h2>${titre}</h2>
          ${etape.type === 'vote' ? minuteur(etape) : ''}
          <p class="consigne">${esc(etape.consigne)}</p>
          ${dejaVote ? `<p class="centre">Ton vote actuel : <strong>${etape.monVoteBlanc ? 'vote blanc' : esc(nom(vue, etape.monVote))}</strong></p>` : ''}
          ${listeCibles(vue, etape.cibles, selection, 1, etape.monVote, null, null, blanc)}
          <button class="btn" data-action="valider" ${pret ? '' : 'disabled'}>${dejaVote ? 'Changer mon vote' : 'Voter'}</button>
          ${etape.type === 'vote' ? `<p class="note centre">${etape.votants} / ${etape.total} ont voté</p>` : ''}
          ${premierTour}
        </section>`;
    }
    return `
      <section class="panneau centre">
        <h2>${titre}</h2>
        ${etape.type === 'vote' ? minuteur(etape) : ''}
        <p>${moi?.vivant ? 'Ton vote est enregistré.' : 'Les vivants votent.'}</p>
        <p class="grand">${etape.votants} / ${etape.total} votes</p>
        ${listeCibles(vue, [], selection, 0)}
        ${premierTour}
      </section>`;
  }
  if (etape.type === 'servante' && etape.choixMaire) {
    const choix = etape.monTour
      ? `<section class="panneau centre"><h2>Servante</h2>${minuteur(etape)}<p>${esc(etape.consigne)}</p><button class="btn" data-action="servante">Me dévoiler et prendre son rôle</button></section>`
      : `<section class="panneau centre"><p class="note">Un instant…</p>${minuteur(etape)}</section>`;
    return ecranChoixMaire(vue, etape) + choix;
  }
  if (etape.type === 'servante' && etape.depouillement) {
    // Le résumé du vote reste affiché (figé), la Servante a son choix en dessous.
    const podium = podiumFige(vue, etape);
    const choix = etape.monTour
      ? `<section class="panneau centre"><h2>Servante</h2>${minuteur(etape)}<p>${esc(etape.consigne)}</p><button class="btn" data-action="servante">Me dévoiler et prendre son rôle</button></section>`
      : `<section class="panneau centre"><p class="note">Un instant…</p>${minuteur(etape)}</section>`;
    return podium + choix;
  }
  if (etape.type === 'servante') {
    if (etape.monTour) {
      return `
        <section class="panneau centre">
          <h2>Servante</h2>
          ${minuteur(etape)}
          <p>${esc(etape.consigne)}</p>
          <button class="btn" data-action="servante">Me dévoiler et prendre son rôle</button>
        </section>`;
    }
    return `<section class="panneau centre"><h2>Un instant…</h2>${minuteur(etape)}</section>`;
  }
  if (etape.type === 'departage' && etape.egalite) return ecranDepartage(vue, etape, selection) + (etape.depouillement ? podiumFige(vue, etape) : '');
  if (['departage', 'emporte', 'succession'].includes(etape.type)) {
    const titres = { departage: 'Égalité', emporte: 'Le Fanatique', succession: 'Succession du Maire' };
    if (etape.monTour) {
      return `
        <section class="panneau">
          <h2>${titres[etape.type]}</h2>
          <p class="consigne">${esc(etape.consigne)}</p>
          ${listeCibles(vue, etape.cibles, selection, 1, null, null, null, etape.blancPossible ? `<button class="vote-blanc ${selection.blanc ? 'choisi' : ''}" data-action="vote-blanc">Vote<br>blanc</button>` : '')}
          <button class="btn" data-action="valider" ${selection.ids.length === 1 || selection.blanc ? '' : 'disabled'}>Valider</button>
        </section>`;
    }
    return `<section class="panneau centre"><h2>${titres[etape.type]}</h2><p>En attente d'un choix…</p></section>`;
  }
  return '';
}

function ecranFin(vue) {
  const village = vue.vainqueur === 'village';
  return `
    <section class="panneau centre fin ${village ? 'village' : 'necro'}">
      <img class="resultat-img" src="${imageRole(village ? 'villageois' : 'necromancien')}" alt="">
      <h2>${village ? 'Le village a gagné !' : 'Le Nécromancien a gagné !'}</h2>
      <p>${village ? esc(vue.etape.commentNecro || 'Le Nécromancien est mort et sa lignée est éteinte.') : 'Tous les survivants sont infectés.'}</p>
    </section>
    <section class="panneau recap">
      <h2>Qui était qui</h2>
      <div class="recap-grille">
        ${vue.joueurs.map((j) => {
          const etat = j.etatRevele;
          const jet = !etat ? null : !j.vivant ? (etat === 'infecte' ? 'mort-infecte' : etat === 'folie' ? 'mort-folie' : 'mort-sain') : j.carteRevelee === 'ermite' ? (etat === 'folie' ? 'ermite-folie' : 'ermite-sain') : (etat === 'infecte' ? 'etat-infecte' : 'etat-sain');
          return `
          <div class="recap-joueur ${j.vivant ? '' : 'mort'}" style="--i:${j.id}">
            <div class="recap-carte">
              <img src="${imageRole(j.carteRevelee || 'villageois')}" alt="">
              ${jet ? jeton3D(jet, 'recap-jeton', { delai: (j.id * 0.12 + 0.9).toFixed(2) }) : ''}
            </div>
            <span class="recap-nom">${esc(j.nom)}</span>
            <span class="recap-role">${esc(j.roleRevele || '')}${j.vivant ? '' : ' · mort'}</span>
            ${j.mort ? `<span class="recap-mort">${esc(j.mort)}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
    </section>`;
}

// Écran complet d'un joueur pendant la partie.
export function ecranJeu(vue, selection, { debut, hote = '', rolesBots = null } = {}) {
  const e = vue.etape;
  if (!e) return '<section class="panneau centre"><p>Préparation…</p></section>';
  if (e.type === 'fin') return `${hote}${ecranFin(vue)}`;
  const deNuit = ['nuit', 'resultat', 'intro-oeil'].includes(e.type) || (e.type === 'voix' && e.id && vue.jour < vue.nuit);
  const titre = deNuit ? `Nuit ${vue.nuit}` : `Jour ${vue.jour}`;
  const corps = e.type === 'intro-oeil' ? ecranIntroOeil(vue, e) : deNuit ? ecranNuit(vue, e, selection) : (e.type === 'voix' ? (e.phrase ? `<section class="panneau centre"><p class="grand">${esc(e.phrase)}</p></section>` : '') : ecranJour(vue, e, selection, debut));
  // Pendant le dépouillement, rien ne doit annoncer ma mort avant que ma carte se retourne.
  const suspense = e.type === 'depouillement' && !!vue.moi && e.depouillement?.mort?.joueur === vue.moi.id;
  const mort = vue.moi && !vue.moi.vivant && !deNuit && !suspense ? '<p class="bandeau">Tu es mort : tu peux suivre la partie, mais plus parler ni voter.</p>' : '';
  return `
    <header class="entete-jeu ${deNuit ? 'nuit' : 'jour'}">
      <span>${titre}</span>
    </header>
    ${hote}
    ${mort}
    ${corps}
    ${!deNuit || (vue.moi && !vue.moi.vivant) ? `<section class="panneau"><h2>Le village</h2>${listeVillage(vue, { rolesBots })}</section>` : ''}
    ${vue.journal?.length && !deNuit ? `<details class="panneau journal"><summary>Journal de la partie</summary>${journalParPeriode(vue.journal)}</details>` : ''}
    ${maCarte(suspense ? { ...vue, moi: { ...vue.moi, vivant: true } } : vue)}
  `;
}
