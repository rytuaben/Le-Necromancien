// Livret des règles et des rôles (Ben, 26/12) : ouvert avant la partie, pendant la journée,
// et à tout moment pour les morts. Il vit hors du rendu de l'app pour ne jamais être redessiné.

import { ROLES, imageRole } from './roles.js?v=0.11.29';
import { modeLeger, legerAuto, choisirLeger } from './leger.js?v=0.11.29';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const REGLES = `
  <h3>Le but</h3>
  <p>Un Nécromancien se cache parmi les villageois. Chaque nuit, il infecte quelqu'un. Les infectés jouent pour lui, souvent sans que les autres le sachent.</p>
  <p>Dès le début, un joueur pris au hasard est déjà infecté (jamais la Fille de joie, l'Ermite ni la Sorcière). Il le découvre la première nuit, en regardant son état.</p>
  <ul>
    <li><strong>Le Nécromancien gagne</strong> quand tous les joueurs encore en vie sont infectés.</li>
    <li><strong>Le village gagne</strong> quand le Nécromancien est mort et que personne ne peut reprendre son pouvoir.</li>
  </ul>

  <h3>Les états</h3>
  <div class="livret-etats">
    <span><img src="jetons/etat-sain.webp" alt=""> <strong>Sain</strong> : tu joues pour le village.</span>
    <span><img src="jetons/etat-infecte.webp" alt=""> <strong>Infecté</strong> : tu joues pour le Nécromancien.</span>
    <span><img src="jetons/ermite-folie.webp" alt=""> <strong>Folie</strong> : l'Ermite infecté devient fou.</span>
  </div>
  <p>Ton état peut changer en cours de partie : infection, soin, potions… Il est caché : seul ton téléphone te le montre, la nuit.</p>
  <p>Les rôles <strong>démoniaques</strong> (Nécromancien, Succube) sont insensibles aux soins. L'Ermite, <strong>angélique</strong>, ne peut pas être infecté : il entre en folie à la place. Les rôles <strong>double face</strong> ont un pouvoir différent selon qu'ils sont sains ou infectés.</p>

  <h3>La nuit</h3>
  <p>Tout le monde ferme les yeux. La voix du narrateur, sur le téléphone de l'hôte, appelle les rôles un par un. Les téléphones des joueurs restent silencieux.</p>
  <p>L'<strong>œil</strong> sur ton écran te guide : ouvert, tu peux ouvrir les yeux ; fermé, garde-les fermés. Sa couleur te rappelle ton état.</p>
  <p>Ordre des réveils : Garde, Tavernier, Nécromancien, Ermite en folie, puis tout le monde regarde son état et les infectés se réveillent. Viennent ensuite la Sorcière, le Savant Fou (dès la deuxième nuit), un second réveil des infectés si besoin, l'Aveugle et enfin le Corbeau.</p>
  <p>Quand les infectés se réveillent, ils se découvrent autour de la table, en silence. Le Nécromancien peut garder les yeux fermés pour cacher son identité.</p>

  <h3>Le jour</h3>
  <ul>
    <li>Le narrateur annonce les morts de la nuit. Leur carte est retournée, et leur jeton d'état aussi.</li>
    <li>Le premier jour, le village élit son <strong>Maire</strong>. En cas d'égalité au vote, c'est lui qui tranche. Si l'hôte a désactivé le Maire, une égalité mène à un second vote rapide entre les ex aequo ; une nouvelle égalité, et personne n'est condamné.</li>
    <li>Le village <strong>débat</strong>, puis vote sur les téléphones. Tu peux changer ton vote jusqu'à la fin du temps, ou voter blanc.</li>
    <li>Le joueur qui a le plus de votes est condamné. Le vote du Corbeau compte en plus. Si le vote blanc l'emporte, personne ne meurt.</li>
    <li>Avant que la carte du condamné soit retournée, la Servante peut se dévoiler et prendre sa place.</li>
  </ul>

  <h3>Les morts</h3>
  <p>Un joueur mort ne parle plus et ne vote plus. Il peut suivre la partie sur son téléphone et consulter ce livret à tout moment.</p>
`;

function rolesHTML() {
  return ROLES.map((r) => `
    <div class="livret-role">
      <img src="${imageRole(r.id)}" alt="" loading="lazy">
      <div>
        <strong>${esc(r.nom)}${r.nomInfecte ? ` / ${esc(r.nomInfecte)}` : ''}</strong>
        <span class="livret-classe">${esc(r.classe)}</span>
        <p>${esc(r.pouvoir)}</p>
      </div>
    </div>`).join('');
}

let $bouton = null;
let $livret = null;
let permis = () => true;

function ouvrir(onglet = 'regles') {
  if (!$livret) {
    $livret = document.createElement('div');
    $livret.className = 'livret';
    $livret.innerHTML = `
      <div class="livret-panneau" role="dialog" aria-label="Livret des règles">
        <div class="livret-tete">
          <h2>Livret</h2>
          <button class="livret-fermer" aria-label="Fermer">✕</button>
        </div>
        <label class="livret-leger"><input type="checkbox" data-leger>
          <span><strong>Mode léger</strong> : jetons à plat et moins d’effets, pour les téléphones qui saccadent.<span data-leger-auto hidden> Activé automatiquement sur ce téléphone.</span></span></label>
        <div class="livret-onglets">
          <button data-onglet="regles">Règles</button>
          <button data-onglet="roles">Rôles</button>
        </div>
        <div class="livret-corps" data-corps="regles">${REGLES}</div>
        <div class="livret-corps" data-corps="roles">${rolesHTML()}</div>
      </div>`;
    $livret.addEventListener('click', (e) => {
      if (e.target === $livret || e.target.closest('.livret-fermer')) fermer();
      const o = e.target.closest('[data-onglet]');
      if (o) choisirOnglet(o.dataset.onglet);
    });
    $livret.querySelector('[data-leger]').addEventListener('change', (e) => choisirLeger(e.target.checked));
    document.body.appendChild($livret);
  }
  $livret.querySelector('[data-leger]').checked = modeLeger();
  $livret.querySelector('[data-leger-auto]').hidden = !legerAuto();
  choisirOnglet(onglet);
  $livret.classList.add('ouvert');
}

function choisirOnglet(onglet) {
  for (const b of $livret.querySelectorAll('[data-onglet]')) b.classList.toggle('actif', b.dataset.onglet === onglet);
  for (const c of $livret.querySelectorAll('[data-corps]')) c.hidden = c.dataset.corps !== onglet;
}

function fermer() {
  $livret?.classList.remove('ouvert');
}

// `estPermis()` dit si le livret est accessible maintenant (avant la partie, le jour, ou mort).
export function installerLivret(estPermis) {
  permis = estPermis;
  $bouton = document.createElement('button');
  $bouton.className = 'bouton-livret';
  $bouton.setAttribute('aria-label', 'Livret des règles');
  $bouton.innerHTML = '<span aria-hidden="true">📖</span>';
  $bouton.addEventListener('click', () => ouvrir());
  document.body.appendChild($bouton);
  majLivret();
}

// Appelé après chaque rendu : à la tombée de la nuit, le livret se ferme et le bouton disparaît.
export function majLivret() {
  if (!$bouton) return;
  const ok = permis();
  $bouton.hidden = !ok;
  if (!ok) fermer();
}
