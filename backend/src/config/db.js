const { Sequelize } = require('sequelize');
require('dotenv').config({ quiet: true });

// Deux façons de configurer la base :
//   - DATABASE_URL (Supabase, hébergeur) : adresse complète postgresql://…, connexion chiffrée (SSL)
//   - DB_NAME, DB_USER, DB_PASSWORD, DB_HOST, DB_PORT : base locale ou Docker, sans SSL
// DB_SSL=true / false force le choix (par défaut : SSL seulement avec DATABASE_URL).
//
// Sur Vercel, chaque fonction ouvre ses propres connexions : on en garde très peu par instance
// et on passe par le « Transaction pooler » de Supabase (port 6543), qui les mutualise.
// Les migrations, elles, utilisent MIGRATION_DATABASE_URL (Session pooler, port 5432) :
// voir scripts/deployer.js.
const SERVERLESS = !!process.env.VERCEL;

// POSTGRES_URL : nom donné par l'intégration Supabase ↔ Vercel (Transaction pooler).
// Les paramètres ajoutés par Supabase (?sslmode=require&supa=…) sont retirés : sslmode
// écraserait le réglage SSL ci-dessous et ferait échouer la connexion (certificat Supabase).
const nettoyerUrl = (brute) => {
  if (!brute) return brute;
  try {
    const u = new URL(brute);
    for (const p of ['sslmode', 'supa', 'pgbouncer', 'uselibpqcompat']) u.searchParams.delete(p);
    return u.toString();
  } catch {
    return brute;
  }
};
const url = nettoyerUrl(process.env.DATABASE_URL || process.env.POSTGRES_URL);
const ssl = process.env.DB_SSL ? process.env.DB_SSL === 'true' : !!url;

const options = {
  dialect: 'postgres',
  // Pilote passé explicitement : Sequelize le charge sinon par un require dynamique que
  // Vercel ne détecte pas, et la fonction en ligne plantait au démarrage (pg absent).
  dialectModule: require('pg'),
  logging: false,
  // Supabase présente un certificat signé par sa propre autorité : chiffré, mais non vérifié
  dialectOptions: ssl ? { ssl: { require: true, rejectUnauthorized: false } } : {},
  pool: SERVERLESS
    ? { max: 2, min: 0, idle: 5_000, acquire: 20_000 }
    : { max: 10, min: 0, idle: 10_000, acquire: 30_000 },
};

const sequelize = url
  ? new Sequelize(url, options)
  : new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, {
    ...options,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
  });

// Fonction pour tester la connexion
const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('Base de données connectée ✓');
  } catch (error) {
    console.error('Erreur de connexion à la BDD :', error.message);
    throw error; // arrête le démarrage du serveur au lieu de continuer sans BDD
  }
};

module.exports = { sequelize, connectDB };
