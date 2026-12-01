// services/taches.js — entretien régulier de la base.
// Lancé au démarrage du serveur classique (server.js) et, sur Vercel, une fois par jour
// par la tâche planifiée GET /api/taches/quotidienne (vercel.json → crons).
const { nettoyer: nettoyerSessions } = require('./tokenService');
const { purgerJournal } = require('../middleware/journal');
const { purgerLimites } = require('../middleware/limiteur');

/** Sessions expirées, journal trop ancien (JOURNAL_RETENTION_JOURS), vieux compteurs. */
const entretien = async () => {
  const resultat = {};
  for (const [nom, fn] of [['sessions', nettoyerSessions], ['journal', purgerJournal], ['limites', purgerLimites]]) {
    try {
      resultat[nom] = (await fn()) ?? 0;
    } catch (err) {
      console.warn(`[entretien] ${nom} :`, err.message);
      resultat[nom] = `erreur : ${err.message}`;
    }
  }
  return resultat;
};

module.exports = { entretien };
