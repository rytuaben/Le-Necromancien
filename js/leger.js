// Mode léger (Ben, 27/12) : pour les téléphones lents. Les jetons perdent leur épaisseur et ne vacillent
// plus, le soleil et les ombres portées disparaissent. L'œil, les retournements et les « jouets » restent.
// Le choix est propre à chaque téléphone. Sans choix du joueur, le mode s'allume tout seul si le
// téléphone n'arrive pas à suivre (moins de 30 images par seconde, mesurées pendant les animations).

const CLE = 'necro-mode-leger';

function lireChoix() {
  try { const v = localStorage.getItem(CLE); return v === null ? null : v === '1'; } catch { return null; }
}

let auto = false;
let ecouteurs = [];

export function modeLeger() {
  return document.documentElement.classList.contains('leger');
}

export function choixLeger() {
  return lireChoix();
}

function appliquer(actif) {
  document.documentElement.classList.toggle('leger', actif);
  basculerVacille(actif);
  for (const f of ecouteurs) f(actif);
}

export function quandLegerChange(f) {
  ecouteurs.push(f);
}

// Le joueur choisit lui-même : son choix l'emporte sur la détection automatique.
export function choisirLeger(actif) {
  try { localStorage.setItem(CLE, actif ? '1' : '0'); } catch { /* navigation privée */ }
  auto = false;
  appliquer(actif);
}

export function legerAuto() {
  return auto && modeLeger();
}

// Le vacillement est porté par la propriété `rotate` dans plusieurs listes d'animations : plutôt que
// de toutes les réécrire, on vide l'animation elle-même en mode léger.
let vacilleOrigine = null;
function basculerVacille(actif) {
  for (const feuille of document.styleSheets) {
    let regles;
    try { regles = feuille.cssRules; } catch { continue; }
    for (const r of regles) {
      if (r.type !== CSSRule.KEYFRAMES_RULE || r.name !== 'vacille') continue;
      if (!vacilleOrigine) vacilleOrigine = [...r.cssRules].map((k) => k.cssText);
      while (r.cssRules.length) r.deleteRule(r.cssRules[0].keyText);
      if (!actif) for (const k of vacilleOrigine) r.appendRule(k);
      return;
    }
  }
}

// Détection : on compte les images affichées pendant quelques secondes d'animation, au plus
// trois mesures par session. Deux mesures sous 30 images par seconde allument le mode léger.
function mesurer(duree = 4000) {
  return new Promise((ok) => {
    let n = 0;
    const debut = performance.now();
    const pas = (t) => {
      if (document.hidden) return ok(null);
      n += 1;
      if (t - debut < duree) requestAnimationFrame(pas);
      else ok(n / ((t - debut) / 1000));
    };
    requestAnimationFrame(pas);
  });
}

async function surveiller() {
  let lentes = 0;
  for (let essai = 0; essai < 3 && lireChoix() === null && !modeLeger(); essai++) {
    await new Promise((ok) => setTimeout(ok, 20000));
    // On ne mesure que quand il y a des jetons à l'écran.
    if (!document.querySelector('#app .jeton3d, #app .jeton-vote, #app .jeton-mort')) { essai--; continue; }
    const fps = await mesurer();
    if (fps === null) { essai--; continue; }
    if (fps < 30) lentes += 1;
    if (lentes >= 2 && lireChoix() === null) { auto = true; appliquer(true); }
  }
}

export function installerLeger() {
  const choix = lireChoix();
  if (choix) appliquer(true);
  if (choix === null) surveiller();
}
