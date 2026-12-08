// services/etablissements.js — quel établissement habille la page demandée ?
//
// L'adresse web choisit l'HABILLAGE (nom, logo, couleur), jamais l'accès aux données :
// les données d'un utilisateur dépendent de son compte, pas de l'adresse utilisée.
//
// Dans l'ordre :
//   1. un domaine propre à l'établissement (ex. rdv.clinique-sahel.sn) ;
//   2. un sous-domaine du domaine principal : <slug>.<DOMAINE_PRINCIPAL> (ex. sahel.medconnect.sn) ;
//   3. ?etablissement=<slug> ou en-tête X-Etablissement (aperçu et essais, tant qu'il n'y a pas de domaine) ;
//   4. sinon l'établissement par défaut, « medconnect ».
const { Op } = require('sequelize');
const Etablissement = require('../models/Etablissement');

const PAR_DEFAUT = 'medconnect';
// Sous-domaines qui ne désignent jamais un établissement
const RESERVES = new Set(['www', 'admin', 'api', 'app', 'mail', 'medconnect']);

const normaliserHote = (hote) => String(hote || '').toLowerCase().split(':')[0].replace(/\.$/, '');

/** Le slug déduit du sous-domaine, ou null. */
const slugDuSousDomaine = (hote) => {
  const principal = normaliserHote(process.env.DOMAINE_PRINCIPAL);
  if (!principal || !hote.endsWith(`.${principal}`)) return null;
  const sous = hote.slice(0, -(principal.length + 1));
  return sous && !sous.includes('.') && !RESERVES.has(sous) ? sous : null;
};

const actif = (where) => Etablissement.findOne({ where: { ...where, actif: true } });

/** Établissement à afficher pour cette requête (jamais null tant que « medconnect » existe). */
const resoudre = async (req) => {
  const hote = normaliserHote(req.hostname || req.headers.host);
  if (hote) {
    const parDomaine = await actif({ domaines: { [Op.contains]: [hote] } });
    if (parDomaine) return parDomaine;
    const slug = slugDuSousDomaine(hote);
    if (slug) {
      const parSlug = await actif({ slug });
      if (parSlug) return parSlug;
    }
  }
  // Aperçu (?etablissement=… ou en-tête X-Etablissement, envoyé par le site en mode aperçu)
  const brut = typeof req.query?.etablissement === 'string' ? req.query.etablissement
    : (typeof req.get === 'function' ? req.get('x-etablissement') : req.headers?.['x-etablissement']);
  const demande = typeof brut === 'string' ? brut.trim().toLowerCase().slice(0, 40) : '';
  if (demande) {
    const parApercu = await actif({ slug: demande });
    if (parApercu) return parApercu;
  }
  return actif({ slug: PAR_DEFAUT });
};

/** Adresse publique du logo (null = logo MedConnect). Le paramètre v force le rafraîchissement. */
const urlLogo = (e) =>
  e.logo ? `/api/etablissements/${e.slug}/logo?v=${new Date(e.updated_at).getTime()}` : null;

// Icône carrée sur fond blanc pour l'écran d'accueil du téléphone (fabriquée à partir du logo)
const urlIcone = (e, params = '') =>
  e.logo ? `/api/etablissements/${e.slug}/icone?v=${new Date(e.updated_at).getTime()}${params}` : null;

/** Ce que le navigateur reçoit : uniquement l'habillage, rien de confidentiel. */
const versPublic = (e) => ({
  slug: e.slug,
  nom: e.nom,
  couleur: e.couleur || null,
  logo: urlLogo(e),
  icone: urlIcone(e, '&taille=180'),
  marqueMedConnect: e.slug === PAR_DEFAUT,
});

/**
 * Lien vers une page du site de l'établissement (liens des emails : invitation, mot de passe…).
 * La connexion cherche le compte dans l'établissement de l'adresse : un lien doit donc ramener
 * la personne sur le site de SON établissement.
 *   1. son propre domaine ; 2. <slug>.<DOMAINE_PRINCIPAL> ; 3. adresse du site + ?etablissement=<slug>.
 */
const lienSite = (e, chemin, params = {}) => {
  const base = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, '');
  const principal = normaliserHote(process.env.DOMAINE_PRINCIPAL);
  const query = new URLSearchParams(params);
  let racine = base;
  if (e && e.slug !== PAR_DEFAUT) {
    if (e.domaines?.length) racine = `https://${e.domaines[0]}`;
    else if (principal) racine = `https://${e.slug}.${principal}`;
    else query.set('etablissement', e.slug);
  }
  const q = query.toString();
  return `${racine}${chemin}${q ? `?${q}` : ''}`;
};

module.exports = { resoudre, versPublic, urlLogo, urlIcone, lienSite, PAR_DEFAUT, RESERVES, slugDuSousDomaine, normaliserHote };
