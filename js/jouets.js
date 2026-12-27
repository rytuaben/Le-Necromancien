// Petites interactions « pour chipoter » : les objets réagissent au doigt, sans aucun effet sur la partie.
// Tout passe par l'API Web Animations en mode « composite: add » : on ajoute un mouvement par-dessus
// les animations CSS existantes (retournements, voyages…) sans les casser, et le rendu partiel de
// l'app (qui réécrit les attributs) n'efface rien.

const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Ce qui sert à jouer (boutons, cibles, glisser sa place) garde son comportement normal.
const INTERDIT = 'button, a, input, select, label, [data-action], [data-glisser]';
// Cartes et jetons épais : on les incline sous le doigt, comme dans les jeux de cartes numériques.
const INCLINABLES = '.mini-carte, .carte-mort, .carte-vote, .carte-decouverte, .voyage, .jeton-mort, .jeton-vote, .jeton-decouvert, .jeton3d, .recap-carte, .visuel-place';
// Jetons plats (images) et avatars autour de la table : ils sautent.
const SAUTEURS = 'img[src*="jetons/"]:not(.face), .siege .avatar, .siege > img';

const anim = (el, images, options) => el.animate(images, { composite: 'add', ...options });
const hasard = (a, b) => a + Math.random() * (b - a);

let prise = null; // carte ou jeton tenu sous le doigt

function inclinaison(el, x, y) {
  const r = el.getBoundingClientRect();
  // De -1 à 1 depuis le centre : la partie touchée s'enfonce.
  const dx = Math.max(-1, Math.min(1, ((x - r.left) / r.width - 0.5) * 2));
  const dy = Math.max(-1, Math.min(1, ((y - r.top) / r.height - 0.5) * 2));
  return { rx: -dy * 16, ry: dx * 16 };
}
const transformation = ({ rx, ry }, s = 1) => `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${s})`;

function prendre(el, e) {
  const t = inclinaison(el, e.clientX, e.clientY);
  const a = anim(el, [{ transform: transformation({ rx: 0, ry: 0 }) }, { transform: transformation(t, 0.96) }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
  prise = { el, a, t, id: e.pointerId, x0: e.clientX, y0: e.clientY, debut: performance.now() };
}

function suivre(e) {
  if (!prise || e.pointerId !== prise.id) return;
  const t = inclinaison(prise.el, e.clientX, e.clientY);
  prise.t = t;
  prise.a.effect.setKeyframes([{ transform: transformation(t, 0.96) }, { transform: transformation(t, 0.96) }]);
}

function lacher(e) {
  if (!prise || (e && e.pointerId !== prise.id)) return;
  const { el, a, t, debut } = prise;
  prise = null;
  a.cancel();
  if (performance.now() - debut < 260 && el.matches('.jeton-mort, .jeton-vote, .jeton-decouvert, .jeton3d')) { chuter(el); return; }
  // Retour élastique : la carte dépasse un peu sa position de repos, puis s'y pose.
  const rebond = (k, s) => transformation({ rx: t.rx * k, ry: t.ry * k }, s);
  anim(el, [
    { transform: rebond(1, 0.96) },
    { transform: rebond(-0.45, 1.04), offset: 0.35 },
    { transform: rebond(0.18, 0.99), offset: 0.65 },
    { transform: rebond(0, 1) },
  ], { duration: 650, easing: 'ease-out' });
}

// Un jeton face cachée (ou pas encore révélé) ne tourne jamais : son tour montrerait l'autre face.
function faceVisible(el) {
  if (el.matches('img')) return true;
  if (el.matches('.cache, .jeton-mort:not(.revele)')) return false;
  const r = el.querySelector('.retournement');
  return !!r && r.getAnimations().every((a) => !/^(retourne|tour)/.test(a.animationName || '') || a.playState === 'finished');
}

// Jeton touché (Ben, 26/12) : il se soulève de 1 ou 2 cm, retombe à plat sur
// la table, claque d'un bord sur l'autre, et reste posé un peu à côté, un peu tourné.
const poses = new WeakMap(); // où chaque jeton s'est posé après sa dernière chute
function chuter(el) {
  // De temps en temps, un jeton déjà face visible saute plus haut et fait un tour sur lui-même.
  const tour = faceVisible(el) && Math.random() < 1 / 3;
  const duree = tour ? 900 : 620;
  const saut = tour ? 1.8 : 0.75;
  const de = poses.get(el) || { x: 0, y: 0, z: 0, a: null };
  // Le décalage reste petit et borné : le jeton ne s'éloigne jamais de sa place.
  const loin = (ancien, max, pas) => { const v = ancien + hasard(pas * 0.5, pas) * (Math.random() < 0.5 ? -1 : 1); return Math.abs(v) > max ? ancien - Math.sign(ancien) * hasard(pas * 0.5, pas) : v; };
  const vers = { x: loin(de.x, 7, 6), y: loin(de.y, 7, 6), z: loin(de.z, 11, 9) };
  // Axe du claquement : le bord qui touche la table en premier.
  const angle = hasard(0, 2 * Math.PI);
  const ax = Math.cos(angle).toFixed(3), ay = Math.sin(angle).toFixed(3);
  // k : avancement du déplacement ; h : hauteur ; b : bascule en degrés.
  const pose = (k, h, b, offset, easing) => ({
    transform: `perspective(400px) translate(${(de.x + (vers.x - de.x) * k).toFixed(2)}%, ${(de.y + (vers.y - de.y) * k - h * 14).toFixed(2)}%) scale(${(1 + h * 0.16).toFixed(3)}) rotateZ(${(de.z + (vers.z - de.z) * k).toFixed(2)}deg) rotate3d(${ax}, ${ay}, 0, ${b}deg)`,
    filter: `drop-shadow(0 ${(h * 9).toFixed(1)}px ${(h * 5).toFixed(1)}px rgba(0, 0, 0, ${(h * 0.5).toFixed(2)}))`,
    offset, ...(easing ? { easing } : {}),
  });
  de.a?.cancel();
  const a = anim(el, [
    pose(0, 0, 0, 0, 'cubic-bezier(.2,.7,.4,1)'),
    pose(0.4, saut, 10, 0.21, 'cubic-bezier(.6,0,.9,.5)'),
    pose(0.7, 0, 6, 0.37, 'ease-out'), // un bord touche
    pose(0.9, 0.12, -20, 0.55, 'ease-in'), // l'autre bord se soulève : le temps fort de la vidéo de Ben
    pose(1, 0, 4, 0.75, 'ease-in-out'),
    pose(1, 0, -3, 0.87, 'ease-in-out'),
    pose(1, 0, 0, 1),
  ], { duration: duree, fill: 'forwards' });
  if (tour) {
    const sens = Math.random() < 0.5 ? -1 : 1;
    anim(el.querySelector('.retournement') || el, [{ transform: 'rotateY(0)' }, { transform: `rotateY(${360 * sens}deg)` }], { duration: duree * 0.42, easing: 'cubic-bezier(.3,.3,.6,1)' });
  }
  poses.set(el, { ...vers, a });
}

// Jeton plat : même chute que les jetons épais. Avatar : petit saut, rotation au hasard, écrasement à l'atterrissage.
function sautiller(el) {
  if (el.matches('img[src*="jetons/"]')) { chuter(el); return; }
  const z = hasard(-22, 22);
  anim(el, [
    { transform: 'translateY(0) rotate(0) scale(1, 1)' },
    { transform: 'translateY(2%) rotate(0) scale(1.12, .86)', offset: 0.12 },
    { transform: `translateY(-32%) rotate(${z}deg) scale(.94, 1.08)`, offset: 0.45 },
    { transform: 'translateY(0) rotate(0) scale(1.14, .84)', offset: 0.75 },
    { transform: 'translateY(0) rotate(0) scale(.97, 1.03)', offset: 0.88 },
    { transform: 'translateY(0) rotate(0) scale(1, 1)' },
  ], { duration: 620, easing: 'ease-out' });
}

// Œil : on le touche, il cligne vite et sursaute.
function chatouillerOeil(oeil) {
  const svg = oeil.querySelector('svg');
  for (const [sel, dy] of [['.clignement.haut', 36], ['.clignement.bas', -36]]) {
    const c = oeil.querySelector(sel);
    if (c) anim(c, [{ transform: 'translateY(0)' }, { transform: `translateY(${dy}px)`, offset: 0.4 }, { transform: `translateY(${dy}px)`, offset: 0.55 }, { transform: 'translateY(0)' }], { duration: 260, easing: 'ease-in-out' });
  }
  if (svg) anim(svg, [{ transform: 'scale(1)' }, { transform: 'scale(1.08, .9)', offset: 0.3 }, { transform: 'translateX(-3px) scale(1)', offset: 0.55 }, { transform: 'translateX(2px)', offset: 0.75 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
}

export function activerJouets(racine, oeilActuel) {
  if (reduit) return;
  racine.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const oeil = oeilActuel();
    if (oeil?.classList.contains('visible') && oeil.classList.contains('ouvert')) {
      const r = oeil.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { chatouillerOeil(oeil); return; }
    }
    if (e.target.closest(INTERDIT)) return;
    // Un jeton posé sur une carte saute seul ; ailleurs, la carte s'incline sous le doigt.
    const objet = e.target.closest(SAUTEURS);
    if (objet) { sautiller(objet); return; }
    const carte = e.target.closest(INCLINABLES);
    if (carte) prendre(carte, e);
  });
  window.addEventListener('pointermove', suivre);
  window.addEventListener('pointerup', lacher);
  window.addEventListener('pointercancel', lacher);
}
