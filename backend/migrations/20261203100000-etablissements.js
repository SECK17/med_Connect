// Migration : etablissements
// Plateforme « marque blanche » : chaque clinique ou hôpital client a son établissement,
// avec son nom, son logo, sa couleur et ses adresses web. L'adresse par laquelle on arrive
// sur le site choisit l'habillage (voir services/etablissements.js).
// L'établissement « medconnect » est l'habillage par défaut (MedConnect).

module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS etablissements (
          id          SERIAL PRIMARY KEY,
          slug        VARCHAR(40)  NOT NULL UNIQUE,
          nom         VARCHAR(120) NOT NULL,
          couleur     VARCHAR(7),
          logo        VARCHAR(255),
          domaines    VARCHAR(255)[] NOT NULL DEFAULT '{}',
          actif       BOOLEAN NOT NULL DEFAULT true,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )`, { transaction });
      // La table peut déjà exister sans valeurs par défaut (base créée autrefois par sync()) :
      // on les pose explicitement pour obtenir le même schéma que sur une base neuve.
      await sequelize.query(`
        ALTER TABLE etablissements
          ALTER COLUMN domaines SET DEFAULT '{}',
          ALTER COLUMN actif SET DEFAULT true,
          ALTER COLUMN created_at SET DEFAULT now(),
          ALTER COLUMN updated_at SET DEFAULT now()`, { transaction });
      await sequelize.query(`
        INSERT INTO etablissements (slug, nom, created_at, updated_at) VALUES ('medconnect', 'MedConnect', now(), now())
        ON CONFLICT (slug) DO NOTHING`, { transaction });
    });
  },

  async down({ context: { sequelize } }) {
    await sequelize.query('DROP TABLE IF EXISTS etablissements');
  },
};
