// tests/vercel.test.js — ce qui permet de fonctionner sur Vercel :
// tâche planifiée protégée, fichiers passés par le module de stockage, compteurs partagés.
const h = require('./helpers');
const { test, describe, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const express = require('express');

let app, drFall, awa;
before(async () => {
  await h.reinitialiserBase();
  app = h.charger().app;
  drFall = await h.creerUtilisateur('medecin', { nom: 'Dr Fall' });
  awa = await h.creerUtilisateur('patient', { nom: 'Awa' });
  await h.creerRdv(awa.user.id, drFall.user.id, 'confirme');
});
after(h.fermer);

describe('Tâche quotidienne (Vercel Cron)', () => {
  afterEach(() => { delete process.env.CRON_SECRET; });

  test('fermée tant que CRON_SECRET n\'est pas défini', async () => {
    const res = await request(app).get('/api/taches/quotidienne').set('Authorization', 'Bearer ');
    assert.equal(res.status, 401);
  });

  test('refuse un mauvais secret, accepte le bon', async () => {
    process.env.CRON_SECRET = 'secret-de-la-tache-planifiee';
    const faux = await request(app).get('/api/taches/quotidienne').set('Authorization', 'Bearer autre');
    assert.equal(faux.status, 401);
    const bon = await request(app).get('/api/taches/quotidienne')
      .set('Authorization', 'Bearer secret-de-la-tache-planifiee');
    assert.equal(bon.status, 200);
    assert.deepEqual(Object.keys(bon.body).sort(), ['journal', 'limites', 'sessions']);
  });
});

describe('Fichiers (module de stockage)', () => {
  test('une ordonnance envoyée se relit à l\'identique par la route protégée', async () => {
    const contenu = Buffer.from('%PDF-1.4 ordonnance de test');
    const envoi = await request(app).post('/api/ordonnances/upload')
      .set('Authorization', `Bearer ${drFall.token}`)
      .field('patient_id', String(awa.user.id))
      .attach('fichier', contenu, 'ordonnance.pdf');
    assert.equal(envoi.status, 201, JSON.stringify(envoi.body));
    const chemin = envoi.body.fichier || envoi.body.ordonnance?.fichier;
    assert.match(chemin, /^uploads\/ordonnances\/.+\.pdf$/);

    const lu = await request(app).get(`/${chemin}`).set('Authorization', `Bearer ${awa.token}`)
      .buffer(true).parse((res, cb) => {
        const morceaux = [];
        res.on('data', (m) => morceaux.push(m));
        res.on('end', () => cb(null, Buffer.concat(morceaux)));
      });
    assert.equal(lu.status, 200);
    assert.deepEqual(lu.body, contenu);
    assert.equal(lu.headers['cache-control'], 'private, no-store');
  });

  test('un fichier trop volumineux est refusé avec la limite dans le message', async () => {
    const { FICHIER_MAX_MO } = require('../src/middleware/upload');
    const res = await request(app).post('/api/ordonnances/upload')
      .set('Authorization', `Bearer ${drFall.token}`)
      .field('patient_id', String(awa.user.id))
      .attach('fichier', Buffer.alloc(FICHIER_MAX_MO * 1024 * 1024 + 1), 'gros.pdf');
    assert.equal(res.status, 400);
    assert.match(res.body.message, new RegExp(`${FICHIER_MAX_MO} Mo maximum`));
  });
});

describe('Limite anti brute-force en base', () => {
  test('deux instances de l\'application partagent le même compteur', async () => {
    const { rateLimit } = h.charger();
    // Deux « instances » Vercel : deux limites distinctes, mais avec le même nom
    const instance = () => express().use(rateLimit(3, 60_000, 'test-partage')).get('/', (req, res) => res.sendStatus(200));
    const a = instance();
    const b = instance();
    const codes = [];
    for (const appli of [a, b, a, b, a]) codes.push((await request(appli).get('/')).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  });

  test('la fenêtre écoulée remet le compteur à zéro', async () => {
    const { rateLimit } = h.charger();
    const courte = express().use(rateLimit(1, 200, 'test-fenetre')).get('/', (req, res) => res.sendStatus(200));
    assert.equal((await request(courte).get('/')).status, 200);
    assert.equal((await request(courte).get('/')).status, 429);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await request(courte).get('/')).status, 200);
  });
});
