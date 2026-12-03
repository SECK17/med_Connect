// controllers/donneurController.js
// Espace donneur de sang : inscription, disponibilité, localisation.
// Les contrôles d'accès (authentification, rôle, droits sur le dossier), la validation
// des données et la traçabilité sont faits par les middlewares déclarés dans
// routes/donneurRoutes.js, avant l'appel de ces fonctions.
const { User, Patient } = require("../models");

// PUT /api/donneur/inscription
const inscrire = async (req, res) => {
  try {
    const { groupe, ville } = req.body;
    const patient = await Patient.findByPk(req.user.id);
    if (!patient) return res.status(404).json({ message: "Profil patient introuvable." });
    const updates = { donneurDisponible: true };
    if (groupe) updates.groupeSanguin = groupe;
    if (ville)  updates.adresse = ville;
    await patient.update(updates);
    res.json({ message: "Inscription donneur enregistrée.", groupe: patient.groupeSanguin });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PUT /api/donneur/disponibilite
const changerDisponibilite = async (req, res) => {
  try {
    const patient = await Patient.findByPk(req.user.id);
    if (!patient) return res.status(404).json({ message: "Profil patient introuvable." });
    await patient.update({ donneurDisponible: !patient.donneurDisponible });
    res.json({ disponible: patient.donneurDisponible });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// GET /api/donneur/dashboard
// Nombre de donneurs de l'établissement. Leurs noms, emails et téléphones ne sont plus renvoyés :
// cette route est ouverte à tout utilisateur connecté (la page d'accueil du patient n'affiche
// que le nombre). Les admins d'hôpital ont leur propre liste : GET /api/admin-hopital/donneurs.
const tableauDeBord = async (req, res) => {
  try {
    const donorCount = await User.count({ where: { role: "donneur", etablissement_id: req.user.etablissement_id } });
    res.json({
      stats: { donorCount, urgentRequests: 0, hospitalCount: 0, thisMonthDonations: 0 },
      donneurs: [],
    });
  } catch (error) {
    console.error("Erreur donneur dashboard :", error);
    res.status(500).json({ message: "Erreur serveur" });
  }
};

// GET /api/donneur/profil
const profil = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      include: [{ model: Patient, as: "profil_patient", attributes: ["groupeSanguin"] }],
      attributes: ["id", "nom", "email"],
    });
    res.json({ groupe_sanguin: user?.profil_patient?.groupeSanguin || null });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// PUT /api/donneur/localisation
const mettreAJourLocalisation = async (req, res) => {
  try {
    const { latitude, longitude } = req.body;
    if (latitude == null || longitude == null)
      return res.status(400).json({ message: "Latitude et longitude requises." });
    const patient = await Patient.findByPk(req.user.id);
    if (!patient) return res.status(404).json({ message: "Profil introuvable." });
    await patient.update({ latitude, longitude });
    res.json({ message: "Position mise à jour." });
  } catch (err) {
    res.status(500).json({ message: "Erreur serveur." });
  }
};

module.exports = {
  inscrire,
  changerDisponibilite,
  tableauDeBord,
  profil,
  mettreAJourLocalisation,
};
