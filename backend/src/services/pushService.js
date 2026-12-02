const webpush = require('web-push');
const PushSubscription = require('../models/PushSubscription');
const { enArrierePlan } = require('./arrierePlan');

// Valeurs collées à la main dans un hébergeur : on retire espaces et guillemets autour.
const nettoyer = (v) => (v || '').trim().replace(/^["']|["']$/g, '').trim();

/** Clés VAPID lues dans l'environnement ; l'email sans « mailto: » est complété. */
const lireVapid = (env = process.env) => {
  let sujet = nettoyer(env.VAPID_EMAIL);
  if (sujet && !/^(mailto:|https?:)/i.test(sujet) && sujet.includes('@')) sujet = `mailto:${sujet}`;
  return { sujet, publique: nettoyer(env.VAPID_PUBLIC_KEY), privee: nettoyer(env.VAPID_PRIVATE_KEY) };
};

/**
 * Configure web-push. Renvoie null si tout va bien, sinon la raison pour laquelle les
 * notifications sont désactivées. Ne lève jamais d'erreur : des clés mal collées ne
 * doivent pas empêcher toute l'API de démarrer (avant, le site entier tombait en 500).
 */
const configurerVapid = (env = process.env) => {
  const { sujet, publique, privee } = lireVapid(env);
  if (!sujet || !publique || !privee) return 'clés VAPID absentes';
  try {
    webpush.setVapidDetails(sujet, publique, privee);
    return null;
  } catch (err) {
    return `clés VAPID invalides (${err.message})`;
  }
};

const raisonDesactivation = configurerVapid();
const hasVapidConfig = raisonDesactivation === null;
if (!hasVapidConfig) {
  console.warn(`⚠️ Notifications push désactivées : ${raisonDesactivation}. Vérifiez VAPID_EMAIL (mailto:adresse), VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY.`);
}

const envoyerPush = async (userId, payload) => {
  if (!hasVapidConfig) return;

  try {
    const subs = await PushSubscription.findAll({ where: { user_id: userId } });
    const promises = subs.map(s =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
      ).catch(async (err) => {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await s.destroy();
        }
      })
    );
    await Promise.all(promises);
  } catch (err) {
    console.error('Push error:', err.message);
  }
};

// Lancé sans attendre par les contrôleurs : gardé en vie jusqu'à la fin de l'envoi (Vercel)
const sendPush = (userId, payload) => enArrierePlan(envoyerPush(userId, payload));

module.exports = { sendPush, configurerVapid, lireVapid, pushActif: () => hasVapidConfig };
