// services/invitations.js — liens envoyés par email pour choisir son mot de passe.
//
// Deux usages, un même mécanisme :
//   - « reset »      : mot de passe oublié (valable 1 h) ;
//   - « invitation » : compte créé par l'admin d'un hôpital (valable 7 jours).
// La clé de signature inclut le hash actuel du mot de passe : dès que le mot de passe change,
// le lien ne sert plus (usage unique). Le lien arrive dans la boîte mail de la personne :
// l'utiliser confirme aussi son adresse email.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Etablissement = require('../models/Etablissement');
const { sendInvitation, sendResetPassword } = require('./emailService');
const { enArrierePlan } = require('./arrierePlan');

const DUREES = { reset: '1h', invitation: '7d' };

const secretDe = (user) => `${process.env.JWT_SECRET}:${user.password}`;

const signer = (user, purpose) =>
  jwt.sign({ id: user.id, purpose }, secretDe(user), { expiresIn: DUREES[purpose] });

/** Vérifie un lien : renvoie { id, purpose } ou null. `trouver(id)` charge l'utilisateur. */
const verifier = async (token, trouver) => {
  const brut = jwt.decode(token);
  if (!brut?.id || !DUREES[brut.purpose]) return null;
  const user = await trouver(brut.id);
  if (!user) return null;
  try {
    jwt.verify(token, secretDe(user));
  } catch {
    return null;
  }
  return { user, purpose: brut.purpose };
};

/** Mot de passe inutilisable, en attendant que la personne choisisse le sien. */
const motDePasseProvisoire = () => crypto.randomBytes(32).toString('base64url');

const etablissementDuCompte = (user) => Etablissement.findByPk(user.etablissement_id);

// Lancés sans attendre (la réponse part tout de suite), gardés en vie jusqu'à l'envoi (Vercel)
const envoyerInvitation = (user, { hopital } = {}) => enArrierePlan((async () => {
  const etablissement = await etablissementDuCompte(user);
  await sendInvitation(user.email, user.nom, signer(user, 'invitation'), {
    etablissement, hopital, role: user.role,
  });
})().catch((e) => console.error('[invitation]', e.message)));

const envoyerReinitialisation = (user) => enArrierePlan((async () => {
  const etablissement = await etablissementDuCompte(user);
  await sendResetPassword(user.email, user.nom, signer(user, 'reset'), etablissement);
})().catch((e) => console.error('[mot de passe oublié]', e.message)));

module.exports = { signer, verifier, motDePasseProvisoire, envoyerInvitation, envoyerReinitialisation, etablissementDuCompte };
