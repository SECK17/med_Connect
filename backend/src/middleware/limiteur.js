// middleware/limiteur.js
// Limite anti brute-force : au plus `maxReq` requêtes par IP sur une fenêtre de `windowMs`.
//
// Les compteurs sont dans la base (table limites_requetes), pas en mémoire : sur Vercel,
// chaque requête peut arriver sur une instance différente, et un compteur en mémoire
// repartirait de zéro à chaque fois. Ça fonctionne aussi avec plusieurs serveurs.
//
// Fenêtre fixe : le compteur repart à 1 quand sa fenêtre est écoulée.
// Si la base ne répond pas, la requête passe (la connexion échouera de toute façon).
const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const COMPTER = `
  INSERT INTO limites_requetes (cle, compteur, debut) VALUES (:cle, 1, now())
  ON CONFLICT (cle) DO UPDATE SET
    compteur = CASE WHEN limites_requetes.debut < now() - make_interval(secs => :secondes)
                    THEN 1 ELSE limites_requetes.compteur + 1 END,
    debut    = CASE WHEN limites_requetes.debut < now() - make_interval(secs => :secondes)
                    THEN now() ELSE limites_requetes.debut END
  RETURNING compteur`;

/**
 * rateLimit(10, 15 * 60 * 1000, 'auth')
 * `nom` sépare les compteurs de deux limites différentes ; il doit rester le même
 * d'un démarrage à l'autre (par défaut : un nom aléatoire, propre à cette limite).
 */
const rateLimit = (maxReq, windowMs, nom = crypto.randomUUID()) => async (req, res, next) => {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'inconnue';
  try {
    const [{ compteur }] = await sequelize.query(COMPTER, {
      replacements: { cle: `${nom}:${ip}`, secondes: windowMs / 1000 },
      type: QueryTypes.SELECT,
    });
    if (compteur > maxReq) {
      return res.status(429).json({ message: 'Trop de tentatives. Réessayez dans quelques minutes.' });
    }
  } catch (err) {
    console.error('[limite] compteur indisponible :', err.message);
  }
  next();
};

/** Supprime les compteurs plus vieux qu'un jour (tâche quotidienne). */
const purgerLimites = async () => {
  const [, meta] = await sequelize.query(
    "DELETE FROM limites_requetes WHERE debut < now() - interval '1 day'");
  return meta?.rowCount || 0;
};

module.exports = { rateLimit, purgerLimites };
