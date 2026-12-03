const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

/**
 * Établissement client de la plateforme (clinique, hôpital) : son habillage.
 *   slug     : identifiant court, utilisé dans l'adresse (<slug>.<DOMAINE_PRINCIPAL>)
 *   couleur  : couleur principale (#RRGGBB) ; null = bleu MedConnect
 *   logo     : nom du fichier dans le stockage (dossier « logos ») ; null = logo MedConnect
 *   domaines : adresses web propres à l'établissement (ex. rdv.clinique-sahel.sn)
 */
const Etablissement = sequelize.define('Etablissement', {
  id:       { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  slug:     { type: DataTypes.STRING(40), allowNull: false, unique: true },
  nom:      { type: DataTypes.STRING(120), allowNull: false },
  couleur:  { type: DataTypes.STRING(7), allowNull: true },
  logo:     { type: DataTypes.STRING(255), allowNull: true },
  domaines: { type: DataTypes.ARRAY(DataTypes.STRING(255)), allowNull: false, defaultValue: [] },
  actif:    { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
}, {
  tableName: 'etablissements',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});

module.exports = Etablissement;
