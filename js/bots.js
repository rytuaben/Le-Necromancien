// Bots du mode test : ils jouent au hasard, avec quelques réflexes simples,
// pour qu'une partie de test aille jusqu'au bout sans vrais joueurs.

const auHasard = (liste, aleatoire) => liste[Math.floor(aleatoire() * liste.length)];

function melanger(liste, aleatoire) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) {
    const k = Math.floor(aleatoire() * (i + 1));
    [l[i], l[k]] = [l[k], l[i]];
  }
  return l;
}

// Réponse d'un bot à l'étape courante, au format attendu par moteur.repondre (jetons de joueurs).
export function choixBot(partie, token, aleatoire = Math.random) {
  const e = partie.jeu.courant;
  const moi = partie.joueurs.find((x) => x.token === token);
  if (!e || !moi) return null;

  if (e.type === 'resultat') return {};
  if (e.type === 'nuit' && e.verification) return {};
  if (e.type === 'servante') return aleatoire() < 0.2 ? {} : null; // null : le bot laisse passer
  if (e.type === 'nuit' && e.role === 'sorciere') {
    const potions = e.potions || [];
    if (potions.includes('soin') && aleatoire() < 0.5) return { potion: 'soin' };
    if (potions.includes('infection') && e.ciblesInfection.length && aleatoire() < 0.4) {
      return { potion: 'infection', cibles: [auHasard(e.ciblesInfection, aleatoire)] };
    }
    const autres = e.cibles.filter((t) => t !== token);
    if (potions.includes('mort') && autres.length && aleatoire() < 0.25) {
      return { potion: 'mort', cibles: [auHasard(autres, aleatoire)] };
    }
    return { potion: null };
  }

  let cibles = e.cibles || [];
  // Pour voter, un bot évite de se viser lui-même ; un bot infecté évite le Nécromancien.
  if (e.type === 'vote' || e.type === 'election' || e.type === 'emporte') {
    const autres = cibles.filter((t) => t !== token);
    if (autres.length) cibles = autres;
    if (moi.etat === 'infecte' && e.type !== 'election') {
      const sansNecro = cibles.filter((t) => partie.joueurs.find((x) => x.token === t)?.role !== 'necromancien');
      if (sansNecro.length) cibles = sansNecro;
    }
  }
  if (!cibles.length) return e.optionnel ? { cibles: [] } : null;
  const nb = e.nb || 1;
  return { cibles: melanger(cibles, aleatoire).slice(0, nb) };
}
