const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');
const { crochetsEtablissement } = require('./etablissementParDefaut');

/**
 * Modèle Hopital
 * Représente un hôpital ou établissement de santé
 */
const Hopital = sequelize.define('Hopital', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  nom: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  type: {
    type: DataTypes.ENUM('Hôpital', 'Clinique', 'CHU', 'Centre'),
    allowNull: false,
    defaultValue: 'Hôpital',
  },
  ville: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  adresse: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  telephone: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  // Établissement client auquel appartient cet hôpital (marque blanche)
  etablissement_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
}, {
  tableName: 'hopitaux',
  timestamps: true,
  hooks: crochetsEtablissement,
});

module.exports = Hopital;
