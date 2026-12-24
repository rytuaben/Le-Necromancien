// Petits sons joués sur le téléphone d'un joueur (pas sur celui de l'hôte, sauf s'il est concerné).
// Synthétisés avec WebAudio en attendant d'éventuels sons créés par Ben.

let ctx = null;
function contexte() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// Les navigateurs n'autorisent le son qu'après un geste : on prépare le contexte au premier toucher.
window.addEventListener('pointerdown', () => contexte(), { once: true, capture: true });

// Glas : une cloche grave qui résonne, quand ta carte de mort est révélée.
export function sonMort() {
  const c = contexte();
  if (!c) return;
  const t = c.currentTime + 0.05;
  const sortie = c.createGain();
  sortie.gain.setValueAtTime(0.0001, t);
  sortie.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
  sortie.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
  sortie.connect(c.destination);
  // Partiels d'une cloche (fondamentale grave, harmoniques inharmoniques).
  for (const [f, g] of [[98, 1], [196, 0.5], [235, 0.35], [293, 0.25], [412, 0.15]]) {
    const o = c.createOscillator();
    const gain = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    gain.gain.setValueAtTime(g, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 * (1 - f / 900));
    o.connect(gain).connect(sortie);
    o.start(t);
    o.stop(t + 4.6);
  }
  if (navigator.vibrate) navigator.vibrate([300, 150, 600]);
}
