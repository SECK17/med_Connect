const express = require('express');
const router = express.Router();
// Identifiants d'URL numériques : 400 clair au lieu d'une erreur SQL
const { verifierParamId, valider } = require('../validation');
const S = require('../validation/schemas');
['interlocuteurId', 'id'].forEach(p => router.param(p, verifierParamId));
const { authenticate } = require('../middleware/authenticate');
const {
  listerConversations,
  compterNonLus,
  historique,
  envoyer,
  modifier,
  supprimer,
} = require('../controllers/messageController');

// Messagerie par requêtes HTTP. Pas de connexion permanente (Vercel n'en permet pas) :
// la conversation ouverte redemande ses derniers messages toutes les quelques secondes.

// GET /api/messages — liste des conversations (avec dernier message + non lus)
// Calculé en SQL : on ne charge plus tous les messages de l'utilisateur en mémoire.
router.get('/', authenticate, listerConversations);

// GET /api/messages/unread/count — DOIT être avant /:interlocuteurId
router.get('/unread/count', authenticate, compterNonLus);

// GET /api/messages/:interlocuteurId — historique paginé + marque comme lus
//   ?limit=50 (max 100)  → les N messages les plus récents
//   ?before=<id>         → les N messages plus anciens que ce message
// Réponse : tableau trié du plus ancien au plus récent ; en-tête X-Has-More: true|false
router.get('/:interlocuteurId', authenticate, historique);

// POST /api/messages — { destinataire_id, contenu } ; l'expéditeur vient du jeton
router.post('/', authenticate, valider({ body: S.message.envoi }), envoyer);

// PATCH /api/messages/:id — { contenu } ; seulement ses propres messages
router.patch('/:id', authenticate, valider({ body: S.message.modification }), modifier);

// DELETE /api/messages/:id — seulement ses propres messages (marqué « supprimé »)
router.delete('/:id', authenticate, supprimer);

module.exports = router;
