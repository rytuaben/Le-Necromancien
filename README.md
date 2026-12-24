# L'éveil du Nécromancien

Application « maître du jeu » pour **L'éveil du Nécromancien**, un jeu de société d'ambiance inspiré du Loup-Garou, créé par Benjamin Grolaux.

L'app remplace le MJ : chaque joueur rejoint la partie avec son propre téléphone, reçoit sa carte en secret, et l'app gère le reste.

## Jouer

1. Un joueur ouvre l'app, entre son prénom et touche **Créer une partie**. Son téléphone devient l'hôte : il doit rester allumé.
2. Les autres scannent le QR code affiché, ou ouvrent l'app et tapent le code de 4 lettres.
3. L'hôte choisit les cartes en jeu (ou touche **Proposer une composition**), puis **Distribuer les cartes**.
4. Chacun garde le doigt appuyé sur sa carte pour la voir, à l'abri des regards.

## État du prototype

- [x] Salon : création de partie, code et QR code, connexion et reconnexion des joueurs
- [x] Choix des rôles et distribution secrète des cartes
- [ ] Déroulement de la nuit avec voix du narrateur, annonces du matin, votes, victoire
- [ ] Réglages de l'hôte pour l'équilibrage (Garde, révélation de l'état…)

## Technique

- Site statique, sans étape de compilation : HTML, CSS et modules JavaScript.
- Le téléphone de l'hôte tient la partie. Les messages passent par un relais public MQTT ([broker.emqx.io](https://www.emqx.com/en/mqtt/public-mqtt5-broker)), ce qui fonctionne sur n'importe quel réseau, et sont **chiffrés de bout en bout** (ECDH + AES-GCM) : le relais ne peut pas lire les rôles.
- Tests de la logique : `npm test` (Node 20 ou plus).
- Tests en local avec un relais privé : ajouter `?relais=ws://localhost:8888` à l'adresse.

## Licences

- **Code** : licence MIT, voir [LICENSE](LICENSE).
- **Illustrations** (dossiers `cartes/` et `jetons/`) : © Benjamin Grolaux, sous licence [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.fr), voir [cartes/LICENSE.md](cartes/LICENSE.md). Réutilisation permise à des fins non commerciales, en citant l'auteur.
- Bibliothèques incluses dans `vendor/` : MQTT.js (MIT) et qrcode-generator de Kazuhiko Arase (MIT).
