// controllers/alerteSangController.js
// Alertes de don de sang : création par les hôpitaux, diffusion aux donneurs proches, réponses.
// Les contrôles d'accès (authentification, rôle, droits sur le dossier), la validation
// des données et la traçabilité sont faits par les middlewares déclarés dans
// routes/alerteSangRoutes.js, avant l'appel de ces fonctions.
const { Op }  = require('sequelize');
const { paginatedFindAll } = require('../utils/pagination');
const { AlerteSang, AdminHopital, Hopital, User, Patient, DonneurReponse } = require('../models');
const { sendPush } = require('../services/pushService');
const { idParDefaut } = require('../models/etablissementParDefaut');

// Portail public : les comptes de l'établissement MedConnect (par défaut) sont les donneurs du
// public. Ils voient les alertes de leurs hôpitaux ET celles que les cliniques diffusent au public.
// Les comptes d'une clinique ne voient que les alertes de leur clinique.
const estDuPortailPublic = async (user) => user.etablissement_id === await idParDefaut();

/** Inclusion « hôpital » + condition de visibilité des alertes pour cet utilisateur. */
const visibilite = async (user, attributes = ['telephone', 'adresse', 'ville']) => {
  const publicAussi = await estDuPortailPublic(user);
  return {
    include: [{ model: Hopital, as: 'hopital', attributes: [...attributes, 'etablissement_id'], required: true }],
    where: publicAussi
      ? { [Op.or]: [{ '$hopital.etablissement_id$': user.etablissement_id }, { publique: true }] }
      : { '$hopital.etablissement_id$': user.etablissement_id },
  };
};

/** Alerte telle qu'envoyée aux patients et donneurs (sans l'admin qui l'a créée). */
const versDonneur = (a, distance_km) => {
  const { admin_id: _admin, hopital, ...reste } = a.toJSON();
  return {
    ...reste,
    hopital: hopital && { telephone: hopital.telephone, adresse: hopital.adresse, ville: hopital.ville },
    distance_km,
  };
};

// Distance en kilomètres entre deux points GPS (formule de haversine)
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// POST /api/alertes-sang
const creer = async (req, res) => {
  try {
    const { groupe_sang, quantite, message, urgence, latitude, longitude, rayon_km, duree_heures, publique } = req.body;
    if (!groupe_sang) return res.status(400).json({ message: 'Groupe sanguin requis.' });

    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil admin hôpital introuvable.' });

    const groupes_donneurs = AlerteSang.COMPAT[groupe_sang] || [];

    const expire_at = duree_heures
      ? new Date(Date.now() + duree_heures * 3_600_000)
      : null;

    const alerte = await AlerteSang.create({
      hopital_id:      profil.hopital_id,
      hopital_nom:     profil.hopital_nom,
      admin_id:        req.user.id,
      groupe_sang,
      groupes_donneurs,
      quantite:      quantite      || null,
      message:       message       || null,
      urgence:       urgence       || 'Urgent',
      statut:        'active',
      latitude:      latitude      || null,
      longitude:     longitude     || null,
      rayon_km:      rayon_km      || null,
      duree_heures:  duree_heures  || null,
      expire_at,
      publique:      publique === true,
    });

    res.status(201).json(alerte);

    // Notifications push aux donneurs disponibles et compatibles (async)
    try {
      // Donneurs de la clinique, et ceux du portail public si l'alerte lui est diffusée
      const etablissements = [req.user.etablissement_id];
      if (alerte.publique) etablissements.push(await idParDefaut());
      const patientsCompatibles = await Patient.findAll({
        where: { groupeSanguin: { [Op.in]: groupes_donneurs }, donneurDisponible: true },
        include: [{ model: User, as: 'user', attributes: [], where: { etablissement_id: { [Op.in]: etablissements } }, required: true }],
        attributes: ['id', 'latitude', 'longitude'],
      });
      for (const p of patientsCompatibles) {
        // Filtre zone si l'alerte a un rayon et que le donneur a une position
        if (rayon_km && latitude && longitude && p.latitude && p.longitude) {
          const dist = haversine(p.latitude, p.longitude, latitude, longitude);
          if (dist > rayon_km) continue;
        }
        sendPush(p.id, {
          title: `🩸 Besoin urgent — Groupe ${groupe_sang}`,
          body: `${profil.hopital_nom} recherche des donneurs compatibles.${rayon_km ? ` Zone : ${rayon_km} km.` : ''}`,
          icon: '/favicon.svg',
          url: '/dashboard/donneur/don-sang',
        });
      }
    } catch (_) {}
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/patient
const listerPourPatient = async (req, res) => {
  try {
    const patient = await Patient.findByPk(req.user.id, {
      attributes: ['latitude', 'longitude'],
    });
    const patLat = patient?.latitude;
    const patLon = patient?.longitude;

    const now = new Date();
    const vis = await visibilite(req.user);
    const alertes = await AlerteSang.findAll({
      where: {
        [Op.and]: [
          { statut: 'active' },
          { [Op.or]: [{ expire_at: null }, { expire_at: { [Op.gt]: now } }] },
          vis.where,
        ],
      },
      include: vis.include,
      order: [['created_at', 'DESC']],
    });

    const result = alertes.map(a => versDonneur(a,
      (patLat && patLon && a.latitude && a.longitude)
        ? Math.round(haversine(patLat, patLon, a.latitude, a.longitude) * 10) / 10
        : null));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/moi
const listerMesAlertes = async (req, res) => {
  try {
    const profil = await AdminHopital.findOne({ where: { user_id: req.user.id } });
    if (!profil) return res.status(403).json({ message: 'Profil introuvable.' });

    const alertes = await AlerteSang.findAll({
      where: { hopital_id: profil.hopital_id },
      include: [{ model: DonneurReponse, as: 'reponses', attributes: ['id'] }],
      order: [['created_at', 'DESC']],
    });

    const result = alertes.map(a => ({
      ...a.toJSON(),
      nb_reponses: a.reponses?.length || 0,
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/donneur
const listerPourDonneur = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      include: [{ model: Patient, as: 'profil_patient', attributes: ['groupeSanguin', 'donneurDisponible', 'latitude', 'longitude'] }],
    });
    const groupe = user?.profil_patient?.groupeSanguin;
    const donLat = user?.profil_patient?.latitude;
    const donLon = user?.profil_patient?.longitude;

    if (!groupe) return res.json([]);

    const now2 = new Date();
    const vis = await visibilite(req.user);
    let alertes = await AlerteSang.findAll({
      where: {
        [Op.and]: [
          { statut: 'active' },
          { [Op.or]: [{ expire_at: null }, { expire_at: { [Op.gt]: now2 } }] },
          vis.where,
        ],
      },
      include: vis.include,
      order: [['created_at', 'DESC']],
    });

    alertes = alertes.filter(a => {
      if (!Array.isArray(a.groupes_donneurs) || !a.groupes_donneurs.includes(groupe)) return false;
      if (a.rayon_km && donLat && donLon && a.latitude && a.longitude) {
        return haversine(donLat, donLon, a.latitude, a.longitude) <= a.rayon_km;
      }
      return true;
    });

    const result = alertes.map(a => versDonneur(a,
      (donLat && donLon && a.latitude && a.longitude)
        ? Math.round(haversine(donLat, donLon, a.latitude, a.longitude) * 10) / 10
        : null));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// POST /api/alertes-sang/:id/repondre
const repondre = async (req, res) => {
  try {
    const vis = await visibilite(req.user, []);
    const alerte = await AlerteSang.findOne({
      where: { [Op.and]: [{ id: req.params.id }, vis.where] },
      attributes: ['id', 'statut'],
      include: vis.include,
    });
    if (!alerte) return res.status(404).json({ message: 'Alerte introuvable.' });
    if (alerte.statut !== 'active') return res.status(400).json({ message: "Cette alerte n'est plus active." });
    // Le donneur choisit, à chaque réponse, si l'hôpital peut le rappeler
    const telephone_partage = req.body?.partagerTelephone === true;
    const [reponse, creee] = await DonneurReponse.findOrCreate({
      where: { alerte_id: alerte.id, donneur_id: req.user.id },
      defaults: { telephone_partage },
    });
    if (!creee && reponse.telephone_partage !== telephone_partage) await reponse.update({ telephone_partage });
    res.json({ repondu: true, telephone_partage });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/mes-reponses
const mesReponses = async (req, res) => {
  try {
    const reponses = await DonneurReponse.findAll({
      where: { donneur_id: req.user.id },
      include: [{
        model: AlerteSang,
        as: 'alerte',
        attributes: ['id', 'hopital_nom', 'groupe_sang', 'urgence', 'statut', 'created_at'],
      }],
      order: [['created_at', 'DESC']],
    });
    res.json(reponses.map(r => ({
      alerte_id:  r.alerte_id,
      date:       r.created_at,
      telephone_partage: r.telephone_partage,
      hopital_nom: r.alerte?.hopital_nom,
      groupe_sang: r.alerte?.groupe_sang,
      urgence:     r.alerte?.urgence,
      statut:      r.alerte?.statut,
    })));
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/:id/reponses
const listerReponses = async (req, res) => {
  try {
    const hopital = await Hopital.findByPk(req.alerte.hopital_id, { attributes: ['etablissement_id'] });
    const reponses = await DonneurReponse.findAll({
      where: { alerte_id: req.params.id },
      include: [{
        model: User,
        as: 'donneur',
        attributes: ['id', 'nom', 'telephone', 'email', 'etablissement_id'],
        include: [{ model: Patient, as: 'profil_patient', attributes: ['groupeSanguin'] }],
      }],
      order: [['created_at', 'ASC']],
    });
    // Donneur de la clinique : coordonnées visibles comme avant. Donneur du portail public :
    // ni email ni téléphone, sauf s'il a accepté d'être rappelé (téléphone seulement).
    res.json(reponses.map(r => {
      const deLaClinique = r.donneur?.etablissement_id === hopital?.etablissement_id;
      const rappel = deLaClinique || r.telephone_partage;
      return {
        id:             r.id,
        date:           r.created_at,
        nom:            r.donneur?.nom,
        telephone:      rappel ? r.donneur?.telephone : null,
        email:          deLaClinique ? r.donneur?.email : null,
        groupe_sanguin: r.donneur?.profil_patient?.groupeSanguin,
        portail_public: !deLaClinique,
        telephone_partage: r.telephone_partage,
      };
    }));
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/alertes-sang/toutes
const listerToutes = async (req, res) => {
  try {
    const alertes = await paginatedFindAll(req, res, AlerteSang, { order: [['created_at', 'DESC']] });
    res.json(alertes);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// PUT /api/alertes-sang/:id
const modifierStatut = async (req, res) => {
  try {
    const alerte = req.alerte;
    await alerte.update({ statut: req.body.statut || alerte.statut });
    res.json(alerte);
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// DELETE /api/alertes-sang/:id
const supprimer = async (req, res) => {
  try {
    const alerte = req.alerte;
    await alerte.destroy();
    res.json({ message: 'Alerte supprimée.' });
  } catch (err) {
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

// GET /api/public/don-de-sang — portail public (sans connexion) : besoins diffusés par les hôpitaux.
// Seulement l'hôpital et le besoin ; aucune donnée de personne.
const listerPubliques = async (req, res) => {
  try {
    const alertes = await AlerteSang.findAll({
      where: {
        publique: true,
        statut: 'active',
        [Op.or]: [{ expire_at: null }, { expire_at: { [Op.gt]: new Date() } }],
      },
      include: [{ model: Hopital, as: 'hopital', attributes: ['nom', 'ville', 'adresse', 'telephone'], required: true }],
      attributes: ['id', 'groupe_sang', 'groupes_donneurs', 'quantite', 'message', 'urgence', 'latitude', 'longitude', 'expire_at', 'created_at'],
      order: [['created_at', 'DESC']],
      limit: 100,
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json(alertes.map((a) => a.toJSON()));
  } catch (err) {
    console.error('Erreur portail public :', err.message);
    res.status(500).json({ message: 'Erreur serveur.' });
  }
};

module.exports = {
  listerPubliques,
  creer,
  listerPourPatient,
  listerMesAlertes,
  listerPourDonneur,
  repondre,
  mesReponses,
  listerReponses,
  listerToutes,
  modifierStatut,
  supprimer,
};
