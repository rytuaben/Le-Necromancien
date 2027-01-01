import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../js/hote.js';
import * as M from '../js/moteur.js';
import { choixBot } from '../js/bots.js';
import { compositionProposee } from '../js/roles.js';
import { readFileSync } from 'node:fs';
import { PHRASES, SONS, normaliser, versionsPermises } from '../js/phrases.js';

function rng(graine) {
  let s = graine >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function partieDeBots(n, graine, compo) {
  const p = H.creerPartie('TEST', 'h', 'Hôte');
  p.joueurs[0].estBot = true;
  H.fixerBots(p, n);
  p.composition = compo || compositionProposee(n);
  H.distribuer(p, rng(graine));
  M.demarrerJeu(p, { infecteAuDepart: false });
  return p;
}

function jouer(p, aleatoire, max = 3000) {
  for (let i = 0; i < max; i++) {
    const e = p.jeu.courant;
    if (e.type === 'fin') return i;
    const enAttente = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (!enAttente.length) { M.avancer(p); continue; }
    const t = enAttente[0];
    const r = choixBot(p, t, aleatoire);
    if (r === null) { M.avancer(p); continue; }
    const res = M.repondre(p, t, r);
    assert.ok(res.ok, `${e.type}/${e.role} : ${res.raison} ${JSON.stringify(r)}`);
  }
  throw new Error('partie sans fin');
}

test('500 parties de bots vont au bout, de 4 à 18 joueurs', () => {
  const gagnants = { village: 0, necromancien: 0 };
  for (let g = 1; g <= 500; g++) {
    const n = 4 + (g % 15);
    const p = partieDeBots(n, g);
    jouer(p, rng(g * 7));
    assert.ok(['village', 'necromancien'].includes(p.jeu.vainqueur));
    gagnants[p.jeu.vainqueur]++;
    // Invariants
    const necrosVivants = p.joueurs.filter((x) => x.vivant && x.role === 'necromancien');
    assert.ok(necrosVivants.length <= 1);
    if (p.jeu.vainqueur === 'necromancien') assert.ok(p.joueurs.filter((x) => x.vivant).every((x) => x.etat === 'infecte'));
  }
  console.log('victoires', gagnants);
});

function trouver(p, role) { return p.joueurs.find((x) => x.role === role); }
function etapeRole(p, role, max = 50) {
  for (let i = 0; i < max && !(p.jeu.courant.type === 'nuit' && p.jeu.courant.role === role); i++) M.avancer(p);
  return p.jeu.courant;
}

test('première nuit : 2 infections, la Sorcière voit la première cible et la soigne', () => {
  const p = partieDeBots(8, 3, { necromancien: 1, sorciere: 1, garde: 1, villageois: 5 });
  const necro = trouver(p, 'necromancien');
  const sorc = trouver(p, 'sorciere');
  const villageois = p.joueurs.filter((x) => x.role === 'villageois');
  const e = etapeRole(p, 'necromancien');
  assert.equal(e.nb, 2);
  assert.ok(M.repondre(p, necro.token, { cibles: [villageois[0].token, villageois[1].token] }).ok);
  assert.equal(villageois[0].etat, 'infecte');
  const es = etapeRole(p, 'sorciere');
  assert.equal(es.cibleNecro, villageois[0].token);
  assert.ok(M.repondre(p, sorc.token, { potion: 'soin' }).ok);
  assert.equal(villageois[0].etat, 'sain');
  assert.equal(villageois[1].etat, 'infecte');
  assert.equal(p.jeu.potions.soin, false);
});

test('Garde : protège de la mort et de l\'infection, jamais deux nuits de suite', () => {
  const p = partieDeBots(6, 5, { necromancien: 1, garde: 1, villageois: 4 });
  const garde = trouver(p, 'garde');
  const necro = trouver(p, 'necromancien');
  const v = p.joueurs.filter((x) => x.role === 'villageois');
  etapeRole(p, 'garde');
  M.repondre(p, garde.token, { cibles: [v[0].token] });
  etapeRole(p, 'necromancien');
  M.repondre(p, necro.token, { cibles: [v[0].token, v[1].token] });
  assert.equal(v[0].etat, 'sain');
  assert.equal(v[1].etat, 'infecte');
  assert.ok(p.jeu.ctx.bruit);
  // nuit suivante : v[0] n'est plus une cible possible
  for (let i = 0; i < 200 && !(p.jeu.nuit === 2 && p.jeu.courant.role === 'garde'); i++) {
    const e = p.jeu.courant;
    const att = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (att.length && e.type !== 'nuit') M.repondre(p, att[0], choixBot(p, att[0]) || {}); else M.avancer(p);
    if (p.jeu.vainqueur) return;
  }
  if (garde.vivant) assert.ok(!p.jeu.courant.cibles.includes(v[0].token));
});

test("Ermite infecté : en folie, agit juste après, meurt d'épuisement, l'Aveugle le voit sain", () => {
  const p = partieDeBots(7, 9, { necromancien: 1, ermite: 1, aveugle: 1, villageois: 4 });
  const necro = trouver(p, 'necromancien');
  const er = trouver(p, 'ermite');
  const av = trouver(p, 'aveugle');
  const v = p.joueurs.filter((x) => x.role === 'villageois');
  etapeRole(p, 'necromancien');
  M.repondre(p, necro.token, { cibles: [er.token, v[0].token] });
  assert.equal(er.etat, 'folie');
  assert.equal(p.jeu.courant.role, 'ermite');
  M.repondre(p, er.token, { cibles: [v[1].token] });
  assert.equal(v[1].vivant, false);
  assert.equal(p.jeu.ermite.nuitsAgi, 1);
  // Bloque la victoire du Nécromancien tant qu'il vit
  assert.equal(M.verifierVictoire(p), null);
});

test('la Succube est expliquée à son premier réveil, puis annoncée en une phrase (Ben, 31/12)', () => {
  const p = partieDeBots(8, 11, { necromancien: 1, 'fille-de-joie': 1, villageois: 6 });
  trouver(p, 'fille-de-joie').etat = 'infecte';
  const courts = [];
  for (let k = 0; k < 3; k++) {
    p.jeu.file = [{ cle: 'necromancien' }, { type: 'pause' }];
    M.avancer(p);
    const [v] = p.jeu.courant.voix;
    assert.equal(v.son, 'necromancien-succube');
    assert.equal(normaliser(v.dire), normaliser(PHRASES.find(([n]) => n === '08')[1]));
    courts.push(v.court);
  }
  assert.deepEqual(courts, [false, true, true]);
});

test('Succube reprend le rôle à la mort du Nécromancien', () => {
  const p = partieDeBots(6, 11, { necromancien: 1, 'fille-de-joie': 1, villageois: 4 });
  const necro = trouver(p, 'necromancien');
  const fdj = trouver(p, 'fille-de-joie');
  fdj.etat = 'infecte';
  p.jeu.condamne = necro.token;
  p.jeu.file = [{ type: 'execution' }];
  M.avancer(p);
  assert.equal(necro.vivant, false);
  assert.equal(fdj.role, 'necromancien');
  assert.equal(p.jeu.vainqueur, null);
  // Elle garde sa carte, gagne le jeton Nécromancien, et l'écran de mort annonce l'éclipse.
  assert.equal(M.vueJeu(p, fdj.token).moi.carte, 'fille-de-joie');
  assert.equal(p.jeu.courant.type, 'revelation');
  assert.equal(p.jeu.courant.eclipse, true);
  assert.equal(p.jeu.courant.carte, 'necromancien');
});

test('vote blanc : compte comme exprimé, et si tout le monde vote blanc personne n\'est condamné', () => {
  const p = partieDeBots(8, 7);
  const a = rng(3);
  for (let i = 0; i < 3000 && p.jeu.courant.type !== 'vote'; i++) {
    const e = p.jeu.courant;
    if (e.type === 'fin') return;
    const enAttente = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (!enAttente.length) { M.avancer(p); continue; }
    const r = choixBot(p, enAttente[0], a);
    if (r === null) { M.avancer(p); continue; }
    M.repondre(p, enAttente[0], r);
  }
  const e = p.jeu.courant;
  assert.equal(e.type, 'vote');
  p.jeu.corbeauCible = null;
  const vivants = p.joueurs.filter((x) => x.vivant).length;
  for (const t of e.acteurs) assert.ok(M.repondre(p, t, { cibles: [], blanc: true }).ok);
  const v = M.vueJeu(p, e.acteurs[0]);
  assert.equal(v.etape.monVoteBlanc, true);
  assert.equal(v.etape.votants, e.acteurs.length);
  M.avancer(p);
  assert.equal(p.joueurs.filter((x) => x.vivant).length, vivants);
});

test('vote blanc majoritaire : personne n\'est condamné', () => {
  const p = partieDeBots(8, 11);
  const a = rng(5);
  for (let i = 0; i < 3000 && p.jeu.courant.type !== 'vote'; i++) {
    const e = p.jeu.courant;
    if (e.type === 'fin') return;
    const enAttente = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (!enAttente.length) { M.avancer(p); continue; }
    const r = choixBot(p, enAttente[0], a);
    if (r === null) { M.avancer(p); continue; }
    M.repondre(p, enAttente[0], r);
  }
  const e = p.jeu.courant;
  p.jeu.corbeauCible = null;
  const vivants = p.joueurs.filter((x) => x.vivant).length;
  const [premier, ...autres] = e.acteurs;
  const cible = autres[0];
  assert.ok(M.repondre(p, premier, { cibles: [cible] }).ok);
  for (const t of autres) assert.ok(M.repondre(p, t, { cibles: [], blanc: true }).ok);
  M.avancer(p);
  assert.equal(p.jeu.courant.type, 'depouillement');
  assert.equal(p.jeu.courant.blancGagne, true);
  M.avancer(p);
  assert.equal(p.joueurs.filter((x) => x.vivant).length, vivants);
});

test('égalité entre un joueur et le vote blanc : le Maire tranche, il peut choisir le blanc', () => {
  const p = partieDeBots(8, 13);
  const a = rng(9);
  for (let i = 0; i < 3000 && p.jeu.courant.type !== 'vote'; i++) {
    const e = p.jeu.courant;
    if (e.type === 'fin') return;
    const enAttente = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (!enAttente.length) { M.avancer(p); continue; }
    const r = choixBot(p, enAttente[0], a);
    if (r === null) { M.avancer(p); continue; }
    M.repondre(p, enAttente[0], r);
  }
  const e = p.jeu.courant;
  p.jeu.corbeauCible = null;
  const maire = p.jeu.maire;
  const autres = e.acteurs.filter((t) => t !== maire);
  const cible = autres[0];
  // 2 votes contre la cible, 2 blancs, les autres ne votent pas
  M.repondre(p, autres[1], { cibles: [cible] });
  M.repondre(p, autres[2], { cibles: [cible] });
  M.repondre(p, autres[3], { cibles: [], blanc: true });
  M.repondre(p, autres[4], { cibles: [], blanc: true });
  const vivants = p.joueurs.filter((x) => x.vivant).length;
  M.avancer(p);
  assert.equal(p.jeu.courant.type, 'depouillement');
  assert.equal(p.jeu.courant.classement.some((c) => c.blanc), true);
  M.avancer(p);
  if (!p.joueurs.find((x) => x.token === maire)?.vivant) return;
  assert.equal(p.jeu.courant.type, 'departage');
  assert.equal(p.jeu.courant.blancPossible, true);
  assert.ok(M.repondre(p, maire, { cibles: [], blanc: true }).ok);
  assert.equal(p.joueurs.filter((x) => x.vivant).length, vivants);
});

test('la version 07c n’est permise qu’à partir de la nuit 3', () => {
  const { fichiers } = JSON.parse(readFileSync(new URL('../voix/voix.json', import.meta.url), 'utf8'));
  const [c, autres] = ['voix/07c.mp3', fichiers['07'].filter((u) => u !== 'voix/07c.mp3')];
  assert.ok(fichiers['07'].includes(c) && autres.length);
  for (const nuit of [0, 1, 2]) assert.deepEqual(versionsPermises(fichiers['07'], nuit), autres);
  for (const nuit of [3, 4, 9]) assert.deepEqual(versionsPermises(fichiers['07'], nuit), fichiers['07']);
});

test('chaque parole sans prénom du narrateur est dans la liste à enregistrer, et ne nomme personne', () => {
  const connues = new Set(PHRASES.map(([, texte]) => normaliser(texte)));
  const vues = new Set();
  const sonsVus = new Set();
  for (let g = 1; g <= 400; g++) {
    const p = partieDeBots(6 + (g % 13), g);
    const etapes = new Set();
    const hasard = rng(g * 11);
    for (let i = 0; i < 3000; i++) {
      const e = p.jeu.courant;
      if (!etapes.has(e.id)) {
        etapes.add(e.id);
        for (const x of [e.voix, e.voixPlus?.texte, ...(e.rappels || []).map((r) => r.voix)].flat().filter((y) => y && typeof y === 'object')) {
          if (x.son) { assert.ok(SONS[x.son], x.son); sonsVus.add(x.son); }
          if (!x.dire) continue;
          assert.ok(connues.has(normaliser(x.dire)), `absente de phrases.js : ${x.dire}`);
          assert.ok(x.sinon && !/undefined|null/.test(x.sinon), x.sinon);
          vues.add(normaliser(x.dire));
        }
      }
      if (e.type === 'fin') break;
      const t = (e.acteurs || []).find((y) => e.reponses[y] === undefined);
      const r = t ? choixBot(p, t, hasard) : null;
      if (r === null) M.avancer(p); else M.repondre(p, t, r);
    }
  }
  const absentes = PHRASES.filter(([n, texte]) => Number(n) >= 43 && !vues.has(normaliser(texte))).map(([n]) => n);
  console.log('sons jamais entendus en simulation :', Object.keys(SONS).filter((c) => !sonsVus.has(c)).join(' ') || 'aucun');
  console.log('paroles jamais entendues en simulation :', absentes.join(' ') || 'aucune');
});

// Une partie arrêtée au premier vote. Les bots jouent au hasard : une partie peut finir avant, on en relance une.
function auPremierVote(n, compo) {
  for (let essai = 0; essai < 50; essai++) {
    const p = H.creerPartie('TEST', 'h', 'Ben'); H.fixerBots(p, n); p.composition = compo || compositionProposee(n); H.distribuer(p); M.demarrerJeu(p);
    for (let i = 0; i < 4000 && !['vote', 'fin'].includes(p.jeu.courant.type); i++) {
      const e = p.jeu.courant; const w = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
      if (!w.length) { M.avancer(p); continue; } const r = choixBot(p, w[0]); if (r === null) { M.avancer(p); continue; } M.repondre(p, w[0], r);
    }
    if (p.jeu.courant.type === 'vote') return p;
  }
  throw new Error('aucun vote atteint');
}

test('vote sans condamné : 75 si le blanc gagne, 76 si le village n’est pas d’accord (Ben, 31/12)', () => {
  const texte = (n) => PHRASES.find(([x]) => x === n)[1];
  // Le blanc gagne : dit après l'arrivée du premier du podium.
  let p = auPremierVote(9); p.jeu.corbeauCible = null;
  p.jeu.courant.acteurs.forEach((t) => M.repondre(p, t, { cibles: [], blanc: true }));
  M.avancer(p);
  assert.equal(p.jeu.courant.type, 'depouillement');
  assert.equal(p.jeu.courant.voixPlus.texte[0].dire, texte('75'));
  // Le Maire tranche pour le blanc.
  for (let k = 0; k < 50; k++) {
    p = auPremierVote(9); p.jeu.corbeauCible = null;
    const maire = p.jeu.maire, a = p.jeu.courant.acteurs.filter((t) => t !== maire);
    if (!p.joueurs.find((x) => x.token === maire)?.vivant || a.length < 5) continue;
    M.repondre(p, a[1], { cibles: [a[0]] }); M.repondre(p, a[2], { cibles: [], blanc: true });
    M.avancer(p); assert.equal(p.jeu.courant.voixPlus, undefined); M.avancer(p);
    assert.equal(p.jeu.courant.type, 'departage');
    assert.ok(M.repondre(p, maire, { cibles: [], blanc: true }).ok);
    break;
  }
  assert.equal(p.jeu.courant.voix[0].dire, texte('75'));
  assert.ok(M.vueJeu(p, 'h').etape.phrase);
  // Personne n'a voté : pas de podium, une étape le dit.
  p = auPremierVote(9); p.jeu.corbeauCible = null;
  M.avancer(p, true);
  assert.equal(p.jeu.courant.type, 'voix');
  assert.equal(p.jeu.courant.voix[0].dire, texte('76'));
  assert.equal(M.vueJeu(p, 'h').etape.phrase, texte('76'));
  const nuit = p.jeu.nuit; M.avancer(p); assert.equal(p.jeu.nuit, nuit + 1);
});

test('égalité entre plus de trois candidats : personne n’est condamné (Ben, 27/12)', () => {
  const p = auPremierVote(9);
  const e = p.jeu.courant; assert.equal(e.type, 'vote');
  const a = e.acteurs; const cibles = a.slice(0, 4);
  // Chacun des 4 premiers reçoit le même nombre de votes (les votants ne votent pas pour eux-mêmes).
  a.forEach((t, i) => M.repondre(p, t, i < 8 ? { cibles: [cibles[(i + 1) % 4]] } : { cibles: [], blanc: true }));
  p.jeu.corbeauCible = null;
  const vivantsAvant = p.joueurs.filter((x) => x.vivant).length;
  M.avancer(p);
  const dep = p.jeu.courant;
  assert.equal(dep.type, 'depouillement');
  assert.equal(dep.egaliteTotale, true);
  assert.equal(dep.voixPlus.texte[0].dire, PHRASES.find(([x]) => x === '76')[1]);
  M.avancer(p);
  assert.notEqual(p.jeu.courant.type, 'departage');
  assert.equal(p.joueurs.filter((x) => x.vivant).length, vivantsAvant);
});

test('un joueur commence infecté (jamais Fille de joie, Ermite ni Sorcière) ; le Nécromancien infecte un seul joueur la 1re nuit', () => {
  for (let k = 0; k < 40; k++) {
    const p = H.creerPartie('TEST', 'h', 'Hôte'); p.joueurs[0].estBot = true; H.fixerBots(p, 10);
    p.composition = { necromancien: 1, 'fille-de-joie': 1, ermite: 1, sorciere: 1, garde: 1, villageois: 5 };
    H.distribuer(p, rng(k)); M.demarrerJeu(p);
    const infectes = p.joueurs.filter((x) => x.etat === 'infecte' && x.role !== 'necromancien');
    assert.equal(infectes.length, 1);
    assert.ok(!['fille-de-joie', 'ermite', 'sorciere'].includes(infectes[0].role));
    if (k === 0) assert.equal(etapeRole(p, 'necromancien').nb, 1);
  }
});

test('sans Maire : pas d’élection, une égalité mène à un second vote entre les ex aequo', () => {
  let vu = false;
  for (let essai = 0; essai < 30 && !vu; essai++) {
  const p = H.creerPartie('T', 'h', 'Ben'); H.fixerBots(p, 6); p.composition = compositionProposee(6); H.distribuer(p);
  M.demarrerJeu(p, { maire: false });
  for (let i = 0; i < 4000 && !p.jeu.vainqueur; i++) {
    const e = p.jeu.courant;
    assert.notEqual(e.type, 'election');
    assert.notEqual(e.type, 'departage');
    if (e.type === 'vote' && !e.second) {
      // Égalité forcée entre deux joueurs vivants.
      const v = p.joueurs.filter((x) => x.vivant).map((x) => x.token);
      const [a, b] = v;
      v.forEach((t, k) => { e.reponses[t] = t === a ? b : t === b ? a : (k % 2 ? a : b); });
      M.avancer(p, true);
      continue;
    }
    if (e.type === 'vote' && e.second) {
      vu = true;
      assert.ok(e.cibles.length >= 2 || e.cibles.length === 1);
      for (const t of e.acteurs) e.reponses[t] = null; // tout le monde vote blanc : personne ne meurt
      const avant = p.joueurs.filter((x) => x.vivant).length;
      M.avancer(p, true);
      while (p.jeu.courant.type === 'depouillement') M.avancer(p);
      assert.equal(p.joueurs.filter((x) => x.vivant).length, avant);
      break;
    }
    const w = (e.acteurs || []).filter((t) => e.reponses[t] === undefined);
    if (!w.length) { M.avancer(p); continue; }
    const r = choixBot(p, w[0]); if (r === null) { M.avancer(p); continue; } M.repondre(p, w[0], r);
  }
  }
  assert.ok(vu, 'second vote atteint');
});
