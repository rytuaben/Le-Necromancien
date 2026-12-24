// Les 12 rôles du jeu. Source : le document « Le Nécromancien : règles pour le moteur de jeu ».
// `unique` : au plus un exemplaire par partie.

export const ROLES = [
  {
    id: 'necromancien',
    nom: 'Nécromancien',
    classe: 'Démoniaque',
    unique: true,
    pouvoir: "Chaque nuit, tu infectes un joueur sain (deux la première nuit). Tu gagnes quand tous les vivants sont infectés. Si tu meurs, ta Succube peut reprendre ton rôle.",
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

// Composition proposée pour `n` joueurs : environ un Simple Villageois pour cinq joueurs,
// les autres places prises par les rôles spéciaux, dans l'ordre de priorité.
export function compositionProposee(n) {
  const compo = {};
  if (n <= 0) return compo;
  const villageois = Math.floor(n / 5);
  const speciaux = Math.min(PRIORITE.length, n - villageois);
  for (let i = 0; i < speciaux; i++) compo[PRIORITE[i]] = 1;
  const reste = n - speciaux;
  if (reste > 0) compo.villageois = reste;
  return compo;
}

export function totalComposition(compo) {
  return Object.values(compo).reduce((a, b) => a + b, 0);
}
