// routes/tacheRoutes.js — tâches planifiées appelées par Vercel Cron.
// Vercel envoie « Authorization: Bearer <CRON_SECRET> » : sans CRON_SECRET défini,
// la route est fermée.
const crypto = require('crypto');
const express = require('express');
const { entretien } = require('../services/taches');

const router = express.Router();

const autorise = (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const recu = crypto.createHash('sha256').update(req.get('authorization') || '').digest();
  const attendu = crypto.createHash('sha256').update(`Bearer ${secret}`).digest();
  return crypto.timingSafeEqual(recu, attendu);
};

// GET /api/taches/quotidienne
router.get('/quotidienne', async (req, res) => {
  if (!autorise(req)) return res.status(401).json({ message: 'Non autorisé.' });
  res.json(await entretien());
});

module.exports = router;
