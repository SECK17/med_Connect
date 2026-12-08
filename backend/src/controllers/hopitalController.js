// controllers/hopitalController.js
// Hôpitaux et leurs statistiques.
// Les contrôles d'accès (authentification, rôle, droits sur le dossier), la validation
// des données et la traçabilité sont faits par les middlewares déclarés dans
// routes/hopitalRoutes.js, avant l'appel de ces fonctions.
const { Op } = require('sequelize');
const Hopital  = require('../models/Hopital');
const Medecin  = require('../models/Medecin');
const Patient  = require('../models/Patient');
const User     = require('../models/User');
const RendezVous = require('../models/RendezVous');
const { filtreEtablissement, medecinsDeLHopital } = require('../services/cloisonnement');
const Etablissement = require('../models/Etablissement');
const AdminHopital = require('../models/AdminHopital');

// GET /api/hopitaux
const lister = async (req, res) => {
  try {
    const hopitaux = await Hopital.findAll({ where: await filtreEtablissement(req), order: [['nom', 'ASC']] });
    res.json(hopitaux);
  } catch (err) {
    console.error('Erreur récupération hôpitaux:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/hopitaux/rdv-stats-all
const statistiquesRdvTous = async (req, res) => {
  try {
    const hopitaux    = await Hopital.findAll({ attributes: ['id', 'nom', 'etablissement_id'] });
    const allMedecins = await Medecin.findAll({
      attributes: ['id', 'hopital'],
      include: [{ model: User, as: 'user', attributes: ['etablissement_id'] }],
    });

    // Un même nom d'hôpital peut exister dans deux établissements : on regroupe par les deux
    const cle = (etab, nom) => `${etab}|${nom}`;
    const medByHop = {};
    allMedecins.forEach(m => {
      const k = cle(m.user?.etablissement_id, m.hopital);
      if (!medByHop[k]) medByHop[k] = [];
      medByHop[k].push(m.id);
    });

    const results = await Promise.all(hopitaux.map(async h => {
      const ids = medByHop[cle(h.etablissement_id, h.nom)] || [];
      if (ids.length === 0) return { hopital_id: h.id, total: 0, confirme: 0, en_attente: 0, annule: 0 };
      const [total, confirme, en_attente, annule] = await Promise.all([
        RendezVous.count({ where: { medecin_id: { [Op.in]: ids } } }),
        RendezVous.count({ where: { medecin_id: { [Op.in]: ids }, statut: 'confirme' } }),
        RendezVous.count({ where: { medecin_id: { [Op.in]: ids }, statut: 'en_attente' } }),
        RendezVous.count({ where: { medecin_id: { [Op.in]: ids }, statut: 'annule' } }),
      ]);
      return { hopital_id: h.id, total, confirme, en_attente, annule };
    }));

    res.json(results);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/hopitaux/:id
const detail = async (req, res) => {
  try {
    const hopital = await Hopital.findOne({ where: { id: req.params.id, ...(await filtreEtablissement(req)) } });
    if (!hopital) return res.status(404).json({ message: 'Hôpital introuvable.' });
    res.json(hopital);
  } catch (err) {
    console.error('Erreur récupération hôpital:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/hopitaux/:id/medecins
const listerMedecins = async (req, res) => {
  try {
    const hopital = await Hopital.findByPk(req.params.id);
    if (!hopital) return res.status(404).json({ message: 'Hôpital introuvable.' });

    const medecins = await Medecin.findAll({
      where: { id: await medecinsDeLHopital(hopital.nom, hopital.etablissement_id) },
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'telephone'] }],
    });

    res.json(medecins.map(m => ({
      id: m.id,
      nom: m.user?.nom || '—',
      email: m.user?.email || '—',
      telephone: m.user?.telephone || '—',
      specialite: m.specialite || '—',
      valide: m.valide,
      disponible: m.disponible,
    })));
  } catch (err) {
    console.error('Erreur médecins hôpital:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/hopitaux/:id/patients
const listerPatients = async (req, res) => {
  try {
    const hopital = await Hopital.findByPk(req.params.id);
    if (!hopital) return res.status(404).json({ message: 'Hôpital introuvable.' });

    // 1. Médecins de cet hôpital
    const medecinIds = await medecinsDeLHopital(hopital.nom, hopital.etablissement_id);

    if (medecinIds.length === 0) return res.json([]);

    // 2. RDV avec ces médecins → patient_ids uniques
    const rdvs = await RendezVous.findAll({
      where: { medecin_id: { [Op.in]: medecinIds } },
      attributes: ['patient_id'],
    });
    const patientIds = [...new Set(rdvs.map(r => r.patient_id))];

    if (patientIds.length === 0) return res.json([]);

    // 3. Patients avec leur user
    const patients = await Patient.findAll({
      where: { id: { [Op.in]: patientIds } },
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'telephone'] }],
    });

    res.json(patients.map(p => ({
      id: p.id,
      nom: p.user?.nom || '—',
      email: p.user?.email || '—',
      telephone: p.user?.telephone || '—',
      groupeSanguin: p.groupeSanguin || '—',
    })));
  } catch (err) {
    console.error('Erreur patients hôpital:', err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/hopitaux/:id/rdv-stats
const statistiquesRdv = async (req, res) => {
  try {
    const hopital = await Hopital.findByPk(req.params.id);
    if (!hopital) return res.status(404).json({ message: 'Hôpital introuvable.' });

    const medecinIds = await medecinsDeLHopital(hopital.nom, hopital.etablissement_id);

    if (medecinIds.length === 0) return res.json({ total: 0, en_attente: 0, transfere: 0, confirme: 0, annule: 0 });

    const [total, en_attente, transfere, confirme, annule] = await Promise.all([
      RendezVous.count({ where: { medecin_id: { [Op.in]: medecinIds } } }),
      RendezVous.count({ where: { medecin_id: { [Op.in]: medecinIds }, statut: 'en_attente' } }),
      RendezVous.count({ where: { medecin_id: { [Op.in]: medecinIds }, statut: 'transfere' } }),
      RendezVous.count({ where: { medecin_id: { [Op.in]: medecinIds }, statut: 'confirme' } }),
      RendezVous.count({ where: { medecin_id: { [Op.in]: medecinIds }, statut: 'annule' } }),
    ]);

    res.json({ total, en_attente, transfere, confirme, annule });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// POST /api/hopitaux
const creer = async (req, res) => {
  try {
    const { nom, type, ville, telephone, adresse, etablissement_id } = req.body;
    if (!nom || !ville) return res.status(400).json({ message: 'Nom et ville requis.' });
    if (etablissement_id && !(await Etablissement.count({ where: { id: etablissement_id } }))) {
      return res.status(400).json({ message: 'Établissement introuvable.' });
    }
    const hop = await Hopital.create({ nom, type: type || 'Hôpital', ville, telephone, adresse, ...(etablissement_id && { etablissement_id }) });
    res.status(201).json(hop);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// PUT /api/hopitaux/:id
const modifier = async (req, res) => {
  try {
    const hop = await Hopital.findByPk(req.params.id);
    if (!hop) return res.status(404).json({ message: 'Hôpital introuvable.' });
    const { nom, type, ville, telephone, adresse } = req.body;
    const ancienNom = hop.nom;
    if (nom !== ancienNom && await Hopital.findOne({ where: { nom, etablissement_id: hop.etablissement_id, id: { [Op.ne]: hop.id } } })) {
      return res.status(409).json({ message: 'Un autre hôpital porte déjà ce nom dans cet établissement.' });
    }
    // Les médecins et les administrateurs sont rattachés à l'hôpital par son nom :
    // un changement de nom les suit, sinon ils perdraient leur hôpital.
    await Hopital.sequelize.transaction(async (transaction) => {
      await hop.update({ nom, type, ville, telephone, adresse }, { transaction });
      if (nom !== ancienNom) {
        const medecins = await medecinsDeLHopital(ancienNom, hop.etablissement_id);
        if (medecins.length) await Medecin.update({ hopital: nom }, { where: { id: medecins }, transaction });
        await AdminHopital.update({ hopital_nom: nom }, { where: { hopital_id: hop.id }, transaction });
      }
    });
    res.json(hop);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// DELETE /api/hopitaux/:id
const supprimer = async (req, res) => {
  try {
    const hop = await Hopital.findByPk(req.params.id);
    if (!hop) return res.status(404).json({ message: 'Hôpital introuvable.' });

    const nbMedecins = (await medecinsDeLHopital(hop.nom, hop.etablissement_id)).length;
    if (nbMedecins > 0) {
      return res.status(400).json({
        message: `Impossible de supprimer : ${nbMedecins} médecin(s) sont rattachés à cet hôpital.`,
      });
    }

    await hop.destroy();
    res.json({ message: 'Hôpital supprimé.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

module.exports = {
  lister,
  statistiquesRdvTous,
  detail,
  listerMedecins,
  listerPatients,
  statistiquesRdv,
  creer,
  modifier,
  supprimer,
};
