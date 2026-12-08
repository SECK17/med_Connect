// routes/etablissementRoutes.js — établissements clients (marque blanche)
const express = require('express');
const multer = require('multer');
const { authenticate, authorize } = require('../middleware/authenticate');
const { valider, verifierParamId } = require('../validation');
const S = require('../validation/schemas');
const { courant, logo, icone, lister, detail, creer, modifier, ajouterHopital, envoyerLogo } = require('../controllers/etablissementController');

const router = express.Router();
router.param('id', verifierParamId);

// Logo reçu en mémoire (1 Mo max), vérifié puis confié au stockage par le contrôleur
const uploadLogo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
  fileFilter: (_req, file, cb) => (/^image\/(png|jpeg|webp)$/.test(file.mimetype)
    ? cb(null, true)
    : cb(new Error('Format non supporté. Utilisez PNG, JPEG ou WebP.'), false)),
});

// ── Public (avant connexion) ──
// GET /api/etablissements/courant — nom, logo et couleur de l'établissement de cette adresse
router.get('/courant', courant);
// GET /api/etablissements/:slug/logo — l'image du logo
router.get('/:slug/logo', valider({ params: S.etablissement.slug }), logo);
// GET /api/etablissements/:slug/icone — icône carrée sur fond blanc (écran d'accueil du téléphone)
router.get('/:slug/icone', valider({ params: S.etablissement.slug }), icone);

// ── Super admin ──
router.get('/', authenticate, authorize('admin'), lister);
router.post('/', authenticate, authorize('admin'), valider({ body: S.etablissement.creer }), creer);
router.get('/:id', authenticate, authorize('admin'), detail);
router.post('/:id/hopitaux', authenticate, authorize('admin'), valider({ body: S.etablissement.ajouterHopital }), ajouterHopital);
router.patch('/:id', authenticate, authorize('admin'), valider({ body: S.etablissement.modifier }), modifier);
router.post('/:id/logo', authenticate, authorize('admin'), uploadLogo.single('logo'), envoyerLogo);

module.exports = router;
