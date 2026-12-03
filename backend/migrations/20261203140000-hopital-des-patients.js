// Migration : hopital-des-patients
// Les comptes patients et donneurs sont désormais créés par l'administrateur d'un hôpital
// (l'inscription libre est fermée). On retient l'hôpital qui a inscrit la personne pour
// qu'elle apparaisse dans sa liste, même avant son premier rendez-vous.
// Vide pour les comptes créés avant (inscription libre) : ils restent visibles via leurs rendez-vous.

module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.query(`
      ALTER TABLE patients ADD COLUMN IF NOT EXISTS hopital_id INTEGER;
      ALTER TABLE patients DROP CONSTRAINT IF EXISTS patients_hopital_id_fkey;
      ALTER TABLE patients ADD CONSTRAINT patients_hopital_id_fkey
        FOREIGN KEY (hopital_id) REFERENCES hopitaux(id) ON UPDATE CASCADE ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS patients_hopital_id ON patients (hopital_id);
    `);
  },

  async down({ context: { sequelize } }) {
    await sequelize.query('ALTER TABLE patients DROP COLUMN IF EXISTS hopital_id;');
  },
};
