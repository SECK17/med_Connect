// controllers/etablissementController.js
// Habillage des établissements (marque blanche) : lecture publique, gestion par le super admin.
const path = require('path');
const Etablissement = require('../models/Etablissement');
const stockage = require('../services/stockage');
const { resoudre, versPublic, urlLogo, PAR_DEFAUT, RESERVES } = require('../services/etablissements');

const COULEUR_DEFAUT = '#1d4ed8';

// GET /api/etablissements/courant — habillage de la page (public, sans connexion)
const courant = async (req, res) => {
  try {
    const e = await resoudre(req);
    if (!e) return res.status(404).json({ message: 'Aucun établissement configuré.' });
    res.set('Cache-Control', 'no-cache');
    res.json(versPublic(e));
  } catch (err) {
    console.error('Erreur établissement courant:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/etablissements/:slug/logo — logo (public : affiché avant la connexion)
const logo = async (req, res) => {
  try {
    const e = await Etablissement.findOne({ where: { slug: req.params.slug, actif: true } });
    if (!e?.logo) return res.status(404).json({ message: 'Logo introuvable.' });
    const fichier = await stockage.lire('logos', e.logo);
    if (!fichier) return res.status(404).json({ message: 'Logo introuvable.' });
    // L'adresse change à chaque nouveau logo (?v=…) : on peut garder l'image en cache longtemps
    res.set('Cache-Control', 'public, max-age=86400');
    res.set('Content-Security-Policy', "default-src 'none'");
    if (fichier.chemin) return res.sendFile(fichier.chemin);
    res.type(path.extname(e.logo)).send(fichier.contenu);
  } catch (err) {
    console.error('Erreur logo établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /manifest.webmanifest — installation sur téléphone, au nom et au logo de l'établissement
const manifeste = async (req, res) => {
  try {
    const e = await resoudre(req);
    const nom = e?.nom || 'MedConnect';
    const lien = urlLogo(e || {});
    const typeLogo = e?.logo && /\.jpe?g$/i.test(e.logo) ? 'image/jpeg' : e?.logo && /\.webp$/i.test(e.logo) ? 'image/webp' : 'image/png';
    const icons = lien
      ? [{ src: lien, sizes: '512x512', type: typeLogo, purpose: 'any' }]
      : [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ];
    const apercu = e && e.slug !== PAR_DEFAUT && req.query.etablissement ? `?etablissement=${e.slug}` : '';
    res.set('Cache-Control', 'no-cache');
    res.type('application/manifest+json').send(JSON.stringify({
      name: nom,
      short_name: nom.length <= 15 ? nom : nom.slice(0, 15).trim(),
      description: e?.slug === PAR_DEFAUT || !e
        ? 'Votre santé, connectée : rendez-vous, dossier médical, messagerie et don de sang.'
        : `${nom} : rendez-vous, dossier médical et messagerie.`,
      lang: 'fr',
      id: '/',
      start_url: `/${apercu}`,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#ffffff',
      theme_color: e?.couleur || COULEUR_DEFAUT,
      categories: ['medical', 'health'],
      icons,
    }));
  } catch (err) {
    console.error('Erreur manifeste:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// ── Super admin ─────────────────────────────────────────────

const versAdmin = (e) => ({
  id: e.id, slug: e.slug, nom: e.nom, couleur: e.couleur, logo: urlLogo(e),
  domaines: e.domaines, actif: e.actif, parDefaut: e.slug === PAR_DEFAUT,
  created_at: e.created_at, updated_at: e.updated_at,
});

// GET /api/etablissements
const lister = async (req, res) => {
  try {
    const liste = await Etablissement.findAll({ order: [['nom', 'ASC']] });
    res.json(liste.map(versAdmin));
  } catch (err) {
    console.error('Erreur liste établissements:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

/** Un domaine ne peut appartenir qu'à un seul établissement. Renvoie le domaine en conflit ou null. */
const domaineDejaPris = async (domaines, idExclu) => {
  if (!domaines?.length) return null;
  const autres = await Etablissement.findAll();
  for (const e of autres) {
    if (e.id === idExclu) continue;
    const commun = domaines.find((d) => e.domaines.includes(d));
    if (commun) return commun;
  }
  return null;
};

// POST /api/etablissements — { nom, slug, couleur?, domaines? }
const creer = async (req, res) => {
  try {
    const { nom, slug, couleur, domaines = [] } = req.body;
    if (RESERVES.has(slug)) return res.status(400).json({ message: `« ${slug} » est réservé, choisissez un autre identifiant.` });
    if (await Etablissement.count({ where: { slug } })) {
      return res.status(400).json({ message: 'Cet identifiant est déjà utilisé.' });
    }
    const conflit = await domaineDejaPris(domaines);
    if (conflit) return res.status(400).json({ message: `Le domaine ${conflit} est déjà utilisé par un autre établissement.` });
    const e = await Etablissement.create({ nom, slug, couleur: couleur || null, domaines });
    res.status(201).json(versAdmin(e));
  } catch (err) {
    console.error('Erreur création établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// PATCH /api/etablissements/:id — { nom?, couleur?, domaines?, actif? } (l'identifiant ne change pas)
const modifier = async (req, res) => {
  try {
    const e = await Etablissement.findByPk(req.params.id);
    if (!e) return res.status(404).json({ message: 'Établissement introuvable.' });
    const { nom, couleur, domaines, actif } = req.body;
    if (actif === false && e.slug === PAR_DEFAUT) {
      return res.status(400).json({ message: "L'établissement MedConnect par défaut ne peut pas être désactivé." });
    }
    if (domaines) {
      const conflit = await domaineDejaPris(domaines, e.id);
      if (conflit) return res.status(400).json({ message: `Le domaine ${conflit} est déjà utilisé par un autre établissement.` });
    }
    await e.update({
      ...(nom !== undefined && { nom }),
      ...(couleur !== undefined && { couleur: couleur || null }),
      ...(domaines !== undefined && { domaines }),
      ...(actif !== undefined && { actif }),
    });
    res.json(versAdmin(e));
  } catch (err) {
    console.error('Erreur modification établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// Vérifie le contenu réel du fichier (et pas seulement son nom) : PNG, JPEG ou WebP
const formatImage = (buf) => {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  return null;
};

// POST /api/etablissements/:id/logo — fichier « logo » (PNG, JPEG ou WebP, carré conseillé, 1 Mo max)
const envoyerLogo = async (req, res) => {
  try {
    const e = await Etablissement.findByPk(req.params.id);
    if (!e) return res.status(404).json({ message: 'Établissement introuvable.' });
    if (!req.file) return res.status(400).json({ message: 'Aucun fichier envoyé.' });
    const ext = formatImage(req.file.buffer);
    if (!ext) return res.status(400).json({ message: 'Le logo doit être une image PNG, JPEG ou WebP.' });
    const nomFichier = `${e.slug}-${Date.now()}${ext}`;
    await stockage.enregistrer('logos', nomFichier, req.file.buffer, req.file.mimetype);
    const ancien = e.logo;
    await e.update({ logo: nomFichier });
    if (ancien) stockage.supprimer('logos', ancien).catch(() => {});
    res.json(versAdmin(e));
  } catch (err) {
    console.error('Erreur logo établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

module.exports = { courant, logo, manifeste, lister, creer, modifier, envoyerLogo };
