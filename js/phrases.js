// Phrases fixes du narrateur, que Ben peut enregistrer avec sa propre voix.
// Chaque enregistrement s'appelle voix/<numéro>.mp3 ; sans enregistrement, la synthèse vocale prend le relais.
// Les phrases qui contiennent un prénom restent toujours en synthèse vocale.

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
  ['41', 'Il emporte quelqu’un avec lui dans la tombe.'],
  ['42', 'Elle emporte quelqu’un avec elle dans la tombe.'],
];

// Comparaison tolérante (apostrophes, ponctuation, majuscules).
export function normaliser(texte) {
  return String(texte).toLowerCase().replace(/[’']/g, "'").replace(/[^a-zàâäçéèêëîïôöùûüÿœ' ]+/gi, ' ').replace(/\s+/g, ' ').trim();
}
