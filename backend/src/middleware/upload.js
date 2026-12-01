const multer = require('multer');
const path = require('path');
const stockage = require('../services/stockage');

const nomAleatoire = (_req, file) =>
  `${Date.now()}-${Math.round(Math.random() * 1e6)}${path.extname(file.originalname).toLowerCase()}`;

// Moteur multer : le fichier est reçu en mémoire puis confié au stockage (disque ou Supabase).
// Après l'envoi, req.file contient { dossier, filename, size }.
const makeStorage = (dossier, nommer = nomAleatoire) => ({
  _handleFile(req, file, cb) {
    const morceaux = [];
    file.stream.on('data', (m) => morceaux.push(m));
    file.stream.on('error', cb);
    file.stream.on('end', () => {
      if (file.stream.truncated) return cb(new multer.MulterError('LIMIT_FILE_SIZE', file.fieldname));
      const contenu = Buffer.concat(morceaux);
      const filename = nommer(req, file);
      stockage.enregistrer(dossier, filename, contenu, file.mimetype)
        .then(() => cb(null, { dossier, filename, size: contenu.length }))
        .catch(cb);
    });
  },
  _removeFile(_req, file, cb) {
    stockage.supprimer(file.dossier, file.filename).then(() => cb(null), cb);
  },
});

const fileFilter = (_req, file, cb) => {
  const allowed = ['.jpg', '.jpeg', '.png', '.pdf'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) cb(null, true);
  else cb(new Error('Format non supporté. Utilisez JPG, PNG ou PDF.'), false);
};

// Taille maximale d'un fichier. Sur Vercel, une requête ne peut pas dépasser 4,5 Mo :
// la limite y est de 4 Mo par défaut (FICHIER_MAX_MO pour la changer).
const FICHIER_MAX_MO = parseFloat(process.env.FICHIER_MAX_MO) || (process.env.VERCEL ? 4 : 10);
const limits = { fileSize: Math.floor(FICHIER_MAX_MO * 1024 * 1024) }; // multer exige un entier

const uploadOrdonnance = multer({ storage: makeStorage('ordonnances'), fileFilter, limits });
const uploadAnalyse    = multer({ storage: makeStorage('analyses'),    fileFilter, limits });
// Justificatif d'une demande de changement d'hôpital (consulté par l'admin uniquement)
const uploadJustificatif = multer({
  storage: makeStorage('demandes', (req, file) =>
    `demande_${req.user.id}_${Date.now()}${path.extname(file.originalname).toLowerCase()}`),
  fileFilter,
  limits,
});

module.exports = { uploadOrdonnance, uploadAnalyse, uploadJustificatif, FICHIER_MAX_MO };
