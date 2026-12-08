// controllers/etablissementController.js
// Habillage des établissements (marque blanche) : lecture publique, gestion par le super admin.
const path = require('path');
const { QueryTypes } = require('sequelize');
const { sequelize, Etablissement, Hopital, User, AdminHopital } = require('../models');
const { compteParEmail } = require('../services/cloisonnement');
const { envoyerInvitation, motDePasseProvisoire } = require('../services/invitations');
const stockage = require('../services/stockage');
const { resoudre, versPublic, urlLogo, urlIcone, PAR_DEFAUT, RESERVES } = require('../services/etablissements');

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

// GET /api/etablissements/:slug/icone?taille=512[&masque=1] — icône de l'écran d'accueil.
// Le logo tel quel s'affiche mal sur un téléphone : sa transparence devient noire et, s'il n'est
// pas carré, il est rogné. On le centre donc, entier, sur un carré blanc avec une marge
// (plus grande en « masque » : Android peut découper l'icône en cercle).
const TAILLES_ICONE = new Set([180, 192, 512]);
const icone = async (req, res) => {
  try {
    const e = await Etablissement.findOne({ where: { slug: req.params.slug, actif: true } });
    if (!e?.logo) return res.status(404).json({ message: 'Logo introuvable.' });
    const fichier = await stockage.lire('logos', e.logo);
    if (!fichier) return res.status(404).json({ message: 'Logo introuvable.' });
    const taille = TAILLES_ICONE.has(Number(req.query.taille)) ? Number(req.query.taille) : 512;
    const interieur = Math.round(taille * (req.query.masque ? 0.62 : 0.8));

    let sharp;
    try { sharp = require('sharp'); } catch { sharp = null; }
    if (!sharp) return res.redirect(urlLogo(e)); // outil d'image indisponible : le logo tel quel

    const source = fichier.chemin || fichier.contenu;
    let image;
    try {
      const logoReduit = await sharp(source)
        .resize(interieur, interieur, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
        .png()
        .toBuffer();
      image = await sharp({ create: { width: taille, height: taille, channels: 3, background: '#ffffff' } })
        .composite([{ input: logoReduit, gravity: 'center' }])
        .png()
        .toBuffer();
    } catch (err) {
      // Logo illisible par l'outil d'image : le téléphone reçoit le logo tel quel plutôt qu'aucune icône
      console.warn(`Icône de ${e.slug} : logo illisible (${err.message}), logo servi tel quel.`);
      return res.redirect(urlLogo(e));
    }
    res.set('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.set('Content-Security-Policy', "default-src 'none'");
    res.type('image/png').send(image);
  } catch (err) {
    console.error('Erreur icône établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /manifest.webmanifest — installation sur téléphone, au nom et au logo de l'établissement
const manifeste = async (req, res) => {
  try {
    const e = await resoudre(req);
    const nom = e?.nom || 'MedConnect';
    const icons = e?.logo
      ? [
        { src: urlIcone(e, '&taille=192'), sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: urlIcone(e, '&taille=512'), sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: urlIcone(e, '&taille=512&masque=1'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ]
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
      // Identifiant propre à chaque clinique en aperçu : le téléphone l'installe comme une
      // application distincte de MedConnect (sinon il les confond).
      id: `/${apercu}`,
      // En aperçu, départ sur /login : page envoyée par le serveur déjà au nom de la clinique
      start_url: apercu ? `/login${apercu}` : '/',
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

/** Chiffres de chaque établissement : hôpitaux, comptes par rôle, invitations en attente. */
const statistiques = async () => {
  const lignes = await sequelize.query(`
    SELECT e.id,
      (SELECT count(*) FROM hopitaux h WHERE h.etablissement_id = e.id)::int AS hopitaux,
      count(u.id) FILTER (WHERE u.role = 'patient')::int       AS patients,
      count(u.id) FILTER (WHERE u.role = 'donneur')::int       AS donneurs,
      count(u.id) FILTER (WHERE u.role = 'medecin')::int       AS medecins,
      count(u.id) FILTER (WHERE u.role = 'admin_hopital')::int AS admins,
      count(u.id) FILTER (WHERE u.email_verifie = false)::int  AS "enAttente"
    FROM etablissements e LEFT JOIN users u ON u.etablissement_id = e.id
    GROUP BY e.id`, { type: QueryTypes.SELECT });
  return new Map(lignes.map(({ id, ...stats }) => [id, stats]));
};

// GET /api/etablissements
const lister = async (req, res) => {
  try {
    const [liste, stats] = await Promise.all([Etablissement.findAll({ order: [['nom', 'ASC']] }), statistiques()]);
    res.json(liste.map((e) => ({ ...versAdmin(e), stats: stats.get(e.id) })));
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
    const desactivation = actif === false && e.actif;
    await e.update({
      ...(nom !== undefined && { nom }),
      ...(couleur !== undefined && { couleur: couleur || null }),
      ...(domaines !== undefined && { domaines }),
      ...(actif !== undefined && { actif }),
    });
    // Établissement désactivé (fin de contrat…) : tous ses comptes sont déconnectés sur-le-champ
    if (desactivation) await deconnecterEtablissement(e.id);
    res.json(versAdmin(e));
  } catch (err) {
    console.error('Erreur modification établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

/** Coupe toutes les sessions des comptes d'un établissement (jetons d'accès compris). */
const deconnecterEtablissement = (etablissementId) => sequelize.transaction(async (transaction) => {
  const opts = { replacements: { id: etablissementId }, transaction };
  await sequelize.query(`
    UPDATE refresh_tokens SET revoked_at = now(), revoked_reason = 'etablissement'
    WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE etablissement_id = :id)`, opts);
  await sequelize.query('UPDATE users SET token_version = token_version + 1 WHERE etablissement_id = :id', opts);
});

// GET /api/etablissements/:id — fiche : chiffres, hôpitaux et leurs administrateurs
const detail = async (req, res) => {
  try {
    const e = await Etablissement.findByPk(req.params.id);
    if (!e) return res.status(404).json({ message: 'Établissement introuvable.' });
    const hopitaux = await Hopital.findAll({
      where: { etablissement_id: e.id },
      include: [{
        model: AdminHopital, as: 'admins', required: false,
        include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'telephone', 'email_verifie'] }],
      }],
      order: [['nom', 'ASC']],
    });
    res.json({
      ...versAdmin(e),
      stats: (await statistiques()).get(e.id),
      hopitaux: hopitaux.map((h) => ({
        id: h.id, nom: h.nom, type: h.type, ville: h.ville, adresse: h.adresse, telephone: h.telephone,
        admins: (h.admins || []).filter((a) => a.user).map((a) => ({
          id: a.id, userId: a.user.id, nom: a.user.nom, email: a.user.email,
          telephone: a.user.telephone, actif: a.user.email_verifie !== false,
        })),
      })),
    });
  } catch (err) {
    console.error('Erreur fiche établissement:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// POST /api/etablissements/:id/hopitaux — { hopital: {nom, type?, ville?, telephone?, adresse?}, admin: {nom, email, telephone?} }
// Démarre un client en une fois : son hôpital et son administrateur, qui reçoit une invitation par email.
const ajouterHopital = async (req, res) => {
  try {
    const e = await Etablissement.findByPk(req.params.id);
    if (!e) return res.status(404).json({ message: 'Établissement introuvable.' });
    const { hopital, admin } = req.body;

    const resultat = await sequelize.transaction(async (transaction) => {
      if (await Hopital.count({ where: { etablissement_id: e.id, nom: hopital.nom }, transaction })) {
        return { refus: 'Un hôpital de ce nom existe déjà dans cet établissement.' };
      }
      if (await compteParEmail(admin.email, e.id, { transaction })) {
        return { refus: 'Un compte existe déjà avec cet email dans cet établissement.' };
      }
      const h = await Hopital.create({ ...hopital, etablissement_id: e.id }, { transaction });
      const user = await User.create({
        nom: admin.nom, email: admin.email, telephone: admin.telephone || '—', role: 'admin_hopital',
        etablissement_id: e.id, password: motDePasseProvisoire(), email_verifie: false,
      }, { transaction });
      await AdminHopital.create({ user_id: user.id, hopital_id: h.id, hopital_nom: h.nom }, { transaction });
      return { h, user };
    });
    if (resultat.refus) return res.status(409).json({ message: resultat.refus });

    envoyerInvitation(resultat.user, { hopital: resultat.h.nom });
    res.status(201).json({
      message: `« ${resultat.h.nom} » créé. Invitation envoyée à ${resultat.user.email}.`,
      hopital: { id: resultat.h.id, nom: resultat.h.nom },
    });
  } catch (err) {
    console.error('Erreur ajout hôpital:', err);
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

module.exports = { courant, logo, icone, manifeste, lister, detail, creer, modifier, ajouterHopital, envoyerLogo, deconnecterEtablissement };
