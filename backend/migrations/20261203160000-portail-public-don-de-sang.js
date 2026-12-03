// Migration : portail-public-don-de-sang
// Portail public MedConnect pour le don de sang :
//  - une alerte d'hôpital peut être diffusée au public (alertes_sang.publique) ;
//  - un donneur qui répond peut autoriser l'hôpital à le rappeler (donneur_reponses.telephone_partage).
// Par défaut : rien n'est public, aucun téléphone n'est partagé.

module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.query(`
      ALTER TABLE alertes_sang ADD COLUMN IF NOT EXISTS publique BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE donneur_reponses ADD COLUMN IF NOT EXISTS telephone_partage BOOLEAN NOT NULL DEFAULT false;
      CREATE INDEX IF NOT EXISTS alertes_sang_publiques ON alertes_sang (statut) WHERE publique;
    `);
  },

  async down({ context: { sequelize } }) {
    await sequelize.query(`
      DROP INDEX IF EXISTS alertes_sang_publiques;
      ALTER TABLE alertes_sang DROP COLUMN IF EXISTS publique;
      ALTER TABLE donneur_reponses DROP COLUMN IF EXISTS telephone_partage;
    `);
  },
};
