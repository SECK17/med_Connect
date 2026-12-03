// services/cloisonnement.js — les données d'un établissement ne sortent jamais de lui.
//
// Règle : l'établissement d'une requête est celui du COMPTE connecté (req.user.etablissement_id).
// Sans connexion (annuaire public, connexion, mot de passe oublié…), c'est celui de l'adresse
// du site (voir services/etablissements.js). L'adresse ne donne jamais accès aux données d'un
// autre établissement : un compte reste dans le sien, quelle que soit l'adresse utilisée.
//
// Le super admin (rôle « admin », propriétaire de la plateforme) voit tous les établissements.
const { Op } = require('sequelize');
const { resoudre } = require('./etablissements');

const estSuperAdmin = (user) => user?.role === 'admin';

/** Établissement de la requête : celui du compte connecté, sinon celui de l'adresse. */
const etablissementDe = async (req) => {
  if (req.user?.etablissement_id) return req.user.etablissement_id;
  const e = await resoudre(req);
  return e?.id ?? null;
};

/**
 * Filtre à ajouter au « where » d'une requête sur les utilisateurs (ou hôpitaux) :
 * {} pour le super admin, { etablissement_id } pour tous les autres.
 */
const filtreEtablissement = async (req) =>
  (estSuperAdmin(req.user) ? {} : { etablissement_id: await etablissementDe(req) });

/** true si l'utilisateur `id` existe dans l'établissement donné (et vérifie `where` en plus). */
const utilisateurDansEtablissement = async (id, etablissementId, where = {}) => {
  const User = require('../models/User');
  if (!id || !etablissementId) return false;
  return !!(await User.count({ where: { id, etablissement_id: etablissementId, ...where } }));
};

/**
 * Compte désigné par un email DANS un établissement (insensible à la casse) :
 * une même personne peut avoir un compte dans chaque clinique.
 */
const compteParEmail = (email, etablissementId, options = {}) => {
  const { sequelize, User } = require('../models');
  return User.findOne({
    where: {
      [Op.and]: [
        sequelize.where(sequelize.fn('lower', sequelize.col('email')), String(email).trim().toLowerCase()),
        { etablissement_id: etablissementId },
      ],
    },
    ...options,
  });
};

/**
 * Identifiants des médecins d'un hôpital. Les médecins sont rattachés à leur hôpital par son
 * NOM : on ne retient que ceux de l'établissement de l'hôpital, sinon deux cliniques ayant un
 * hôpital du même nom verraient les médecins l'une de l'autre.
 */
const medecinsDeLHopital = async (hopitalNom, etablissementId) => {
  const { Medecin, User } = require('../models');
  if (!hopitalNom || !etablissementId) return [];
  const medecins = await Medecin.findAll({
    where: { hopital: hopitalNom },
    include: [{ model: User, as: 'user', attributes: [], where: { etablissement_id: etablissementId }, required: true }],
    attributes: ['id'],
  });
  return medecins.map((m) => m.id);
};

/** Filtre Sequelize « medecin_id dans cet hôpital » (aucun résultat si l'hôpital n'a pas de médecin). */
const whereMedecinsDeLHopital = async (hopitalNom, etablissementId) => ({
  medecin_id: { [Op.in]: await medecinsDeLHopital(hopitalNom, etablissementId) },
});

module.exports = {
  estSuperAdmin, etablissementDe, filtreEtablissement, utilisateurDansEtablissement, compteParEmail,
  medecinsDeLHopital, whereMedecinsDeLHopital,
};
