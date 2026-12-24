// Chiffrement de bout en bout entre l'hôte et chaque joueur (WebCrypto).
// Le relais ne voit passer que des messages illisibles : chaque paire hôte-joueur
// partage une clé AES-GCM dérivée par ECDH (courbe P-256).

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

function versB64(buffer) {
  let s = '';
  for (const b of new Uint8Array(buffer)) s += String.fromCharCode(b);
  return btoa(s);
}

function depuisB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// Clé publique sous forme de texte compact « x.y », facile à comparer et à transmettre.
function publiqueEnTexte(jwk) {
  return `${jwk.x}.${jwk.y}`;
}

function texteEnPublique(texte) {
  const [x, y] = String(texte).split('.');
  return { kty: 'EC', crv: 'P-256', x, y, ext: true };
}

// Nouvelle paire de clés, exportée pour pouvoir être gardée en mémoire locale.
export async function nouvellePaire() {
  const k = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
  const pub = await crypto.subtle.exportKey('jwk', k.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', k.privateKey);
  return { pub: publiqueEnTexte(pub), priv };
}

export async function importerPrivee(privJwk) {
  return crypto.subtle.importKey('jwk', privJwk, ECDH, false, ['deriveKey']);
}

// Clé partagée entre ma clé privée et la clé publique de l'autre.
export async function cleCommune(maPrivee, saPubliqueTexte) {
  const pub = await crypto.subtle.importKey('jwk', texteEnPublique(saPubliqueTexte), ECDH, false, []);
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: pub },
    maPrivee,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function chiffrer(cle, objet) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clair = new TextEncoder().encode(JSON.stringify(objet));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, clair);
  return { iv: versB64(iv), ct: versB64(ct) };
}

// Renvoie l'objet, ou lève une erreur si le message a été altéré ou ne nous est pas destiné.
export async function dechiffrer(cle, { iv, ct }) {
  const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: depuisB64(iv) }, cle, depuisB64(ct));
  return JSON.parse(new TextDecoder().decode(clair));
}
