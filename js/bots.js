// Bots du mode test : ils jouent avec ce qu'ils savent (leur camp, leurs découvertes),
// pour qu'une partie de test ressemble à une vraie et aille jusqu'au bout sans vrais joueurs.

const auHasard = (liste, aleatoire) => liste[Math.floor(aleatoire() * liste.length)];

function melanger(liste, aleatoire) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) {
    const k = Math.floor(aleatoire() * (i + 1));
    [l[i], l[k]] = [l[k], l[i]];
  }
  return l;
}

// Ce que le bot sait de chacun : « infecte » (ennemi du village) ou « sain ».
// Sources : ses résultats de nuit (Aveugle, Tavernier), le réveil des infectés, les cartes révélées ;
// le Nécromancien connaît tous les infectés.
function connaissances(partie, moi) {
  const camp = new Map();
  for (const x of partie.joueurs) {
    if (x.revele) camp.set(x.token, x.etat === 'sain' ? 'sain' : 'infecte');
  }
  for (const [t, s] of Object.entries(moi.savoir || {})) {
    if (s.etat) camp.set(t, s.etat === 'sain' ? 'sain' : 'infecte');
    else if (s.role === 'necromancien') camp.set(t, 'infecte');
  }
  if (moi.role === 'necromancien') for (const x of partie.joueurs) if (x.etat === 'infecte') camp.set(x.token, 'infecte');
  camp.delete(moi.token);
  return camp;
}

// Choisit parmi les cibles : d'abord celles qu'il veut viser, sinon tout sauf celles à épargner.
function choisir(cibles, nb, viser, epargner, aleatoire) {
  const pref = melanger(cibles.filter(viser), aleatoire);
  const neutres = melanger(cibles.filter((t) => !viser(t) && !epargner(t)), aleatoire);
  const reste = melanger(cibles.filter((t) => !viser(t) && epargner(t)), aleatoire);
  return [...pref, ...neutres, ...reste].slice(0, nb);
}

// Réponse d'un bot à l'étape courante, au format attendu par moteur.repondre (jetons de joueurs).
// Ben (25/12) : les bots jouent de façon cohérente avec ce qu'ils savent et avec leur camp.
export function choixBot(partie, token, aleatoire = Math.random) {
  const e = partie.jeu.courant;
  const moi = partie.joueurs.find((x) => x.token === token);
  if (!e || !moi) return null;

  if (e.type === 'resultat') return {};
  if (e.type === 'nuit' && e.verification) return {};
  if (e.type === 'servante') return aleatoire() < 0.2 ? {} : null; // null : le bot laisse passer

  const camp = connaissances(partie, moi);
  const monCamp = moi.etat === 'sain' ? 'sain' : 'infecte';
  const ennemi = (t) => camp.has(t) && camp.get(t) !== monCamp;
  const allie = (t) => t === token || (camp.has(t) && camp.get(t) === monCamp)
    || (monCamp === 'infecte' && partie.joueurs.find((x) => x.token === t)?.role === 'necromancien' && moi.savoir?.[t]);
  const inconnu = (t) => !camp.has(t) && t !== token;

  if (e.type === 'nuit' && e.role === 'sorciere') {
    const potions = e.potions || [];
    const autres = e.cibles.filter((t) => t !== token);
    if (monCamp === 'sain') {
      if (potions.includes('soin') && e.cibleNecro && !ennemi(e.cibleNecro) && aleatoire() < 0.7) return { potion: 'soin' };
      const visee = autres.filter(ennemi);
      if (potions.includes('mort') && visee.length) return { potion: 'mort', cibles: [auHasard(visee, aleatoire)] };
    } else {
      const sains = (e.ciblesInfection || []).filter((t) => !allie(t));
      if (potions.includes('infection') && sains.length && aleatoire() < 0.6) return { potion: 'infection', cibles: choisir(sains, 1, ennemi, () => false, aleatoire) };
      const visee = autres.filter(ennemi);
      if (potions.includes('mort') && visee.length && aleatoire() < 0.5) return { potion: 'mort', cibles: [auHasard(visee, aleatoire)] };
    }
    return { potion: null };
  }

  let cibles = e.cibles || [];
  if (!cibles.length) return e.optionnel ? { cibles: [] } : null;
  const nb = e.nb || 1;

  // Votes, départage, Fanatique infecté, Corbeau : viser le camp adverse, épargner le sien.
  if (['vote', 'departage', 'emporte'].includes(e.type) || (e.type === 'nuit' && e.role === 'corbeau')) {
    if (e.type !== 'nuit') cibles = cibles.filter((t) => t !== token).length ? cibles.filter((t) => t !== token) : cibles;
    return { cibles: choisir(cibles, nb, ennemi, allie, aleatoire) };
  }
  // Élection du Maire : quelqu'un de son camp (connu), sinon pas un ennemi.
  if (e.type === 'election') {
    const autres = cibles.filter((t) => t !== token);
    return { cibles: choisir(autres.length ? autres : cibles, 1, (t) => allie(t) && t !== token, ennemi, aleatoire) };
  }
  if (e.type === 'nuit') {
    switch (e.role) {
      case 'tavernier':
      case 'aveugle':
        // Enquêter sur quelqu'un dont il ne sait encore rien.
        return { cibles: choisir(cibles, nb, inconnu, (t) => camp.has(t), aleatoire) };
      case 'garde':
        return { cibles: choisir(cibles, nb, (t) => allie(t) && t !== token, ennemi, aleatoire) };
      case 'fanatique':
        return { cibles: choisir(cibles, nb, () => true, () => false, aleatoire) };
      case 'savant-fou':
        // Sain : soigne un infecté connu. Infecté : vise un sain connu.
        return { cibles: choisir(cibles, nb, ennemi, allie, aleatoire) };
      default:
        // Nécromancien, Ermite : viser ceux qui ne sont pas de son camp.
        return { cibles: choisir(cibles, nb, (t) => !allie(t), allie, aleatoire) };
    }
  }
  return { cibles: melanger(cibles, aleatoire).slice(0, nb) };
}
