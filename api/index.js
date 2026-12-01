// api/index.js — fonction Vercel qui sert toute l'API (même application que backend/server.js).
// vercel.json redirige /api/* et /uploads/* vers cette fonction ; Express y retrouve
// l'adresse d'origine de la requête et applique ses routes habituelles.
const { verifierSecrets } = require('../backend/src/config/verifierSecrets');
const { app } = require('../backend/src/app');

// Secrets absents ou faibles : chaque requête échoue (et le déploiement a déjà échoué,
// scripts/deployer.js faisant la même vérification).
verifierSecrets();

module.exports = app;
