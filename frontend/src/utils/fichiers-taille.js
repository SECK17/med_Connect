// Taille maximale d'un fichier envoyé (ordonnance, analyse, justificatif).
// Sur Vercel, une requête de plus de 4,5 Mo est refusée avant d'atteindre l'API, sans
// message lisible : on vérifie donc la taille avant l'envoi. La construction pour Vercel
// fixe VITE_FICHIER_MAX_MO=4 (vercel.json) ; ailleurs, la limite du serveur est de 10 Mo.
export const FICHIER_MAX_MO = parseFloat(import.meta.env.VITE_FICHIER_MAX_MO) || 10;

/** Message d'erreur si le fichier est trop gros, sinon null. */
export const erreurTailleFichier = (fichier) =>
  fichier && fichier.size > FICHIER_MAX_MO * 1024 * 1024
    ? `Fichier trop volumineux (${FICHIER_MAX_MO} Mo maximum). Réduisez la photo ou envoyez un PDF plus léger.`
    : null;
