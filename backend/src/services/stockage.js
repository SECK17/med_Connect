// services/stockage.js
// Où sont gardés les fichiers médicaux envoyés (ordonnances, analyses, justificatifs) :
//   - Supabase Storage, si SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont définis (Vercel) :
//     compartiment privé SUPABASE_BUCKET (par défaut « medconnect »), jamais public ;
//   - sinon le disque du serveur, dossier backend/uploads (développement, Docker, tests).
//
// Dans les deux cas, un fichier est désigné par son dossier et son nom
// (ex. « ordonnances » + « 1732790000000-123456.pdf »), et la base garde le même chemin
// « uploads/ordonnances/… » qu'avant. Les fichiers ne sont servis que par
// GET /uploads/:folder/:filename, après contrôle des droits (controllers/fileController.js).
const fs = require('fs');
const path = require('path');

const DOSSIER_LOCAL = path.join(__dirname, '../../uploads');
const BUCKET = process.env.SUPABASE_BUCKET || 'medconnect';

const utiliseSupabase = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

let client = null;
const supabase = () => {
  if (!client) {
    const { createClient } = require('@supabase/supabase-js');
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client.storage;
};

const cle = (dossier, nom) => `${dossier}/${nom}`;

/** Enregistre un fichier reçu. */
const enregistrer = async (dossier, nom, contenu, type) => {
  if (utiliseSupabase()) {
    const { error } = await supabase().from(BUCKET).upload(cle(dossier, nom), contenu, {
      contentType: type, upsert: false,
    });
    if (error) throw new Error(`Stockage Supabase : ${error.message}`);
    return;
  }
  const dir = path.join(DOSSIER_LOCAL, dossier);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, nom), contenu);
};

/**
 * Lit un fichier. Renvoie null s'il n'existe pas, sinon
 * { chemin } (disque, servi par res.sendFile) ou { contenu } (Buffer, Supabase).
 */
const lire = async (dossier, nom) => {
  if (utiliseSupabase()) {
    const { data, error } = await supabase().from(BUCKET).download(cle(dossier, nom));
    if (error) {
      const statut = error.status ?? error.statusCode ?? error.originalError?.status;
      if (statut === 400 || statut === 404 || /not found/i.test(error.message)) return null;
      throw new Error(`Stockage Supabase : ${error.message}`);
    }
    return { contenu: Buffer.from(await data.arrayBuffer()) };
  }
  const chemin = path.join(DOSSIER_LOCAL, dossier, nom);
  return fs.existsSync(chemin) ? { chemin } : null;
};

/** Supprime un fichier (sans erreur s'il n'existe pas). */
const supprimer = async (dossier, nom) => {
  if (utiliseSupabase()) {
    const { error } = await supabase().from(BUCKET).remove([cle(dossier, nom)]);
    if (error) throw new Error(`Stockage Supabase : ${error.message}`);
    return;
  }
  await fs.promises.rm(path.join(DOSSIER_LOCAL, dossier, nom), { force: true });
};

/** Supprime le fichier reçu par multer (req.file) quand la requête est refusée. Ne lève jamais. */
const supprimerFichierRecu = async (file) => {
  if (!file?.dossier || !file?.filename) return;
  await supprimer(file.dossier, file.filename).catch((err) =>
    console.error('[stockage] suppression impossible :', err.message));
};

/** Crée le compartiment Supabase privé s'il n'existe pas (au déploiement). */
const preparer = async () => {
  if (!utiliseSupabase()) return 'disque';
  const { data } = await supabase().getBucket(BUCKET);
  if (data) {
    if (data.public) throw new Error(`Le compartiment Supabase « ${BUCKET} » est public : rendez-le privé.`);
    return `supabase:${BUCKET}`;
  }
  const { error } = await supabase().createBucket(BUCKET, { public: false });
  if (error && !/already exists/i.test(error.message)) throw new Error(`Stockage Supabase : ${error.message}`);
  return `supabase:${BUCKET} (créé)`;
};

module.exports = { enregistrer, lire, supprimer, supprimerFichierRecu, preparer, utiliseSupabase };
