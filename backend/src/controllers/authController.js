// controllers/authController.js
const crypto  = require("crypto");
const bcrypt  = require("bcryptjs");
// Hash d'un mot de passe quelconque : comparé quand l'email est inconnu (temps de réponse identique)
const HASH_FACTICE = bcrypt.hashSync("medconnect-compte-inexistant", 10);
const jwt     = require("jsonwebtoken");
const User    = require("../models/User");
const Medecin = require("../models/Medecin");
const { sequelize } = require("../config/db");
const { etablissementDe, compteParEmail } = require("../services/cloisonnement");
const { idParDefaut } = require("../models/etablissementParDefaut");
const tokens = require("../services/tokenService");
const { ouvrirSession, revoquerTout } = tokens;
const { sendBienvenue, sendVerificationEmail } = require("../services/emailService");
const invitations = require("../services/invitations");
const Patient = require("../models/Patient");
const { resoudre, PAR_DEFAUT } = require("../services/etablissements");

// Clé du verrou PostgreSQL pris pendant la création du premier admin
const VERROU_PREMIER_ADMIN = 4815162342;

// Comparaison en temps constant : la durée de la réponse ne renseigne pas sur le code
const codeAdminValide = (code) => {
  const attendu = (process.env.ADMIN_CODE || "").trim();
  if (!code || !attendu) return false;
  const a = crypto.createHash("sha256").update(String(code).trim()).digest();
  const b = crypto.createHash("sha256").update(attendu).digest();
  return crypto.timingSafeEqual(a, b);
};

// Clé distincte de JWT_SECRET : un lien de vérification ne peut pas servir de jeton de connexion.
const VERIFY_SECRET = () => `${process.env.JWT_SECRET}:verify-email`;

const envoyerLienVerification = async (user) => {
  const token = jwt.sign(
    { id: user.id, purpose: "verify-email" },
    VERIFY_SECRET(),
    { expiresIn: "24h" }
  );
  const etablissement = await invitations.etablissementDuCompte(user).catch(() => null);
  return sendVerificationEmail(user.email, user.nom, token, etablissement).catch(() => {});
};

// Les comptes sont propres à chaque établissement (marque blanche) : un email désigne un compte
// DANS un établissement. Comparaison insensible à la casse.
const trouverParEmail = compteParEmail;

// ══════════════════════════
// VÉRIFIER L'EMAIL
// ══════════════════════════
const verifyEmail = async (req, res) => {
  const invalide = { message: "Lien de vérification invalide ou expiré." };
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json(invalide);

    let decoded;
    try {
      decoded = jwt.verify(token, VERIFY_SECRET());
    } catch {
      return res.status(400).json(invalide);
    }
    if (decoded.purpose !== "verify-email") return res.status(400).json(invalide);

    const user = await User.findByPk(decoded.id);
    if (!user) return res.status(400).json(invalide);

    if (!user.email_verifie) {
      user.email_verifie = true;
      await user.save();
      sendBienvenue(user.email, user.nom, user.role).catch(() => {});
    }

    return res.status(200).json({
      message: user.role === "medecin"
        ? "Email confirmé. Votre compte médecin doit encore être validé par l'administrateur."
        : "Email confirmé. Vous pouvez maintenant vous connecter.",
    });
  } catch (error) {
    console.error("❌ ERREUR VERIFY EMAIL :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// RENVOYER L'EMAIL DE VÉRIFICATION
// ══════════════════════════
const resendVerification = async (req, res) => {
  const reponse = { message: "Si un compte non vérifié existe pour cet email, un nouveau lien a été envoyé." };
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) return res.status(400).json({ message: "Email requis." });

    const user = await trouverParEmail(email, await etablissementDe(req));
    if (user && !user.email_verifie) envoyerLienVerification(user).catch(() => {});
    return res.status(200).json(reponse);
  } catch (error) {
    console.error("❌ ERREUR RESEND VERIFICATION :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// MOT DE PASSE OUBLIÉ
// ══════════════════════════
const forgotPassword = async (req, res) => {
  // Réponse identique que l'email existe ou non (évite de révéler les comptes)
  const reponse = { message: "Si un compte existe pour cet email, un lien de réinitialisation a été envoyé." };
  try {
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email) return res.status(400).json({ message: "Email requis." });

    // Comparaison insensible à la casse (les emails sont stockés tels que saisis)
    const user = await trouverParEmail(email, await etablissementDe(req));
    // Aussi pour un compte invité qui a perdu ou laissé expirer son invitation
    if (user) invitations.envoyerReinitialisation(user).catch(() => {});
    return res.status(200).json(reponse);
  } catch (error) {
    console.error("❌ ERREUR FORGOT PASSWORD :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// RÉINITIALISER LE MOT DE PASSE
// ══════════════════════════
const resetPassword = async (req, res) => {
  const invalide = { message: "Lien invalide ou expiré. Refaites une demande." };
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ message: "Token et nouveau mot de passe requis." });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ message: "Le mot de passe doit contenir au moins 8 caractères." });
    }

    // Lien « mot de passe oublié » ou invitation (compte créé par l'admin d'un hôpital)
    const lien = await invitations.verifier(token, (id) => User.findByPk(id));
    if (!lien) return res.status(400).json(invalide);
    const { user } = lien;

    user.password = password; // haché par le hook beforeUpdate
    // Le lien est arrivé dans sa boîte mail : l'adresse est confirmée
    user.email_verifie = true;
    await user.save();
    // Déconnecte tous les appareils (si le compte avait été compromis)
    await revoquerTout(user.id, "mot_de_passe");

    if (lien.purpose === "invitation") {
      return res.status(200).json({ message: "Compte activé. Vous pouvez maintenant vous connecter." });
    }
    return res.status(200).json({ message: "Mot de passe modifié. Vous pouvez vous connecter." });
  } catch (error) {
    console.error("❌ ERREUR RESET PASSWORD :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// INSCRIPTION LIBRE : FERMÉE
// ══════════════════════════
// Les comptes sont créés par l'administrateur de l'hôpital (POST /api/admin-hopital/comptes),
// qui envoie une invitation par email. Personne ne peut créer son compte seul.
const register = (req, res) =>
  res.status(403).json({
    code: "INSCRIPTION_FERMEE",
    message: "Les comptes sont créés par votre établissement de santé. Adressez-vous à son accueil.",
  });

// ══════════════════════════
// PORTAIL PUBLIC : INSCRIPTION D'UN DONNEUR DE SANG
// ══════════════════════════
// Seule inscription ouverte à tous, et uniquement sur le portail public MedConnect (pas sur le
// site d'une clinique). Le compte ne sert qu'au don de sang : rôle « donneur », établissement
// MedConnect. L'email doit être confirmé avant la première connexion.
const inscrireDonneur = async (req, res) => {
  try {
    const site = await resoudre(req);
    if (site?.slug !== PAR_DEFAUT) {
      return res.status(403).json({
        code: "INSCRIPTION_FERMEE",
        message: "L'inscription des donneurs se fait sur le portail public MedConnect.",
      });
    }
    const { nom, email, password, telephone, groupeSanguin, adresse } = req.body;

    const user = await sequelize.transaction(async (transaction) => {
      if (await compteParEmail(email, site.id, { transaction })) return null;
      const u = await User.create({
        nom, email, password, telephone, role: "donneur", email_verifie: false, etablissement_id: site.id,
      }, { transaction });
      await Patient.create({
        id: u.id, groupeSanguin, adresse: adresse || null, donneurDisponible: true,
      }, { transaction });
      return u;
    });
    // Même réponse si l'email existe déjà : on ne révèle pas qui est inscrit
    const reponse = { message: "Inscription enregistrée. Confirmez votre adresse email pour activer votre compte donneur." };
    if (!user) return res.status(201).json(reponse);

    envoyerLienVerification(user).catch(() => {});
    return res.status(201).json(reponse);
  } catch (error) {
    console.error("❌ ERREUR INSCRIPTION DONNEUR :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// LOGIN
// ══════════════════════════
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email et mot de passe requis." });
    }

    // Même réponse, et même durée, que le compte existe ou non :
    // impossible de deviner quels emails sont inscrits.
    // Le compte est cherché dans l'établissement de l'adresse du site (comptes séparés par clinique)
    let user = await trouverParEmail(email, await etablissementDe(req));
    // Le super admin (propriétaire de la plateforme) se connecte depuis n'importe quelle adresse,
    // y compris l'aperçu ou le site d'une clinique
    if (!user) {
      const admin = await trouverParEmail(email, await idParDefaut());
      if (admin?.role === "admin") user = admin;
    }
    const isMatch = await bcrypt.compare(password, user ? user.password : HASH_FACTICE);
    if (!user || !isMatch) {
      return res.status(400).json({ message: "Email ou mot de passe incorrect." });
    }

    if (user.email_verifie === false) {
      return res.status(403).json({
        code: "EMAIL_NON_VERIFIE",
        message: "Veuillez confirmer votre adresse email avant de vous connecter.",
      });
    }

    if (user.role === "medecin") {
      const medecin = await Medecin.findByPk(user.id);
      if (!medecin) {
        return res.status(500).json({ message: "Profil médecin introuvable." });
      }
      if (!medecin.valide) {
        return res.status(403).json({
          message: "Votre compte médecin est en attente de validation par l'administrateur.",
        });
      }
    }

    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: "JWT_SECRET manquant dans .env" });
    }

    // Jeton d'accès court + cookie de rafraîchissement httpOnly
    const token = await ouvrirSession(user, req, res);

    return res.status(200).json({
      token,
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role },
    });

  } catch (error) {
    console.error("❌ ERREUR LOGIN :", error.message);
    return res.status(500).json({ message: "Erreur serveur.", error: error.message });
  }
};

// ══════════════════════════
// CREATE FIRST ADMIN (sans token)
// ══════════════════════════
const createFirstAdmin = async (req, res) => {
  try {
    const { nom, email, password, telephone, adminCode } = req.body;

    if (!nom || !email || !password || !telephone) {
      return res.status(400).json({ message: "Champs obligatoires manquants." });
    }

    if (!codeAdminValide(adminCode)) {
      return res.status(403).json({ message: "Code administrateur invalide." });
    }

    // Cette route ne sert qu'à créer le tout premier admin. Ensuite, un admin en crée
    // d'autres avec POST /api/auth/create-admin. Le verrou de transaction empêche deux
    // demandes simultanées de créer chacune un « premier » admin.
    const resultat = await sequelize.transaction(async (transaction) => {
      await sequelize.query("SELECT pg_advisory_xact_lock(:cle)", {
        replacements: { cle: VERROU_PREMIER_ADMIN }, transaction,
      });
      if (await User.count({ where: { role: "admin" }, transaction })) return { refus: 403 };
      const etablissement_id = await idParDefaut({ transaction });
      if (await trouverParEmail(email, etablissement_id)) return { refus: 400 };
      return { user: await User.create({ nom, email, password, telephone, role: "admin", etablissement_id }, { transaction }) };
    });

    if (resultat.refus === 403) {
      return res.status(403).json({
        message: "Un administrateur existe déjà. Demandez-lui de vous créer un compte.",
      });
    }
    if (resultat.refus === 400) {
      return res.status(400).json({ message: "Cet email est déjà utilisé." });
    }
    const { user } = resultat;

    console.log("✅ Admin créé id:", user.id);

    // Ouvrir la session du nouvel admin
    const token = await ouvrirSession(user, req, res);

    return res.status(201).json({
      message: "Compte admin créé avec succès.",
      token,
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role },
    });

  } catch (error) {
    console.error("❌ ERREUR CREATE FIRST ADMIN :", error.message);
    return res.status(500).json({ message: "Erreur serveur.", error: error.message });
  }
};

// ══════════════════════════
// CREATE ADMIN (par admin existant)
// ══════════════════════════
const createAdmin = async (req, res) => {
  try {
    const { nom, email, password, telephone } = req.body;

    // Vérifier que l'utilisateur est connecté et est admin
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ message: "Accès refusé. Seul un admin peut créer un autre admin." });
    }

    if (!nom || !email || !password || !telephone) {
      return res.status(400).json({ message: "Champs obligatoires manquants." });
    }

    // Les super admins appartiennent à l'établissement par défaut (la plateforme)
    const etablissement_id = await idParDefaut();
    const userExists = await trouverParEmail(email, etablissement_id);
    if (userExists) {
      return res.status(400).json({ message: "Cet email est déjà utilisé." });
    }

    // Créer le compte admin
    const user = await User.create({
      nom,
      email,
      password,
      telephone,
      role: "admin",
      etablissement_id,
    });

    console.log("✅ Admin créé id:", user.id, "par admin id:", req.user.id);

    return res.status(201).json({
      message: "Compte admin créé avec succès.",
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role },
    });

  } catch (error) {
    console.error("❌ ERREUR CREATE ADMIN :", error.message);
    return res.status(500).json({ message: "Erreur serveur.", error: error.message });
  }
};

// ══════════════════════════
// RAFRAÎCHIR LA SESSION
// ══════════════════════════
// Lit le cookie httpOnly, le remplace par un nouveau (rotation) et renvoie un jeton d'accès neuf.
const refresh = async (req, res) => {
  try {
    const { user, raw, erreur } = await tokens.rafraichir(tokens.lireCookie(req), req);
    if (erreur) {
      tokens.effacerCookie(res);
      return res.status(401).json({ code: erreur, message: "Session expirée. Veuillez vous reconnecter." });
    }
    tokens.poserCookie(res, raw);
    return res.status(200).json({
      token: tokens.signerJetonAcces(user),
      user: { id: user.id, nom: user.nom, email: user.email, role: user.role },
    });
  } catch (error) {
    console.error("❌ ERREUR REFRESH :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// ══════════════════════════
// DÉCONNEXION
// ══════════════════════════
// Révoque la session de cet appareil. Fonctionne même si le jeton d'accès a expiré.
const logout = async (req, res) => {
  try {
    await tokens.revoquer(tokens.lireCookie(req), "logout");
    tokens.effacerCookie(res);
    return res.status(200).json({ message: "Déconnecté." });
  } catch (error) {
    console.error("❌ ERREUR LOGOUT :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

// Déconnecte TOUS les appareils de l'utilisateur (jetons d'accès invalidés immédiatement).
const logoutAll = async (req, res) => {
  try {
    await revoquerTout(req.user.id, "logout_all");
    tokens.effacerCookie(res);
    return res.status(200).json({ message: "Tous vos appareils ont été déconnectés." });
  } catch (error) {
    console.error("❌ ERREUR LOGOUT ALL :", error.message);
    return res.status(500).json({ message: "Erreur serveur." });
  }
};

module.exports = {
  register, inscrireDonneur, login, createAdmin, createFirstAdmin,
  forgotPassword, resetPassword, verifyEmail, resendVerification,
  refresh, logout, logoutAll,
};