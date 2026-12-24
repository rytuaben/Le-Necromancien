// Écrans de la partie (nuit, matin, débat, votes, fin), pour chaque joueur.
// Ne fait qu'afficher la vue envoyée par l'hôte ; les clics passent par app.js (data-action).

import { imageRole } from './roles.js?v=0.4.0';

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

function listeCibles(vue, ids, selection, max) {
  return `
    <ul class="cibles">
      ${ids.map((id) => {
        const choisi = selection.ids.includes(id);
        const j = vue.joueurs[id];
        return `<li><button class="cible ${choisi ? 'choisie' : ''}" data-action="choisir" data-id="${id}" data-max="${max}">
          ${esc(j.nom)}${j.estMaire ? ' <span class="etiquette">maire</span>' : ''}${id === vue.moi?.id ? ' <span class="etiquette">toi</span>' : ''}
        </button></li>`;
      }).join('')}
    </ul>`;
}

// Mon identité, visible seulement en gardant le doigt appuyé (comme la carte au salon).
function maCarte(vue) {
  const m = vue.moi;
  if (!m) return '';
  let jetonEtat = m.etat === 'infecte' ? 'etat-infecte' : 'etat-sain';
  if (m.role === 'ermite') jetonEtat = m.etat === 'folie' ? 'ermite-folie' : 'ermite-sain';
  const jetons = [jetonEtat];
  if (m.role === 'garde') jetons.push(m.etat === 'sain' ? 'defense-sain' : 'defense-infecte');
  if (m.role === 'necromancien') jetons.push('necromancien');
  if (vue.potions) {
    for (const p of ['soin', 'mort', 'infection']) jetons.push(vue.potions[p] ? `potion-${p}` : `potion-${p}-usee`);
  }
  return `
    <div class="ma-carte" data-carte>
      <div class="mini-carte">
        <div class="retournement">
          <img class="face verso" src="cartes/verso.webp" alt="" draggable="false">
          <div class="face recto">
            <img src="${imageRole(m.role)}" alt="" draggable="false">
            <img class="jeton-coin" src="${jeton(jetonEtat)}" alt="" draggable="false">
          </div>
        </div>
      </div>
      <div class="description" data-description>
        <strong>${esc(m.nomRole)}</strong> · ${m.etat === 'infecte' ? 'infecté' : m.etat === 'folie' ? 'en folie' : 'sain'}${m.vivant ? '' : ' · mort'}
        <div class="jetons">${jetons.map((n) => `<img src="${jeton(n)}" alt="${n}">`).join('')}</div>
      </div>
      <span class="astuce">Appuie longuement pour voir ta carte</span>
    </div>`;
}

// Emplacement de l'œil animé (l'œil lui-même vit hors du rendu pour que ses animations ne redémarrent pas).
const placeOeil = (ouvert) => `<div class="place-oeil" data-oeil="${ouvert ? 'ouvert' : 'ferme'}"></div>`;

function ecranNuit(vue, etape, selection) {
  return placeOeil(etape.monTour || etape.ouvreLesYeux || (etape.observateur && etape.texte)) + ecranNuitCorps(vue, etape, selection);
}

function ecranNuitCorps(vue, etape, selection) {
  if (etape.type === 'resultat' && etape.monTour) {
    return `
      <section class="panneau centre">
        <p class="consigne">Résultat</p>
        ${etape.carte ? `<img class="resultat-img" src="${imageRole(etape.carte)}" alt="">` : ''}
        ${etape.jeton ? `<img class="resultat-img jeton" src="${jeton(etape.jeton)}" alt="">` : ''}
        <p class="grand">${esc(etape.texte)}</p>
        <button class="btn" data-action="vu">J'ai vu, je me rendors</button>
      </section>`;
  }
  if (etape.monTour && etape.role === 'sorciere') return ecranSorciere(vue, etape, selection);
  if (etape.monTour) {
    return `
      <section class="panneau">
        <p class="consigne">${esc(etape.consigne)}</p>
        ${etape.infectesVisibles ? '<p class="note">Infectés encore en vie :</p>' : ''}
        ${listeCibles(vue, etape.cibles, selection, etape.nb)}
        <button class="btn" data-action="valider" ${selection.ids.length === etape.nb ? '' : 'disabled'}>Valider</button>
        ${etape.optionnel ? '<button class="btn secondaire" data-action="rien">Ne rien faire</button>' : ''}
      </section>`;
  }
  if (etape.ouvreLesYeux) {
    return `
      <section class="panneau centre nuit-infectes">
        <img class="resultat-img jeton" src="${jeton('etat-infecte')}" alt="">
        <p class="grand">Ouvre les yeux : tu es infecté.</p>
        <p>Repère les autres infectés autour de la table, en silence.</p>
      </section>`;
  }
  if (etape.observateur && etape.texte) {
    return `<section class="panneau centre"><p class="grand">${esc(etape.texte)}</p></section>`;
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
    return `<button class="potion ${potion === p ? 'choisie' : ''}" data-action="potion" data-potion="${p}" ${dispo ? '' : 'disabled'}>
      <img src="${jeton(dispo ? `potion-${p}` : `potion-${p}-usee`)}" alt=""><span>${texte}</span></button>`;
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

function listeVillage(vue, { rolesBots = null } = {}) {
  return `
    <ul class="joueurs village">
      ${vue.joueurs.map((j) => `
        <li class="${j.vivant ? '' : 'mort'}">
          <span class="pastille ${j.vivant ? 'ok' : ''}"></span>
          <span class="nom">${esc(j.nom)}</span>
          ${j.estMaire ? '<span class="etiquette">maire</span>' : ''}
          ${j.roleRevele ? `<span class="etiquette role">${esc(j.roleRevele)}${j.etatRevele ? ` · ${j.etatRevele === 'infecte' ? 'infecté' : j.etatRevele === 'folie' ? 'folie' : 'sain'}` : ''}</span>` : ''}
          ${!j.roleRevele && rolesBots?.[j.id] ? `<span class="etiquette bot">${esc(rolesBots[j.id])}</span>` : ''}
        </li>`).join('')}
    </ul>`;
}

function ecranJour(vue, etape, selection, debut) {
  const moi = vue.moi;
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
    const titre = etape.type === 'election' ? 'Élection du Maire' : 'Vote du village';
    if (etape.monTour) {
      return `
        <section class="panneau">
          <h2>${titre}</h2>
          <p class="consigne">${esc(etape.consigne)}</p>
          ${listeCibles(vue, etape.cibles, selection, 1)}
          <button class="btn" data-action="valider" ${selection.ids.length === 1 ? '' : 'disabled'}>Voter</button>
        </section>`;
    }
    return `
      <section class="panneau centre">
        <h2>${titre}</h2>
        <p>${moi?.vivant ? 'Ton vote est enregistré.' : 'Les vivants votent.'}</p>
        <p class="grand">${etape.votants} / ${etape.total} votes</p>
      </section>`;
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
  if (['departage', 'emporte', 'succession'].includes(etape.type)) {
    const titres = { departage: 'Égalité', emporte: 'Le Fanatique', succession: 'Succession du Maire' };
    if (etape.monTour) {
      return `
        <section class="panneau">
          <h2>${titres[etape.type]}</h2>
          <p class="consigne">${esc(etape.consigne)}</p>
          ${listeCibles(vue, etape.cibles, selection, 1)}
          <button class="btn" data-action="valider" ${selection.ids.length === 1 ? '' : 'disabled'}>Valider</button>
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
      <p>${village ? 'Le Nécromancien est mort et sa lignée est éteinte.' : 'Tous les survivants sont infectés.'}</p>
    </section>
    <section class="panneau"><h2>Les rôles</h2>${listeVillage(vue)}</section>`;
}

// Écran complet d'un joueur pendant la partie.
export function ecranJeu(vue, selection, { debut, hote = '', rolesBots = null } = {}) {
  const e = vue.etape;
  if (!e) return '<section class="panneau centre"><p>Préparation…</p></section>';
  if (e.type === 'fin') return `${hote}${ecranFin(vue)}`;
  const deNuit = ['nuit', 'resultat'].includes(e.type) || (e.type === 'voix' && e.id && vue.jour < vue.nuit);
  const titre = deNuit ? `Nuit ${vue.nuit}` : `Jour ${vue.jour}`;
  const corps = deNuit ? ecranNuit(vue, e, selection) : (e.type === 'voix' ? '' : ecranJour(vue, e, selection, debut));
  const mort = vue.moi && !vue.moi.vivant ? '<p class="bandeau">Tu es mort : tu peux suivre la partie, mais plus parler ni voter.</p>' : '';
  return `
    <header class="entete-jeu ${deNuit ? 'nuit' : 'jour'}">
      <span>${titre}</span>
    </header>
    ${hote}
    ${mort}
    ${corps}
    ${deNuit ? '' : `<section class="panneau"><h2>Le village</h2>${listeVillage(vue, { rolesBots })}</section>`}
    ${vue.journal?.length && !deNuit ? `<details class="panneau journal"><summary>Journal de la partie</summary><ul>${vue.journal.map((l) => `<li>${esc(l.texte)}</li>`).join('')}</ul></details>` : ''}
    ${maCarte(vue)}
  `;
}
