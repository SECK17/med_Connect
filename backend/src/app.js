// src/app.js — l'application Express, sans démarrage de serveur.
// Utilisée par server.js (serveur classique : développement, Docker) et par api/index.js
// à la racine du dépôt (fonction Vercel). Ne fait aucun travail au chargement
// (ni connexion, ni migration) : chaque requête ouvre sa connexion au besoin.
require('dotenv').config({ quiet: true });
const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const cookieParser = require('cookie-parser');

require('./models/index'); // enregistre les modèles et leurs relations
const { sequelize } = require('./config/db');
const { rateLimit } = require('./middleware/limiteur');
const { FICHIER_MAX_MO } = require('./middleware/upload');

// Origines autorisées (CLIENT_URL peut contenir plusieurs URLs séparées par des virgules).
// Sur Vercel, le site et l'API ont la même adresse : CORS n'intervient pas.
const ALLOWED_ORIGINS = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map(o => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const corsOptions = {
  origin: ALLOWED_ORIGINS,
  credentials: true,
  // Rend les en-têtes de pagination lisibles par le frontend
  exposedHeaders: ['X-Total-Count', 'X-Page', 'X-Limit', 'X-Total-Pages', 'X-Has-More'],
};

// Nombre max de requêtes /api/auth par IP et par 15 min (configurable, 10 par défaut)
const AUTH_RATE_LIMIT = parseInt(process.env.AUTH_RATE_LIMIT, 10) || 10;

const app = express();

// Derrière un proxy (nginx dans Docker, Vercel) : sans cela, req.ip serait l'IP du proxy pour
// tout le monde, et la limite anti brute-force bloquerait tous les utilisateurs à la fois.
// TRUST_PROXY = nombre de proxys de confiance (ex. 1), true/false, ou liste d'IP / sous-réseaux.
// À ne définir QUE si l'API n'est joignable qu'à travers ce proxy. Sur Vercel : 1 par défaut.
const lireTrustProxy = (v) => {
  if (v === undefined || v === '') return process.env.VERCEL ? 1 : false;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return /^\d+$/.test(v) ? parseInt(v, 10) : v;
};
app.set('trust proxy', lireTrustProxy(process.env.TRUST_PROXY));

// Middleware
// crossOriginResourcePolicy: le frontend (autre origine) doit pouvoir afficher les images servies.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));

// Santé du service (Docker, supervision) : répond 200 si l'API et la base répondent
app.get('/api/health', async (req, res) => {
  try {
    await sequelize.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'erreur', message: 'Base de données injoignable.' });
  }
});

// Fichiers médicaux : accès authentifié et contrôlé (plus de dossier public)
app.use('/uploads', require('./routes/fileRoutes'));

// ──────────────────────────
// Routes
// ──────────────────────────
// Max AUTH_RATE_LIMIT tentatives par 15 min par IP (anti brute-force)
// Le renouvellement de session (/refresh, /logout) a sa propre limite, plus large :
// chaque onglet ouvert se rafraîchit toutes les ~14 min et ne doit pas consommer
// le quota des tentatives de connexion.
const authLimiter    = rateLimit(AUTH_RATE_LIMIT, 15 * 60 * 1000, 'auth');
const sessionLimiter = rateLimit(AUTH_RATE_LIMIT * 6, 15 * 60 * 1000, 'session');
const SESSION_PATHS  = new Set(['/refresh', '/logout']);
app.use('/api/auth', (req, res, next) =>
  (SESSION_PATHS.has(req.path) ? sessionLimiter : authLimiter)(req, res, next), require('./routes/authRoutes'));
app.use('/api/users',            require('./routes/userRoutes'));
app.use('/api/rendezvous',       require('./routes/rendezvousRoutes'));
app.use('/api/medecins',         require('./routes/medecinRoutes'));
app.use('/api/patients',         require('./routes/patientRoutes'));
app.use('/api/donneur',          require('./routes/donneurRoutes'));
app.use('/api/hopitaux',         require('./routes/hopitalRoutes'));
app.use('/api/ordonnances',      require('./routes/ordonnanceRoutes'));
app.use('/api/analyses',         require('./routes/analyseRoutes'));
app.use('/api/consultations',    require('./routes/consultationRoutes'));
app.use('/api/partages',         require('./routes/partageRoutes'));
app.use('/api/admin-hopital',    require('./routes/adminHopitalRoutes'));
app.use('/api/alertes-sang',     require('./routes/alerteSangRoutes'));
app.use('/api/demandes-hopital', require('./routes/demandeHopitalRoutes'));
app.use('/api/messages',         require('./routes/messageRoutes'));
app.use('/api/push',             require('./routes/pushRoutes'));
app.use('/api/evaluations',      require('./routes/evaluationRoutes'));
app.use('/api/journal',          require('./routes/journalRoutes'));
app.use('/api/etablissements',   require('./routes/etablissementRoutes'));
app.use('/api/public',           require('./routes/publicRoutes'));
// Manifeste d'installation sur téléphone : nom et logo de l'établissement de cette adresse
app.get('/manifest.webmanifest', require('./controllers/etablissementController').manifeste);
// Tâche quotidienne (Vercel Cron) : nettoyage des sessions, du journal et des compteurs
app.use('/api/taches',           require('./routes/tacheRoutes'));

// Pages du site en aperçu d'une clinique (?etablissement=…) : envoyées déjà habillées à son nom
// et à son logo, pour que le téléphone installe l'application avec la bonne icône
// (vercel.json n'envoie ici que les pages qui ont ce paramètre).
app.use(async (req, res, next) => {
  if (req.method !== 'GET' || !req.query.etablissement || req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
  try {
    const { resoudre, PAR_DEFAUT } = require('./services/etablissements');
    const { habiller, pageDuSite } = require('./services/pageEtablissement');
    const html = await pageDuSite();
    if (!html) return next();
    const e = await resoudre(req);
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(e && e.slug !== PAR_DEFAUT ? habiller(html, e) : html);
  } catch (err) {
    next(err);
  }
});

app.get('/', (req, res) => {
  res.json({ message: 'Serveur MedConnect opérationnel ✓' });
});

// Gestion des erreurs 404
app.use((req, res) => {
  res.status(404).json({ message: 'Route non trouvée.' });
});

// Gestionnaire d'erreurs global (Multer, JSON invalide, erreurs non gérées)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.name === 'MulterError') {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? (err.field === 'logo' ? 'Logo trop volumineux (1 Mo maximum).' : `Fichier trop volumineux (${FICHIER_MAX_MO} Mo maximum).`)
      : `Erreur d'upload : ${err.message}`;
    return res.status(400).json({ message });
  }
  if (err.message && err.message.startsWith('Format non supporté')) {
    return res.status(400).json({ message: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'JSON invalide.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Requête trop volumineuse.' });
  }
  console.error('Erreur non gérée:', err);
  res.status(err.status || 500).json({ message: 'Erreur serveur.' });
});

module.exports = { app, rateLimit };
