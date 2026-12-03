// controllers/adminHopitalController.js
// Espace administrateur d'hôpital : médecins, rendez-vous, patients et donneurs de son établissement.
// Les contrôles d'accès (authentification, rôle, droits sur le dossier), la validation
// des données et la traçabilité sont faits par les middlewares déclarés dans
// routes/adminHopitalRoutes.js, avant l'appel de ces fonctions.
const { paginatedFindAll } = require('../utils/pagination');
const { Op } = require('sequelize');
const { sequelize, User, AdminHopital, Hopital, Patient, Medecin, RendezVous } = require('../models');
const { filtreEtablissement, medecinsDeLHopital, compteParEmail } = require('../services/cloisonnement');
const { envoyerInvitation, motDePasseProvisoire } = require('../services/invitations');

// Médecins de l'hôpital de l'admin connecté, dans SON établissement uniquement
const mesMedecins = (req, profil) => medecinsDeLHopital(profil.hopital_nom, req.user.etablissement_id);

// Un compte n'est « actif » qu'une fois le mot de passe choisi via l'invitation (email confirmé)
const actif = (user) => user?.email_verifie !== false;

// POST /api/admin-hopital/comptes — l'admin de l'hôpital inscrit un patient, un donneur ou un médecin.
// Le compte est créé dans son établissement, sans mot de passe utilisable : la personne reçoit
// une invitation par email pour choisir le sien. Un médecin est rattaché à l'hôpital et validé.
const creerCompte = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });
    const etablissement_id = req.user.etablissement_id;
    const {
      role, nom, email, telephone, dateNaissance, adresse, groupeSanguin, specialite, numeroOrdre,
    } = req.body;

    const user = await sequelize.transaction(async (transaction) => {
      if (await compteParEmail(email, etablissement_id, { transaction })) return null;
      const u = await User.create({
        nom, email, telephone, role, etablissement_id,
        password: motDePasseProvisoire(),
        email_verifie: false,
      }, { transaction });
      if (role === 'medecin') {
        await Medecin.create({
          id: u.id, specialite: specialite || null, numLicence: numeroOrdre || null,
          hopital: profil.hopital_nom, valide: true, disponible: true,
        }, { transaction });
      } else {
        await Patient.create({
          id: u.id, dateNaissance: dateNaissance || null, adresse: adresse || null,
          groupeSanguin: groupeSanguin || null, donneurDisponible: role === 'donneur',
          hopitalId: profil.hopital_id,
        }, { transaction });
      }
      return u;
    });
    if (!user) {
      return res.status(409).json({ message: 'Un compte existe déjà avec cet email dans votre établissement.' });
    }

    envoyerInvitation(user, { hopital: profil.hopital_nom });
    res.status(201).json({
      message: `Compte créé. Une invitation a été envoyée à ${user.email}.`,
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role },
    });
  } catch (err) {
    console.error('❌ ERREUR CRÉATION DE COMPTE :', err.message);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// POST /api/admin-hopital/comptes/:id/inviter — renvoie l'invitation d'un compte pas encore activé
const renvoyerInvitation = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });
    const id = parseInt(req.params.id, 10);
    const user = await User.findOne({
      where: { id, etablissement_id: req.user.etablissement_id, role: ['patient', 'donneur', 'medecin'] },
    });
    // Seulement les comptes de SON hôpital : ses médecins, ou les patients/donneurs qu'il a inscrits
    const deMonHopital = user && (user.role === 'medecin'
      ? (await mesMedecins(req, profil)).includes(id)
      : !!(await Patient.count({ where: { id, hopitalId: profil.hopital_id } })));
    if (!deMonHopital) return res.status(404).json({ message: 'Compte introuvable dans votre hôpital.' });
    if (actif(user)) return res.status(400).json({ message: 'Ce compte est déjà activé.' });

    envoyerInvitation(user, { hopital: profil.hopital_nom });
    res.json({ message: `Invitation renvoyée à ${user.email}.` });
  } catch (err) {
    console.error('❌ ERREUR RENVOI INVITATION :', err.message);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// POST /api/admin-hopital
const creer = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { nom, email, password, telephone, hopital_id } = req.body;
    if (!nom || !email || !hopital_id) {
      await t.rollback();
      return res.status(400).json({ message: 'Champs requis : nom, email, hopital_id.' });
    }

    const hopital = await Hopital.findByPk(hopital_id, { transaction: t });
    if (!hopital) { await t.rollback(); return res.status(404).json({ message: 'Hôpital introuvable.' }); }

    // Le compte appartient à l'établissement de l'hôpital ; l'email y est unique (sans casse)
    let existing = await compteParEmail(email, hopital.etablissement_id, { transaction: t });
    if (existing) {
      // Orphelin : admin_hopital sans profil AdminHopital → on le supprime pour recréer proprement
      if (existing.role === 'admin_hopital') {
        const profil = await AdminHopital.findOne({ where: { user_id: existing.id }, transaction: t });
        if (!profil) {
          await existing.destroy({ transaction: t });
          existing = null;
        }
      }
      if (existing) {
        await t.rollback();
        return res.status(409).json({ message: 'Email déjà utilisé.' });
      }
    }

    // Sans mot de passe fourni : compte à activer par l'invitation envoyée par email
    const user = await User.create(
      {
        nom, email, telephone: telephone || '—', role: 'admin_hopital', etablissement_id: hopital.etablissement_id,
        password: password || motDePasseProvisoire(),
        ...(!password && { email_verifie: false }),
      },
      { transaction: t }
    );

    await AdminHopital.create(
      { user_id: user.id, hopital_id, hopital_nom: hopital.nom },
      { transaction: t }
    );

    await t.commit();
    if (!password) envoyerInvitation(user, { hopital: hopital.nom });
    res.status(201).json({
      message: password ? 'Admin hôpital créé.' : `Admin hôpital créé. Invitation envoyée à ${user.email}.`,
      userId: user.id, hopital: hopital.nom,
    });
  } catch (err) {
    await t.rollback();
    console.error(err);
    res.status(500).json({ message: 'Erreur serveur.', detail: err.message });
  }
};

// GET /api/admin-hopital
const lister = async (req, res) => {
  try {
    const admins = await paginatedFindAll(req, res, AdminHopital, {
      include: [
        { model: User,    as: 'user',    attributes: ['id','nom','email','telephone','email_verifie'] },
        { model: Hopital, as: 'hopital', attributes: ['id','nom','ville','type'] },
      ],
      order: [['created_at', 'DESC']],
    });
    res.json(admins);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/admin-hopital/me
const monProfil = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({
      where: { user_id: req.user.id },
      include: [{ model: Hopital, as: 'hopital' }],
    });
    if (!profil) return res.status(404).json({ message: 'Profil admin introuvable.' });
    res.json(profil);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/admin-hopital/donneurs
const listerDonneurs = async (req, res) => {
  try {
    const { groupe } = req.query;

    const donneurs = await User.findAll({
      where: { role: 'donneur', ...(await filtreEtablissement(req)) },
      include: [{ model: Patient, as: 'profil_patient', attributes: ['groupeSanguin','dateNaissance','adresse'] }],
      attributes: ['id','nom','email','telephone','email_verifie'],
    });

    let list = donneurs.map(u => ({
      actif:   actif(u),
      id:      u.id,
      nom:     u.nom,
      email:   u.email,
      telephone: u.telephone,
      groupe:  u.profil_patient?.groupeSanguin || null,
      adresse: u.profil_patient?.adresse || '—',
    }));

    if (groupe) list = list.filter(d => d.groupe === groupe);

    res.json(list);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/admin-hopital/medecins
const listerMedecins = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });

    const medecins = await Medecin.findAll({
      where: { id: await mesMedecins(req, profil) },
      include: [{ model: User, as: 'user', attributes: ['id', 'nom', 'email', 'telephone', 'email_verifie'] }],
    });

    res.json(medecins.map(m => ({
      actif:     actif(m.user),
      id:        m.id,
      nom:       m.user?.nom       || '—',
      email:     m.user?.email     || '—',
      telephone: m.user?.telephone || '—',
      specialite: m.specialite     || '—',
      valide:    m.valide,
      disponible: m.disponible,
    })));
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// PUT /api/admin-hopital/medecins/:id/valider
const validerMedecin = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });
    const id = parseInt(req.params.id, 10);
    const medecin = (await mesMedecins(req, profil)).includes(id) ? await Medecin.findByPk(id) : null;
    if (!medecin) return res.status(404).json({ message: 'Médecin introuvable dans votre hôpital.' });
    await medecin.update({ valide: true });
    res.json({ message: 'Médecin validé.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// PUT /api/admin-hopital/medecins/:id/rejeter
const rejeterMedecin = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });
    const id = parseInt(req.params.id, 10);
    const medecin = (await mesMedecins(req, profil)).includes(id) ? await Medecin.findByPk(id) : null;
    if (!medecin) return res.status(404).json({ message: 'Médecin introuvable dans votre hôpital.' });
    await medecin.update({ valide: false });
    res.json({ message: 'Médecin rejeté.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/admin-hopital/rendez-vous
const listerRendezVous = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });

    const medecinIds = await mesMedecins(req, profil);
    if (medecinIds.length === 0) return res.json([]);

    const rdvs = await RendezVous.findAll({
      where: { medecin_id: { [Op.in]: medecinIds } },
      include: [
        { model: Patient, as: 'patient', include: [{ model: User, as: 'user', attributes: ['nom', 'email', 'telephone'] }] },
        { model: Medecin, as: 'medecin', include: [{ model: User, as: 'user', attributes: ['nom'] }] },
      ],
      order: [['date_rdv', 'ASC'], ['heure', 'ASC']],
    });

    res.json(rdvs.map(r => ({
      id:       r.id,
      date_rdv: r.date_rdv,
      heure:    r.heure,
      motif:    r.motif || '—',
      statut:   r.statut,
      patient:  { nom: r.patient?.user?.nom || '—', email: r.patient?.user?.email || '—', telephone: r.patient?.user?.telephone || '—' },
      medecin:  { nom: r.medecin?.user?.nom || '—' },
    })));
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// PUT /api/admin-hopital/rendez-vous/:id/transferer
const transfererRendezVous = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });

    const rdv = await RendezVous.findByPk(req.params.id, {
      include: [{ model: Medecin, as: 'medecin' }],
    });
    if (!rdv) return res.status(404).json({ message: 'RDV introuvable.' });
    if (!(await mesMedecins(req, profil)).includes(rdv.medecin_id))
      return res.status(403).json({ message: 'Ce RDV n\'appartient pas à votre hôpital.' });
    if (rdv.statut !== 'en_attente')
      return res.status(400).json({ message: 'Ce RDV a déjà été traité.' });

    await rdv.update({ statut: 'transfere' });
    res.json({ message: 'RDV transmis au médecin.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// PUT /api/admin-hopital/rendez-vous/:id
const modifierStatutRendezVous = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });

    const rdv = await RendezVous.findByPk(req.params.id, {
      include: [{ model: Medecin, as: 'medecin' }],
    });
    if (!rdv) return res.status(404).json({ message: 'RDV introuvable.' });
    if (!(await mesMedecins(req, profil)).includes(rdv.medecin_id))
      return res.status(403).json({ message: 'Ce RDV n\'appartient pas à votre hôpital.' });

    const { statut } = req.body;
    if (!['annule'].includes(statut))
      return res.status(400).json({ message: 'Action non autorisée. Utilisez /transferer pour transmettre au médecin.' });

    await rdv.update({ statut });
    res.json({ message: 'RDV annulé.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.', error: err.message });
  }
};

// GET /api/admin-hopital/patients
// Patients de l'hôpital : ceux qu'il a inscrits, et ceux qui ont eu un rendez-vous avec ses médecins.
const listerPatients = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin introuvable.' });

    const medecinIds = await mesMedecins(req, profil);
    const rdvs = medecinIds.length === 0 ? [] : await RendezVous.findAll({
      where: { medecin_id: { [Op.in]: medecinIds } },
      include: [{ model: Medecin, as: 'medecin', include: [{ model: User, as: 'user', attributes: ['nom'] }] }],
      attributes: ['patient_id', 'date_rdv'],
      order: [['date_rdv', 'DESC']],
    });
    const dernierRdv = new Map();
    for (const r of rdvs) if (!dernierRdv.has(r.patient_id)) dernierRdv.set(r.patient_id, r);

    const ids = [...dernierRdv.keys()];
    const comptes = await User.findAll({
      where: { etablissement_id: req.user.etablissement_id, role: 'patient' },
      include: [{
        model: Patient, as: 'profil_patient', attributes: ['hopitalId'], required: true,
        where: { [Op.or]: [{ hopitalId: profil.hopital_id }, ...(ids.length ? [{ id: { [Op.in]: ids } }] : [])] },
      }],
      attributes: ['id', 'nom', 'email', 'telephone', 'email_verifie'],
    });

    const patients = comptes.map((u) => {
      const r = dernierRdv.get(u.id);
      return {
        id:          u.id,
        nom:         u.nom,
        email:       u.email,
        telephone:   u.telephone || '—',
        actif:       actif(u),
        dernier_rdv: r?.date_rdv || null,
        medecin:     r?.medecin?.user?.nom || null,
      };
    });
    // Rendez-vous les plus récents d'abord, puis les inscrits sans rendez-vous
    patients.sort((a, b) => String(b.dernier_rdv || '').localeCompare(String(a.dernier_rdv || '')) || b.id - a.id);
    res.json(patients);
  } catch (err) {
    console.error('❌ ERREUR PATIENTS HÔPITAL :', err.message);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// DELETE /api/admin-hopital/:id
const supprimer = async (req, res) => {
  try {
    const profil = await AdminHopital.findByPk(req.params.id);
    if (!profil) return res.status(404).json({ message: 'Admin introuvable.' });
    await User.destroy({ where: { id: profil.user_id } });
    res.json({ message: 'Admin hôpital supprimé.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

module.exports = {
  creerCompte,
  renvoyerInvitation,
  creer,
  lister,
  monProfil,
  listerDonneurs,
  listerMedecins,
  validerMedecin,
  rejeterMedecin,
  listerRendezVous,
  transfererRendezVous,
  modifierStatutRendezVous,
  listerPatients,
  supprimer,
};
