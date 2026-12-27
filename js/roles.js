// Les 12 rôles du jeu. Source : le document « Le Nécromancien : règles pour le moteur de jeu ».
// `unique` : au plus un exemplaire par partie.

export const ROLES = [
  {
    id: 'necromancien',
    nom: 'Nécromancien',
    classe: 'Démoniaque',
    unique: true,
    pouvoir: "Chaque nuit, tu infectes un joueur sain. Un autre joueur, pris au hasard, commence la partie déjà infecté. Tu gagnes quand tous les vivants sont infectés. Si tu meurs, ta Succube peut reprendre ton rôle.",
  },
  {
    id: 'sorciere',
    nom: 'Sorcière',
    classe: 'Double face',
    unique: true,
    pouvoir: "Chaque nuit, tu vois la cible du Nécromancien. Saine : potion de soin ou de mort. Infectée : potion d'infection ou de mort. Chaque potion ne sert qu'une fois, une seule par nuit.",
  },
  {
    id: 'tavernier',
    nom: 'Tavernier',
    classe: 'Villageois',
    unique: true,
    pouvoir: "Chaque nuit, tu choisis un joueur et tu découvres son rôle.",
  },
  {
    id: 'aveugle',
    nom: 'Aveugle',
    classe: 'Villageois',
    unique: true,
    pouvoir: "Chaque nuit, tu choisis un joueur et tu découvres son état : sain ou infecté.",
  },
  {
    id: 'savant-fou',
    nom: 'Savant Fou',
    classe: 'Double face',
    unique: true,
    pouvoir: "Dès la deuxième nuit, tu fais une expérience sur un joueur. Sain : tu soignes un infecté, mais tu tues un sain. Infecté : tu infectes un sain, mais tu tues un infecté.",
  },
  {
    id: 'fanatique',
    nom: 'Fanatique',
    classe: 'Double face',
    unique: true,
    pouvoir: "Sain : la nuit qui suit ta mort, tu soignes un infecté. Infecté : à l'annonce de ta mort, tu emportes un joueur dans la tombe.",
  },
  {
    id: 'ermite',
    nom: 'Ermite',
    classe: 'Angélique',
    unique: true,
    pouvoir: "Aucun pouvoir… tant qu'on ne t'infecte pas. Infecté, tu entres en folie : tu tues un joueur par nuit pendant deux nuits, puis tu meurs d'épuisement.",
  },
  {
    id: 'fille-de-joie',
    nom: 'Fille de joie',
    nomInfecte: 'Succube',
    classe: 'Double face',
    unique: true,
    pouvoir: "Saine : quand les infectés se réveillent, tu peux entrouvrir les yeux pour les espionner, sans te faire prendre. Infectée, tu deviens Succube : tu te réveilles avec le Nécromancien et tu reprends son rôle s'il meurt. Comme tout démoniaque, tu es insensible aux soins.",
  },
  {
    id: 'corbeau',
    nom: 'Corbeau',
    classe: 'Villageois',
    unique: true,
    pouvoir: "Chaque nuit, en dernier, tu désignes un joueur (toi compris) qui aura un vote de plus contre lui au vote du village.",
  },
  {
    id: 'garde',
    nom: 'Garde',
    classe: 'Double face',
    unique: true,
    pouvoir: "Chaque nuit, en premier, tu protèges un joueur, jamais le même deux nuits de suite. Sain : contre la mort et l'infection. Infecté : contre la mort et le soin.",
  },
  {
    id: 'servante',
    nom: 'Servante',
    classe: 'Villageois',
    unique: true,
    pouvoir: "Au vote du village, avant que la carte du condamné soit révélée, tu peux te dévoiler et prendre son rôle. Tu gardes ton état.",
  },
  {
    id: 'villageois',
    nom: 'Simple Villageois',
    classe: 'Villageois',
    unique: false,
    pouvoir: "Aucun pouvoir. Ta seule arme : ta parole et ton vote.",
  },
];

export const ROLE_PAR_ID = Object.fromEntries(ROLES.map((r) => [r.id, r]));

export function imageRole(id) {
  return `cartes/${id}.webp`;
}

// Ordre dans lequel les rôles spéciaux sont ajoutés quand l'app propose une composition.
const PRIORITE = [
  'necromancien', 'sorciere', 'tavernier', 'aveugle', 'garde', 'fille-de-joie',
  'savant-fou', 'ermite', 'corbeau', 'fanatique', 'servante',
];

// Profils de composition (Ben, 25/12) : chaque profil range les rôles spéciaux par ordre d'ajout.
export const PROFILS_COMPO = [
  { id: 'equilibre', nom: 'Équilibré', description: 'Réglé par simulation pour que le village et le Nécromancien aient autant de chances de gagner.', ordre: PRIORITE, villageoisPar: 5 },
  { id: 'debutant', nom: 'Découverte', description: 'Peu de rôles, faciles à comprendre. Idéal pour une première partie.',
    ordre: ['necromancien', 'tavernier', 'aveugle', 'garde', 'sorciere', 'corbeau'], villageoisPar: 3 },
  { id: 'enquete', nom: 'Enquête', description: "Beaucoup d'informations pour le village : le Nécromancien doit bien se cacher.",
    ordre: ['necromancien', 'tavernier', 'aveugle', 'corbeau', 'garde', 'sorciere', 'servante', 'fille-de-joie', 'fanatique'], villageoisPar: 4 },
  { id: 'chaos', nom: 'Chaos', description: "Plein de rôles à double face : les états changent sans arrêt, personne n'est sûr de rien.",
    ordre: ['necromancien', 'sorciere', 'savant-fou', 'fanatique', 'ermite', 'fille-de-joie', 'servante', 'tavernier', 'corbeau', 'aveugle', 'garde'], villageoisPar: 8 },
];

// Ben (25/12) : compositions « Équilibré » réglées par simulation (milliers de parties de bots)
// pour approcher 50 % de victoires du village à chaque nombre de joueurs.
export const EQUILIBRE_SIMULE = {
  6: {"necromancien": 1, "aveugle": 1, "garde": 1, "savant-fou": 1, "sorciere": 1, "tavernier": 1},
  7: {"necromancien": 1, "aveugle": 1, "fanatique": 1, "garde": 1, "savant-fou": 1, "sorciere": 1, "tavernier": 1},
  8: {"necromancien": 1, "aveugle": 1, "ermite": 1, "garde": 1, "sorciere": 1, "tavernier": 1, "fanatique": 1, "villageois": 1},
  9: {"necromancien": 1, "aveugle": 1, "ermite": 1, "savant-fou": 1, "sorciere": 1, "garde": 1, "corbeau": 1, "tavernier": 1, "villageois": 1},
  10: {"necromancien": 1, "tavernier": 1, "ermite": 1, "corbeau": 1, "fanatique": 1, "servante": 1, "sorciere": 1, "savant-fou": 1, "villageois": 2},
  11: {"necromancien": 1, "aveugle": 1, "ermite": 1, "fanatique": 1, "savant-fou": 1, "servante": 1, "sorciere": 1, "corbeau": 1, "tavernier": 1, "villageois": 2},
  12: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 2},
  13: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 3},
  14: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 4},
  15: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 5},
  16: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 6},
  17: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 7},
  18: {"necromancien": 1, "ermite": 1, "tavernier": 1, "servante": 1, "garde": 1, "corbeau": 1, "savant-fou": 1, "aveugle": 1, "sorciere": 1, "fanatique": 1, "villageois": 8},
};

// Composition proposée pour `n` joueurs selon un profil : un Simple Villageois pour `villageoisPar` joueurs,
// les autres places prises par les rôles spéciaux du profil, dans l'ordre.
export function compositionProposee(n, profil = 'equilibre') {
  const pr = PROFILS_COMPO.find((x) => x.id === profil) || PROFILS_COMPO[0];
  const compo = {};
  if (n <= 0) return compo;
  if (pr.id === 'equilibre' && EQUILIBRE_SIMULE[n]) return { ...EQUILIBRE_SIMULE[n] };
  const villageois = Math.floor(n / pr.villageoisPar);
  // Ben (25/12) : l'Ermite est d'office là à partir de 8 joueurs ; en dessous, seulement en Chaos.
  let ordre = pr.ordre.filter((id) => id !== 'ermite' || pr.id === 'chaos' || n >= 8);
  if (n >= 8 && pr.id !== 'chaos') ordre = ['necromancien', 'ermite', ...ordre.filter((id) => id !== 'necromancien' && id !== 'ermite')];
  const speciaux = Math.min(ordre.length, n - villageois);
  for (let i = 0; i < speciaux; i++) compo[ordre[i]] = 1;
  const reste = n - speciaux;
  if (reste > 0) compo.villageois = reste;
  return compo;
}

// Variante d'un profil (Ben, 25/12) : chaque nouveau clic sur le même profil change légèrement la
// sélection en restant dans l'esprit du profil. Les 3 premiers rôles du profil restent, les autres
// sont tirés parmi ses rôles (les premiers de la liste plus souvent), et ±1 Simple Villageois.
export function variationProfil(n, profil, precedente = null, aleatoire = Math.random) {
  const pr = PROFILS_COMPO.find((x) => x.id === profil) || PROFILS_COMPO[0];
  const base = compositionProposee(n, pr.id);
  if (pr.id === 'equilibre' && EQUILIBRE_SIMULE[n]) {
    // Variante de la composition simulée : un rôle échangé contre un autre (ou un Simple Villageois).
    const garder = ['necromancien', 'ermite', 'tavernier', 'aveugle'];
    const presents = Object.keys(base).filter((id) => id !== 'villageois' && !garder.includes(id));
    const absents = PRIORITE.filter((id) => !base[id] && id !== 'fille-de-joie' && (id !== 'ermite' || n >= 8));
    for (let essai = 0; essai < 20; essai++) {
      const c = { ...base };
      const sort = presents[Math.floor(aleatoire() * presents.length)];
      const entre = aleatoire() < 0.25 || !absents.length ? 'villageois' : absents[Math.floor(aleatoire() * absents.length)];
      if (!sort) break;
      delete c[sort];
      c[entre] = (c[entre] || 0) + 1;
      const sig = (x) => Object.entries(x).sort().join(',');
      if (!precedente || sig(c) !== sig(precedente)) return c;
    }
    return base;
  }
  const signature = (c) => Object.entries(c).filter(([, v]) => v).sort().map(([k, v]) => k + v).join(',');
  const avant = precedente ? signature(precedente) : signature(base);
  const chaos = pr.id === 'chaos';
  let ordre = pr.ordre.filter((id) => id !== 'ermite' || chaos || n >= 8);
  if (n >= 8 && !chaos) ordre = ['necromancien', 'ermite', ...ordre.filter((id) => id !== 'necromancien' && id !== 'ermite')];
  // Rôles du profil, puis les autres en réserve (rarement tirés) pour varier un peu plus.
  const reserve = pr.id === 'debutant' ? [] : PRIORITE.filter((id) => !ordre.includes(id) && (id !== 'ermite' || chaos || n >= 8));
  const noyau = ordre.slice(0, Math.min(3, ordre.length));
  let compo = base;
  for (let essai = 0; essai < 40; essai++) {
    compo = {};
    for (const id of noyau) compo[id] = 1;
    const vBase = base.villageois || 0;
    const villageois = Math.max(0, Math.min(Math.floor(n / 3), vBase + Math.floor(aleatoire() * 3) - 1));
    let places = Math.max(0, n - noyau.length - villageois);
    const candidats = [...ordre.slice(noyau.length).map((id, i) => ({ id, poids: 1 / (1 + i * 0.35) })), ...reserve.map((id) => ({ id, poids: 0.15 }))];
    while (places > 0 && candidats.length) {
      const total = candidats.reduce((a, c) => a + c.poids, 0);
      let r = aleatoire() * total; let k = 0;
      while (k < candidats.length - 1 && r > candidats[k].poids) { r -= candidats[k].poids; k += 1; }
      const { id } = candidats.splice(k, 1)[0];
      const infecteurs = ['sorciere', 'savant-fou'].filter((x) => compo[x]).length;
      if (!chaos && n < 9 && infecteurs >= 1 && (id === 'sorciere' || id === 'savant-fou')) continue;
      if (!chaos && n < 7 && id === 'fille-de-joie') continue;
      compo[id] = 1; places -= 1;
    }
    if (!compo.tavernier && !compo.aveugle) continue;
    const tot = totalComposition(compo);
    if (tot < n) compo.villageois = n - tot;
    if (signature(compo) !== avant) break;
  }
  return compo;
}

// Composition au hasard, mais jouable (Ben, 25/12) : toujours un Nécromancien et au moins un rôle
// d'enquête ; pas trop de rôles qui infectent dans une petite partie ; différente de la précédente.
export function compositionAleatoire(n, precedente = null, aleatoire = Math.random) {
  const signature = (c) => Object.entries(c).filter(([, v]) => v).sort().map(([k, v]) => k + v).join(',');
  const avant = precedente ? signature(precedente) : '';
  let compo = {};
  for (let essai = 0; essai < 40; essai++) {
    compo = { necromancien: 1 };
    const maxVillageois = Math.floor(n / 4);
    const villageois = Math.floor(aleatoire() * (maxVillageois + 1));
    let places = n - 1 - villageois;
    const prendre = (id) => { if (places > 0 && !compo[id]) { compo[id] = 1; places -= 1; } };
    prendre(aleatoire() < 0.5 ? 'tavernier' : 'aveugle');
    if (n >= 8) prendre('ermite');
    const pool = PRIORITE.filter((id) => !compo[id] && !(n < 7 && id === 'fille-de-joie') && id !== 'ermite');
    for (let i = pool.length - 1; i > 0; i--) { const k = Math.floor(aleatoire() * (i + 1)); [pool[i], pool[k]] = [pool[k], pool[i]]; }
    for (const id of pool) {
      if (places <= 0) break;
      const infecteurs = ['sorciere', 'savant-fou'].filter((r) => compo[r]).length;
      if (n < 9 && infecteurs >= 1 && (id === 'sorciere' || id === 'savant-fou')) continue;
      prendre(id);
    }
    const total = totalComposition(compo);
    if (total < n) compo.villageois = n - total;
    if (signature(compo) !== avant) break;
  }
  return compo;
}

export function totalComposition(compo) {
  return Object.values(compo).reduce((a, b) => a + b, 0);
}
