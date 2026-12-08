// services/pageEtablissement.js — page du site déjà habillée aux couleurs d'une clinique.
//
// Le site (index.html) est le même pour tous : c'est le navigateur qui y met ensuite le nom et le
// logo de la clinique. Mais certains téléphones prennent l'icône et le nom de l'écran d'accueil
// dans la page telle qu'elle arrive, avant ce changement : on y voyait MedConnect.
// Pour l'aperçu d'une clinique (?etablissement=…), le serveur envoie donc la page avec, dès le
// départ, son nom, son logo, son icône d'écran d'accueil et son manifeste d'installation.
const fs = require('fs');
const path = require('path');
const { urlLogo, urlIcone } = require('./etablissements');

const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Remplace dans index.html ce qui désigne MedConnect par la clinique. */
function habiller(html, e) {
  const nom = echapper(e.nom);
  const logo = echapper(urlLogo(e) || '/favicon.svg');
  const icone = echapper(urlIcone(e, '&taille=180') || '/apple-touch-icon.png');
  const manifeste = `/manifest.webmanifest?etablissement=${encodeURIComponent(e.slug)}`;
  let h = html
    .replace(/<title>[^<]*<\/title>/, `<title>${nom}</title>`)
    .replace(/<link rel="icon"[^>]*>\s*/g, '')
    .replace(/<link rel="apple-touch-icon"[^>]*>/, `<link rel="icon" href="${logo}" />\n    <link rel="apple-touch-icon" href="${icone}" />`)
    .replace(/<link rel="manifest"[^>]*>/, `<link rel="manifest" href="${manifeste}" />`)
    .replace(/<meta name="apple-mobile-web-app-title"[^>]*>/, `<meta name="apple-mobile-web-app-title" content="${nom}" />`);
  if (e.couleur) h = h.replace(/<meta name="theme-color"[^>]*>/, `<meta name="theme-color" content="${echapper(e.couleur)}" />`);
  return h;
}

// index.html du site : à côté (déploiement Vercel), sinon demandé au site en ligne
let enCache = null;
async function pageDuSite() {
  if (enCache) return enCache;
  const fichier = path.join(__dirname, '../../../frontend/dist/index.html');
  try {
    enCache = fs.readFileSync(fichier, 'utf8');
    return enCache;
  } catch { /* pas dans le paquet : on le demande au site */ }
  const origine = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null;
  if (!origine) return null;
  const res = await fetch(`${origine}/index.html`);
  if (!res.ok) return null;
  enCache = await res.text();
  return enCache;
}

module.exports = { habiller, pageDuSite };
