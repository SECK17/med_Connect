// Établissement par défaut (« medconnect ») des utilisateurs et hôpitaux créés sans en
// préciser un. Les créations qui concernent une clinique (inscription, comptes créés par son
// admin, hôpitaux) passent toujours leur etablissement_id explicitement.
const PAR_DEFAUT = 'medconnect';

const idParDefaut = async (options = {}) => {
  const Etablissement = require('./Etablissement');
  const e = await Etablissement.findOne({ where: { slug: PAR_DEFAUT }, attributes: ['id'], transaction: options.transaction });
  if (!e) throw new Error("Établissement par défaut « medconnect » introuvable (migrations non appliquées ?)");
  return e.id;
};

/** Crochets Sequelize : complètent etablissement_id s'il manque (création unitaire ou en lot). */
const crochetsEtablissement = {
  beforeValidate: async (instance, options) => {
    if (instance.isNewRecord && instance.etablissement_id == null) instance.etablissement_id = await idParDefaut(options);
  },
  beforeBulkCreate: async (instances, options) => {
    if (!instances.some((i) => i.etablissement_id == null)) return;
    const id = await idParDefaut(options);
    for (const i of instances) if (i.etablissement_id == null) i.etablissement_id = id;
  },
};

module.exports = { idParDefaut, crochetsEtablissement, PAR_DEFAUT };
