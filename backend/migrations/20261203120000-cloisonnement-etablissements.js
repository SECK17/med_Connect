// Migration : cloisonnement-etablissements
// Chaque utilisateur et chaque hôpital appartient à un établissement client (marque blanche).
// Les données existantes sont rangées dans l'établissement par défaut, « medconnect ».
//
// L'email devient unique PAR établissement (et sans tenir compte des majuscules) : une même
// personne suivie dans deux cliniques a deux comptes séparés, un dans chaque.

const COLONNE = (table) => `
  ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS etablissement_id INTEGER;
  UPDATE ${table} SET etablissement_id = (SELECT id FROM etablissements WHERE slug = 'medconnect')
    WHERE etablissement_id IS NULL;
  ALTER TABLE ${table} ALTER COLUMN etablissement_id SET NOT NULL;
  ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_etablissement_id_fkey;
  ALTER TABLE ${table} ADD CONSTRAINT ${table}_etablissement_id_fkey
    FOREIGN KEY (etablissement_id) REFERENCES etablissements(id) ON UPDATE CASCADE ON DELETE RESTRICT;
  CREATE INDEX IF NOT EXISTS ${table}_etablissement_id ON ${table} (etablissement_id);`;

module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(COLONNE('users'), { transaction });
      await sequelize.query(COLONNE('hopitaux'), { transaction });
      await sequelize.query(`
        ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;
        CREATE UNIQUE INDEX IF NOT EXISTS users_etablissement_email ON users (etablissement_id, lower(email));
      `, { transaction });
    });
  },

  async down({ context: { sequelize } }) {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`
        DROP INDEX IF EXISTS users_etablissement_email;
        ALTER TABLE users ADD CONSTRAINT users_email_key UNIQUE (email);
        ALTER TABLE users DROP COLUMN IF EXISTS etablissement_id;
        ALTER TABLE hopitaux DROP COLUMN IF EXISTS etablissement_id;
      `, { transaction });
    });
  },
};
