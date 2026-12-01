// server.js — serveur classique (développement, Docker) : npm start / npm run dev.
// Sur Vercel, c'est api/index.js (à la racine du dépôt) qui sert la même application,
// et les migrations sont faites au déploiement (scripts/deployer.js).
require('dotenv').config({ quiet: true });
const http = require('http');

const { app, rateLimit } = require('./src/app');
const { connectDB } = require('./src/config/db');
const { verifierSecrets } = require('./src/config/verifierSecrets');
const { migrer, etat: etatMigrations } = require('./src/db/migrations');
const { verifierSchema } = require('./src/db/verifierSchema');
const { seedHopitaux } = require('./src/db/seed');
const { entretien } = require('./src/services/taches');

const server = http.createServer(app);

// ──────────────────────────
// Démarrage du serveur
// ──────────────────────────
const PORT = process.env.PORT || 5000;

const start = async () => {
  try {
    // 0. Secrets (JWT_SECRET, ADMIN_CODE) : refus de démarrer s'ils sont absents ou faibles en production
    verifierSecrets();

    // 1. Connexion à la base de données
    await connectDB();
    console.log('✅ Base de données connectée');

    // 2. Schéma de la base : migrations versionnées (dossier migrations/).
    //    MIGRATIONS_AUTO=false → le serveur refuse de démarrer s'il en reste à appliquer
    //    (à lancer alors à la main : npm run migrate).
    if (process.env.MIGRATIONS_AUTO === 'false') {
      const { enAttente } = await etatMigrations();
      if (enAttente.length) {
        throw new Error(`${enAttente.length} migration(s) en attente (${enAttente.join(', ')}). Lancez : npm run migrate`);
      }
    } else {
      const faites = await migrer();
      console.log(faites.length ? `✅ ${faites.length} migration(s) appliquée(s)` : '✅ Base à jour');
    }
    const ecarts = await verifierSchema();
    if (ecarts.length) {
      console.warn("⚠️  Les modèles ne correspondent pas à la base (migration manquante ?) :\n  - " + ecarts.join('\n  - '));
    }

    // 3. Seed données initiales + entretien (sessions expirées, vieux journal, vieux compteurs)
    await seedHopitaux();
    entretien().then((r) => {
      if (r.journal) console.log(`🧹 Journal d'accès : ${r.journal} entrée(s) ancienne(s) supprimée(s)`);
    });

    // 4. Démarrage du serveur
    server.listen(PORT, () => {
      console.log(`🚀 Serveur démarré sur http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('❌ Erreur au démarrage:', error.message);
    process.exit(1);
  }
};

// Démarre seulement si le fichier est lancé directement (node server.js / nodemon).
// Quand il est importé (tests), on expose l'application sans ouvrir de port.
if (require.main === module) {
  start();
}

module.exports = { app, server, rateLimit, seedHopitaux };
