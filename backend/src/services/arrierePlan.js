// services/arrierePlan.js
// Travaux lancés sans attendre leur fin (emails, notifications push, journal d'accès).
// Sur un serveur classique, ils continuent après l'envoi de la réponse. Sur Vercel, la
// fonction peut être arrêtée dès la réponse envoyée : waitUntil la garde en vie jusqu'à
// la fin du travail. Hors de Vercel, waitUntil ne fait rien.
const { waitUntil } = require('@vercel/functions');

/** Rattache la promesse à la requête en cours (Vercel) et la renvoie. */
const enArrierePlan = (promesse) => {
  try {
    waitUntil(promesse);
  } catch {
    /* hors d'une requête Vercel : rien à faire */
  }
  return promesse;
};

module.exports = { enArrierePlan };
