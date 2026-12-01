// Migration : limites-requetes
// Compteurs de la limite anti brute-force (middleware/limiteur.js), auparavant en mémoire.
// En mémoire, chaque instance Vercel avait son propre compteur et la limite ne protégeait plus.

module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS limites_requetes (
        cle      VARCHAR(255) PRIMARY KEY,
        compteur INTEGER NOT NULL DEFAULT 1,
        debut    TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
  },

  async down({ context: { sequelize } }) {
    await sequelize.query('DROP TABLE IF EXISTS limites_requetes');
  },
};
