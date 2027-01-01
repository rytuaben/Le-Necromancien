// Phrases fixes du narrateur, que Ben peut enregistrer avec sa propre voix.
// Chaque enregistrement s'appelle voix/<numéro>.mp3 ; sans enregistrement, la synthèse vocale prend le relais.
// Les annonces avec prénom ont une version enregistrable sans prénom (voir `parole` dans moteur.js) :
// si elle n'est pas enregistrée, la synthèse vocale dit la version avec prénom.

export const PHRASES = [
  ['01', 'Le village s’endort.'],
  ['02', 'Le jour se lève sur le village.'],
  ['03', 'Le Garde se réveille.'],
  ['04', 'Le Garde se rendort.'],
  ['05', 'Le Fanatique se réveille.'],
  ['06', 'Le Fanatique se rendort.'],
  ['07', 'Le Nécromancien se réveille.'],
  ['08', 'Le Nécromancien et sa Succube se réveillent.'],
  ['09', 'Le Nécromancien se rendort.'],
  ['10', 'L’Ermite se réveille.'],
  ['11', 'L’Ermite se rendort.'],
  ['12', 'Tout le monde ouvre les yeux et regarde son téléphone, sans lever la tête.'],
  ['13', 'Fermez les yeux.'],
  ['14', 'Les infectés se réveillent. Le Nécromancien peut ouvrir les yeux, ou les garder fermés pour cacher son identité.'],
  ['15', 'Les infectés se réveillent à nouveau. Le Nécromancien peut ouvrir les yeux, ou les garder fermés.'],
  ['16', 'Les infectés se rendorment.'],
  ['17', 'Le Tavernier se réveille.'],
  ['18', 'Le Tavernier se rendort.'],
  ['19', 'La Sorcière se réveille.'],
  ['20', 'La Sorcière se rendort.'],
  ['21', 'Le Savant Fou se réveille.'],
  ['22', 'Le Savant Fou se rendort.'],
  ['23', 'Le Corbeau se réveille.'],
  ['24', 'Le Corbeau se rendort.'],
  ['25', 'L’Aveugle se réveille.'],
  ['26', 'L’Aveugle se rendort.'],
  ['27', 'Personne n’est mort cette nuit.'],
  ['28', 'Cette nuit, vous avez entendu des cris de douleur qui ont résonné dans toute la vallée : l’Ermite est descendu au village.'],
  ['29', 'L’Ermite est redescendu au village.'],
  ['30', 'Mais personne n’a été décapité.'],
  ['31', 'Le village élit son Maire. Votez sur votre téléphone.'],
  ['32', 'Le village débat. Votez sur votre téléphone, vous pouvez changer d’avis jusqu’à la fin du temps.'],
  ['33', 'Égalité ! Le Maire doit trancher.'],
  ['34', 'Avant que sa carte soit retournée, la Servante peut se dévoiler pour prendre sa place.'],
  ['35', 'Une mystérieuse éclipse vous plonge subitement dans une nuit ténébreuse. Un rire démoniaque résonne : le Nécromancien transmet tous ses pouvoirs à sa Succube avant de rendre son dernier soupir. La partie continue.'],
  ['36', 'Le village a gagné !'],
  ['37', 'Tout le village est infecté. Le Nécromancien a gagné !'],
  ['38', 'Le Nécromancien et sa Succube se rendorment.'],
  ['39', 'Voici le résultat du vote.'],
  ['40', 'Le Maire a tranché.'],
  // Annonces en morceaux (Ben, 26/12) : l'action (sans prénom), puis le rôle de la victime, puis son état.
  ['43', 'Il a décapité quelqu’un.'], // un seul fichier de Ben pour 43 et 44, joué après 28 ou 29
  ['45', 'Cette nuit, quelqu’un a été empoisonné.'],
  ['46', 'Cette nuit, quelqu’un est mort d’une overdose.'],
  ['47', 'L’Ermite est mort d’épuisement.'],
  ['49', 'Le village a éliminé l’un des siens.'],
  ['50', 'Le Fanatique n’a pas dit son dernier mot.'],
  ['51', 'Le Fanatique a choisi sa victime.'],
  ['52', 'La Servante se dévoile ! Elle reprend le rôle du condamné, qui meurt sans révéler sa carte.'],
  ['53', 'Le Maire est mort. Avant de partir, il désigne son successeur.'],
  ['54', 'Le village a un nouveau Maire.'],
  ['55', 'Cette nuit, on a entendu du bruit dans une maison du village, mais son habitant semble aller bien.'],
  ['56', 'Le Corbeau s’est posé sur une maison du village : un vote de plus contre son habitant aujourd’hui.'],
  ['57', 'Le Nécromancien est mort.'],
  ['58', 'Il s’agissait d’un simple Villageois.'],
  ['59', 'Il s’agissait du Nécromancien.'],
  ['60', 'Il s’agissait de la Sorcière.'],
  ['61', 'Il s’agissait du Tavernier.'],
  ['62', 'Il s’agissait de l’Aveugle.'],
  ['63', 'Il s’agissait du Savant Fou.'],
  ['64', 'Il s’agissait du Fanatique.'],
  ['65', 'Il s’agissait de l’Ermite.'],
  ['66', 'Il s’agissait de la Fille de joie.'],
  ['67', 'Il s’agissait de la Succube.'],
  ['68', 'Il s’agissait du Corbeau.'],
  ['69', 'Il s’agissait du Garde.'],
  ['70', 'Il s’agissait de la Servante.'],
  ['71', 'Il s’agissait de la Succube, qui avait repris les pouvoirs du Nécromancien.'],
  ['72', 'Cette personne était saine.'],
  ['73', 'Cette personne était infectée.'],
  ['74', 'Cette personne était en folie.'],
  ['75', 'Le vote blanc l’emporte : personne n’est condamné aujourd’hui.'],
  ['76', 'Le village n’a pas réussi à se mettre d’accord : personne n’est condamné aujourd’hui.'],
  ['77', 'Égalité ! Le village vote à nouveau pour son Maire, seulement entre les joueurs à égalité.'],
];

// Enregistrements de Ben propres à un moment du jeu. Sans fichier, la phrase numérotée habituelle est
// dite à la place, ou rien si le son n'a pas d'équivalent.
export const SONS = {
  'nuit-1': 'Première tombée de la nuit (à la place de 01)',
  'lever-mort': 'Lever du jour quand quelqu’un est mort (à la place de 02)',
  'vote-resultat-1': 'Résultat du premier vote du village (à la place de 39)',
  'vote-ecoule': 'Résultat du vote quand le minuteur est arrivé au bout (en alternance avec 39)',
  'ermite-1': 'Réveil de l’Ermite, première nuit de folie (à la place de 10)',
  'ermite-2': 'Réveil de l’Ermite, deuxième nuit de folie (à la place de 10)',
  'infectes-1': 'Premier réveil des infectés (à la place de 14)',
  'infectes-bis-1': 'Second réveil des infectés, première nuit (à la place de 15)',
  'fanatique-suite': 'Après 05, premier réveil',
  'garde-suite': 'Après 03, premier réveil',
  'necromancien-fille': 'Après 07, premier réveil, si la Fille de joie est en jeu',
  'necromancien-dodo-fille': 'Après 09, premier réveil, si la Fille de joie est en jeu',
  'necromancien-dodo-succube': 'Après 09 quand la Succube s’est réveillée aussi (à la place de 38)',
  'necromancien-succube': 'Après 07, la première fois que la Succube se réveille aussi (ensuite : 08 seule)',
  'tavernier-suite': 'Après 17, premier réveil',
  'sorciere-suite': 'Après 19, premier réveil',
  'savant-fou-suite': 'Après 21, premier réveil',
  'corbeau-suite': 'Après 23, premier réveil',
  'aveugle-suite': 'Après 25, premier réveil',
  'vote-120': 'Vote : il reste 2 minutes',
  'vote-60': 'Vote : il reste 1 minute',
  'vote-30': 'Vote : il reste 30 secondes',
  'second-vote': 'Partie sans Maire, égalité : le village vote une seconde fois entre les ex aequo (fichier « second vote »)',
};

// Versions réservées à la suite de la partie : fichier -> première nuit où il peut être joué (Ben, 29/12).
const PREMIERE_NUIT = { 'voix/07c.mp3': 3 };
export const versionsPermises = (urls, nuit) => (urls || []).filter((u) => nuit >= (PREMIERE_NUIT[u] || 0));

// Comparaison tolérante (apostrophes, ponctuation, majuscules).
export function normaliser(texte) {
  return String(texte).toLowerCase().replace(/[’']/g, "'").replace(/[^a-zàâäçéèêëîïôöùûüÿœ' ]+/gi, ' ').replace(/\s+/g, ' ').trim();
}
