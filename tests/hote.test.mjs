import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../js/hote.js';
import { compositionProposee, totalComposition } from '../js/roles.js';

test('accueil, doublons et reconnexion', () => {
  const p = H.creerPartie('ABCD', 'h', 'Ben');
  assert.equal(H.accueillir(p, 't1', 'Alice').ok, true);
  assert.equal(H.accueillir(p, 't2', ' alice ').ok, false);
  assert.equal(H.accueillir(p, 't1', 'Autre').retour, true);
  assert.equal(H.accueillir(p, 't3', '').ok, false);
  assert.equal(p.joueurs.length, 2);
});

test('composition proposée = nombre de joueurs, un seul exemplaire des rôles uniques', () => {
  for (let n = 2; n <= 18; n++) {
    const c = compositionProposee(n);
    assert.equal(totalComposition(c), n, `n=${n}`);
    assert.equal(c.necromancien, 1);
    for (const [id, k] of Object.entries(c)) if (id !== 'villageois') assert.equal(k, 1);
  }
});

test('distribution : chaque joueur reçoit une carte, vue privée', () => {
  const p = H.creerPartie('ABCD', 'h', 'Ben');
  for (let i = 0; i < 7; i++) H.accueillir(p, 't' + i, 'J' + i);
  assert.match(H.problemeDistribution(p), /Nécromancien/);
  p.composition = compositionProposee(8);
  H.distribuer(p);
  assert.equal(p.phase, 'cartes');
  const roles = p.joueurs.map((j) => j.role).sort();
  const attendu = Object.entries(p.composition).flatMap(([id, k]) => Array(k).fill(id)).sort();
  assert.deepEqual(roles, attendu);
  const vue = H.vuePour(p, 't3', new Set(['t3']));
  assert.equal(vue.moi.role, p.joueurs.find((j) => j.token === 't3').role);
  assert.ok(vue.joueurs.every((j) => !('role' in j) && !('token' in j)));
  assert.equal(H.accueillir(p, 'nouveau', 'Tard').ok, false);
});

test('rôles uniques plafonnés à 1', () => {
  const p = H.creerPartie('ABCD', 'h', 'Ben');
  H.changerComposition(p, 'garde', 1); H.changerComposition(p, 'garde', 1);
  assert.equal(p.composition.garde, 1);
  H.changerComposition(p, 'villageois', 3);
  assert.equal(p.composition.villageois, 3);
});
