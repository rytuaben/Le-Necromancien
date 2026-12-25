// Petites interactions « pour chipoter » : les objets réagissent au doigt, sans aucun effet sur la partie.
// Tout passe par l'API Web Animations en mode « composite: add » : on ajoute un mouvement par-dessus
// les animations CSS existantes (retournements, voyages…) sans les casser, et le rendu partiel de
// l'app (qui réécrit les attributs) n'efface rien.

const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Ce qui sert à jouer (boutons, cibles, glisser sa place) garde son comportement normal.
const INTERDIT = 'button, a, input, select, label, [data-action], [data-glisser]';
// Cartes et jetons épais : on les incline sous le doigt, comme dans les jeux de cartes numériques.
const INCLINABLES = '.mini-carte, .carte-mort, .carte-vote, .carte-decouverte, .voyage, .jeton-mort, .jeton-vote, .jeton-decouvert, .jeton3d, .recap-carte, .visuel-place';
// Jetons plats (images) et avatars autour de la table : ils sautillent.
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
  // Retour élastique : la carte dépasse un peu sa position de repos, puis s'y pose.
  const rebond = (k, s) => transformation({ rx: t.rx * k, ry: t.ry * k }, s);
  anim(el, [
    { transform: rebond(1, 0.96) },
    { transform: rebond(-0.45, 1.04), offset: 0.35 },
    { transform: rebond(0.18, 0.99), offset: 0.65 },
    { transform: rebond(0, 1) },
  ], { duration: 650, easing: 'ease-out' });
  // Simple tapotement sur un jeton épais : il saute et fait un tour sur lui-même (on voit sa tranche).
  if (performance.now() - debut < 260 && el.matches('.jeton-mort, .jeton-vote, .jeton-decouvert, .jeton3d')) {
    const r = el.querySelector('.retournement');
    if (r) {
      const sens = Math.random() < 0.5 ? -1 : 1;
      anim(r, [
        { transform: 'translateY(0) rotateY(0) rotateX(0)' },
        { transform: `translateY(-38%) rotateY(${180 * sens}deg) rotateX(14deg)`, offset: 0.5 },
        { transform: `translateY(0) rotateY(${360 * sens}deg) rotateX(0)`, offset: 0.85 },
        { transform: `translateY(-4%) rotateY(${360 * sens}deg) rotateX(0)`, offset: 0.93 },
        { transform: `translateY(0) rotateY(${360 * sens}deg) rotateX(0)` },
      ], { duration: 850, easing: 'cubic-bezier(.3,.6,.4,1)' });
    }
  }
}

// Jeton plat ou avatar : petit saut, rotation au hasard, écrasement à l'atterrissage.
function sautiller(el) {
  // Jeton plat : il tourne aussi sur lui-même en 3D pendant le saut.
  if (el.matches('img[src*="jetons/"]')) {
    const sens = Math.random() < 0.5 ? -1 : 1;
    anim(el, [
      { transform: 'perspective(400px) translateY(0) rotateY(0) rotateX(0)' },
      { transform: `perspective(400px) translateY(-35%) rotateY(${120 * sens}deg) rotateX(18deg)`, offset: 0.4 },
      { transform: `perspective(400px) translateY(0) rotateY(${360 * sens}deg) rotateX(0)`, offset: 0.8 },
      { transform: `perspective(400px) translateY(-5%) rotateY(${360 * sens}deg) rotateX(0)`, offset: 0.9 },
      { transform: `perspective(400px) translateY(0) rotateY(${360 * sens}deg) rotateX(0)` },
    ], { duration: 800, easing: 'cubic-bezier(.3,.6,.4,1)' });
    return;
  }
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
