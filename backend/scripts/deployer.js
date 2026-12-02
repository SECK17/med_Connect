// scripts/deployer.js — préparation de la base au déploiement : npm run deployer
// Lancé par Vercel pendant la construction (vercel.json → buildCommand), avant la mise en ligne.
// En cas d'échec, la construction échoue et la version en ligne reste l'ancienne.
//
//   1. vérifie JWT_SECRET et ADMIN_CODE
//   2. applique les migrations en attente
//   3. ajoute les hôpitaux de départ s'ils manquent
//   4. crée le compartiment privé de Supabase Storage s'il n'existe pas
//
// Les migrations prennent un verrou de session PostgreSQL : elles passent par
// MIGRATION_DATABASE_URL (Supabase « Session pooler », port 5432), et non par le
// « Transaction pooler » (port 6543) que l'application utilise. Avec l'intégration
// Supabase ↔ Vercel, ces adresses s'appellent POSTGRES_URL_NON_POOLING et POSTGRES_URL.
//
// Sur Vercel, seules les mises en ligne de production touchent la base : une version de
// test (« preview », une autre branche) ne doit pas migrer la base de production.
require('dotenv').config({ quiet: true, path: require('path').join(__dirname, '../.env') });

if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') {
  console.log(`[deployer] Version « ${process.env.VERCEL_ENV} » : base de données non modifiée.`);
  process.exit(0);
}
// POSTGRES_URL_NON_POOLING : nom donné par l'intégration Supabase ↔ Vercel
const urlMigrations = process.env.MIGRATION_DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING;
if (urlMigrations) process.env.DATABASE_URL = urlMigrations;

const { verifierSecrets } = require('../src/config/verifierSecrets');
const { sequelize, connectDB } = require('../src/config/db');
require('../src/models/index');
const { migrer } = require('../src/db/migrations');
const { verifierSchema } = require('../src/db/verifierSchema');
const { seedHopitaux } = require('../src/db/seed');
const stockage = require('../src/services/stockage');
const { configurerVapid } = require('../src/services/pushService');

// Supabase publie les tables du schéma public par son API REST (clé « anon », publique).
// MedConnect ne s'en sert pas : tout passe par l'API Express. On active la sécurité par
// lignes (RLS) sans aucune règle sur chaque table, y compris celles ajoutées plus tard :
// l'API publique n'y voit plus rien. Le backend se connecte en propriétaire des tables,
// que la RLS ne concerne pas : il continue de tout lire et écrire.
const fermerApiPublique = async () => {
  const [tables] = await sequelize.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity");
  for (const { tablename } of tables) {
    await sequelize.query(`ALTER TABLE public."${tablename.replace(/"/g, '""')}" ENABLE ROW LEVEL SECURITY`);
  }
  const [[{ n }]] = await sequelize.query(
    "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND rowsecurity");
  return `${n} table(s)${tables.length ? `, dont ${tables.length} à l'instant` : ''}`;
};

(async () => {
  try {
    verifierSecrets();
    // Pour comparer avec la valeur notée ailleurs sans afficher le code : 6 caractères
    // d'empreinte SHA-256 (ne permettent pas de retrouver le code).
    const code = (process.env.ADMIN_CODE || '').trim();
    console.log(code
      ? `✅ ADMIN_CODE défini : ${code.length} caractères, empreinte ${require('crypto').createHash('sha256').update(code).digest('hex').slice(0, 6)}`
      : '⚠️  ADMIN_CODE non défini : la page /create-admin refusera tout code');
    await connectDB();
    const faites = await migrer();
    console.log(faites.length ? `✅ ${faites.length} migration(s) appliquée(s)` : '✅ Base à jour');
    const ecarts = await verifierSchema();
    if (ecarts.length) throw new Error(`Modèles et base différents :\n  - ${ecarts.join('\n  - ')}`);
    await seedHopitaux();
    console.log(`✅ Tables fermées à l'API publique de Supabase : ${await fermerApiPublique()}`);
    console.log(`✅ Stockage des fichiers : ${await stockage.preparer()}`);
    const vapid = configurerVapid();
    console.log(vapid ? `⚠️  Notifications push désactivées : ${vapid}` : '✅ Notifications push configurées');
    await sequelize.close();
  } catch (err) {
    console.error('❌ Préparation du déploiement impossible :', err.message);
    process.exit(1);
  }
})();
