// routes/publicRoutes.js — portail public MedConnect (sans connexion)
const express = require('express');
const { listerPubliques } = require('../controllers/alerteSangController');

const router = express.Router();

// GET /api/public/don-de-sang — besoins en sang diffusés au public par les hôpitaux vérifiés
router.get('/don-de-sang', listerPubliques);

module.exports = router;
