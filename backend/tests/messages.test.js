// tests/messages.test.js — messagerie : envoi, modification et suppression par HTTP, conversations, historique paginé
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

let app, awa, moussa, drFall;

before(async () => {
  await h.reinitialiserBase();
  ({ app } = h.charger());

  awa    = await h.creerUtilisateur('patient', { nom: 'Awa' });
  moussa = await h.creerUtilisateur('donneur', { nom: 'Moussa' });
  drFall = await h.creerUtilisateur('medecin', { nom: 'Dr Fall' });

  // 120 messages entre Awa et Moussa (alternés, non lus), puis 1 du Dr Fall à Awa
  const { Message } = h.charger().models;
  const t0 = Date.now() - 200 * 60_000;
  await Message.bulkCreate(Array.from({ length: 120 }, (_, i) => {
    const n = i + 1;
    return {
      expediteur_id: n % 2 ? moussa.user.id : awa.user.id,
      destinataire_id: n % 2 ? awa.user.id : moussa.user.id,
      contenu: `msg ${n}`,
      created_at: new Date(t0 + n * 60_000),
    };
  }));
  await Message.create({ expediteur_id: drFall.user.id, destinataire_id: awa.user.id, contenu: 'Bonjour du docteur' });
});
after(h.fermer);

const get = (u, qui) => request(app).get(u).set('Authorization', `Bearer ${qui.token}`);

const envoyer = (qui, corps) =>
  request(app).post('/api/messages').set('Authorization', `Bearer ${qui.token}`).send(corps);
const agir = (methode, id, qui, corps = {}) =>
  request(app)[methode](`/api/messages/${id}`).set('Authorization', `Bearer ${qui.token}`).send(corps);

describe('Envoi, modification, suppression', () => {
  test('refusé sans jeton ou avec un faux jeton', async () => {
    const corps = { destinataire_id: awa.user.id, contenu: 'x' };
    assert.equal((await request(app).post('/api/messages').send(corps)).status, 401);
    assert.equal((await request(app).post('/api/messages').set('Authorization', 'Bearer faux').send(corps)).status, 401);
  });

  test('l\'expéditeur vient du jeton : impossible d\'envoyer au nom d\'un autre', async () => {
    // Moussa prétend être le Dr Fall
    const res = await envoyer(moussa, { expediteur_id: drFall.user.id, destinataire_id: awa.user.id, contenu: 'usurpation' });
    assert.equal(res.status, 201);
    assert.equal(res.body.expediteur_id, moussa.user.id);
    const { Message } = h.charger().models;
    const msg = await Message.findOne({ where: { contenu: 'usurpation' } });
    assert.equal(msg.expediteur_id, moussa.user.id);
  });

  test('message vide, trop long, à soi-même ou à un inconnu : refusé', async () => {
    assert.equal((await envoyer(moussa, { destinataire_id: awa.user.id, contenu: '   ' })).status, 400);
    assert.equal((await envoyer(moussa, { destinataire_id: awa.user.id, contenu: 'x'.repeat(5001) })).status, 400);
    assert.equal((await envoyer(moussa, { destinataire_id: moussa.user.id, contenu: 'moi' })).status, 400);
    assert.equal((await envoyer(moussa, { destinataire_id: 999999, contenu: 'personne' })).status, 404);
  });

  test('impossible de modifier ou supprimer le message de quelqu\'un d\'autre', async () => {
    const { Message } = h.charger().models;
    const cible = await Message.findOne({ where: { contenu: 'Bonjour du docteur' } });
    assert.equal((await agir('delete', cible.id, moussa)).status, 403);
    assert.equal((await agir('patch', cible.id, moussa, { contenu: 'piraté' })).status, 403);
    await cible.reload();
    assert.equal(cible.supprime, false);
    assert.equal(cible.contenu, 'Bonjour du docteur');
  });

  test('l\'auteur modifie puis supprime son message ; un message supprimé ne se modifie plus', async () => {
    const { body: msg } = await envoyer(drFall, { destinataire_id: moussa.user.id, contenu: 'Premier jet' });
    const modif = await agir('patch', msg.id, drFall, { contenu: 'Version corrigée' });
    assert.equal(modif.status, 200);
    assert.equal(modif.body.contenu, 'Version corrigée');
    assert.equal(modif.body.modifie, true);
    assert.equal((await agir('delete', msg.id, drFall)).status, 200);
    assert.equal((await agir('patch', msg.id, drFall, { contenu: 'encore' })).status, 400);
  });
});

describe('Liste des conversations', () => {
  test('dernier message et nombre de non-lus corrects', async () => {
    const res = await get('/api/messages', awa);
    assert.equal(res.status, 200);
    const parNom = Object.fromEntries(res.body.map(c => [c.nom, c]));
    assert.equal(parNom['Dr Fall'].dernier_message, 'Bonjour du docteur');
    assert.equal(parNom['Dr Fall'].non_lus, 1);
    assert.equal(parNom['Moussa'].non_lus, 61); // 60 impairs + le message "usurpation"
  });
});

describe('Historique paginé', () => {
  test('pages de 50, du plus ancien au plus récent, sans doublon', async () => {
    const vus = new Set();
    let before = '';
    const tailles = [];
    for (;;) {
      const res = await get(`/api/messages/${moussa.user.id}?limit=50${before}`, awa);
      assert.equal(res.status, 200);
      res.body.forEach(m => { assert.ok(!vus.has(m.id), 'doublon'); vus.add(m.id); });
      tailles.push(res.body.length);
      const dates = res.body.map(m => new Date(m.created_at).getTime());
      assert.deepEqual(dates, [...dates].sort((a, b) => a - b), 'ordre chronologique');
      if (res.headers['x-has-more'] !== 'true') break;
      before = `&before=${res.body[0].id}`;
    }
    assert.deepEqual(tailles, [50, 50, 21]); // 120 + "usurpation"
  });

  test('ouvrir la conversation marque les messages comme lus', async () => {
    const res = await get('/api/messages', awa);
    const moussaConv = res.body.find(c => c.nom === 'Moussa');
    assert.equal(moussaConv.non_lus, 0);
  });
});
