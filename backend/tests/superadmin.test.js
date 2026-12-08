// tests/superadmin.test.js — marque blanche, étape 4 : l'espace du super admin.
// Démarrer un client (hôpital + administrateur invité), suivre ses chiffres, voir ses comptes,
// le désactiver.
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const HOTE_SAHEL = 'sahel.medconnect.sn';
let app, M, sahel, superAdmin, adminFann, patient;

before(async () => {
  process.env.DOMAINE_PRINCIPAL = 'medconnect.sn';
  await h.reinitialiserBase();
  ({ app } = h.charger());
  M = h.charger().models;
  sahel = await M.Etablissement.create({ slug: 'sahel', nom: 'Clinique du Sahel', couleur: '#0f766e' });
  superAdmin = await h.creerUtilisateur('admin', { email: 'patron@medconnect.sn', password: 'motdepasse123' });
  adminFann = await h.creerUtilisateur('admin_hopital', { hopital: 'CHU de Fann' });
  patient = await h.creerUtilisateur('patient');
});
after(async () => { delete process.env.DOMAINE_PRINCIPAL; await h.fermer(); });

const en = (qui, r) => r.set('Authorization', `Bearer ${qui.token}`);
const get = (qui, url) => en(qui, request(app).get(url));
const post = (qui, url, body) => en(qui, request(app).post(url)).send(body);

const HOPITAL = { nom: 'Clinique du Sahel — Plateau', type: 'Clinique', ville: 'Dakar' };
const ADMIN = { nom: 'Mariama Sy', email: 'mariama@sahel.sn', telephone: '771112233' };

describe('Démarrer un client : son hôpital et son administrateur en une fois', () => {
  test('réservé au super admin', async () => {
    for (const qui of [adminFann, patient]) {
      assert.equal((await post(qui, `/api/etablissements/${sahel.id}/hopitaux`, { hopital: HOPITAL, admin: ADMIN })).status, 403);
    }
  });

  test("crée l'hôpital et l'administrateur dans l'établissement, et l'invite", async () => {
    const res = await post(superAdmin, `/api/etablissements/${sahel.id}/hopitaux`, { hopital: HOPITAL, admin: ADMIN });
    assert.equal(res.status, 201, res.body.message);
    const hop = await M.Hopital.findByPk(res.body.hopital.id);
    assert.equal(hop.etablissement_id, sahel.id);
    const user = await M.User.findOne({ where: { email: ADMIN.email } });
    assert.equal(user.role, 'admin_hopital');
    assert.equal(user.etablissement_id, sahel.id);
    assert.equal(user.email_verifie, false);

    await h.envoisTermines();
    const inv = h.dernierEmail(ADMIN.email, 'invitation');
    assert.match(inv.lien, /^https:\/\/sahel\.medconnect\.sn\/activer-compte\?token=/);
    assert.equal((await request(app).post('/api/auth/reset-password').send({ token: inv.token, password: 'sahel-admin-1' })).status, 200);

    // Il se connecte sur l'adresse de sa clinique et y crée ses comptes
    const login = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL).send({ email: ADMIN.email, password: 'sahel-admin-1' });
    assert.equal(login.status, 200);
    const cree = await request(app).post('/api/admin-hopital/comptes').set('Authorization', `Bearer ${login.body.token}`)
      .send({ role: 'patient', nom: 'Patient Sahel', email: 'p@sahel.sn', telephone: '770000000' });
    assert.equal(cree.status, 201);
    assert.equal((await M.Patient.findByPk(cree.body.user.id)).hopitalId, hop.id);
  });

  test('refuse un doublon (même hôpital ou même email dans l\'établissement), sans rien créer', async () => {
    const avant = await M.Hopital.count();
    const r1 = await post(superAdmin, `/api/etablissements/${sahel.id}/hopitaux`, { hopital: HOPITAL, admin: { ...ADMIN, email: 'autre@sahel.sn' } });
    assert.equal(r1.status, 409);
    const r2 = await post(superAdmin, `/api/etablissements/${sahel.id}/hopitaux`, { hopital: { nom: 'Annexe' }, admin: { ...ADMIN, email: 'MARIAMA@sahel.sn' } });
    assert.equal(r2.status, 409);
    assert.equal(await M.Hopital.count(), avant);
  });

  test('admin d\'hôpital créé depuis la page Hôpitaux : invitation au lieu d\'un mot de passe', async () => {
    const fann = await M.Hopital.findOne({ where: { nom: 'CHU de Fann' } });
    const res = await post(superAdmin, '/api/admin-hopital', { nom: 'Admin Fann 2', email: 'fann2@x.sn', hopital_id: fann.id });
    assert.equal(res.status, 201, res.body.message);
    await h.envoisTermines();
    assert.ok(h.dernierEmail('fann2@x.sn', 'invitation'));
    assert.equal((await M.User.findByPk(res.body.userId)).email_verifie, false);
  });
});

describe('Suivi des établissements', () => {
  test('liste : chiffres de chaque établissement', async () => {
    const res = await get(superAdmin, '/api/etablissements');
    assert.equal(res.status, 200);
    const s = res.body.find((e) => e.slug === 'sahel').stats;
    assert.deepEqual(s, { hopitaux: 1, patients: 1, donneurs: 0, medecins: 0, admins: 1, enAttente: 1 });
    const mc = res.body.find((e) => e.slug === 'medconnect').stats;
    assert.ok(mc.hopitaux >= 10);
  });

  test('fiche : hôpitaux et administrateurs (avec leur état)', async () => {
    const res = await get(superAdmin, `/api/etablissements/${sahel.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.hopitaux.length, 1);
    assert.deepEqual(res.body.hopitaux[0].admins.map((a) => [a.email, a.actif]), [['mariama@sahel.sn', true]]);
    assert.equal((await get(adminFann, `/api/etablissements/${sahel.id}`)).status, 403);
    assert.equal((await get(superAdmin, '/api/etablissements/999999')).status, 404);
  });

  test('comptes : établissement indiqué, filtre par établissement et par rôle', async () => {
    const tous = await get(superAdmin, '/api/users');
    const mariama = tous.body.find((u) => u.email === 'mariama@sahel.sn');
    assert.deepEqual(mariama.etablissement, { id: sahel.id, nom: 'Clinique du Sahel', slug: 'sahel' });
    assert.equal(mariama.actif, true);

    const deSahel = await get(superAdmin, `/api/users?etablissement=${sahel.id}`);
    assert.deepEqual(deSahel.body.map((u) => u.email).sort(), ['mariama@sahel.sn', 'p@sahel.sn']);
    const patients = await get(superAdmin, `/api/users?etablissement=${sahel.id}&role=patient`);
    assert.deepEqual(patients.body.map((u) => u.email), ['p@sahel.sn']);
    assert.equal(patients.body[0].actif, false);
  });
});

describe("Gestion d'un hôpital depuis la fiche de l'établissement", () => {
  test("renommer : ses médecins et ses administrateurs suivent le nouveau nom", async () => {
    const hop = await M.Hopital.findOne({ where: { nom: HOPITAL.nom } });
    const login = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL).send({ email: ADMIN.email, password: 'sahel-admin-1' });
    const adminSahel = { token: login.body.token };
    const dr = await post(adminSahel, '/api/admin-hopital/comptes', { role: 'medecin', nom: 'Dr Sahel', email: 'dr@sahel.sn', telephone: '770000001' });
    assert.equal(dr.status, 201, dr.body.message);

    const res = await en(superAdmin, request(app).put(`/api/hopitaux/${hop.id}`)).send({ ...HOPITAL, nom: 'Sahel Plateau', telephone: '338001122' });
    assert.equal(res.status, 200, res.body.message);
    assert.equal((await M.Medecin.findByPk(dr.body.user.id)).hopital, 'Sahel Plateau');
    assert.equal((await M.AdminHopital.findOne({ where: { hopital_id: hop.id } })).hopital_nom, 'Sahel Plateau');
    // L'admin voit toujours son médecin
    const meds = await get(adminSahel, '/api/admin-hopital/medecins');
    assert.ok(meds.body.some((m) => m.email === 'dr@sahel.sn' || m.user?.email === 'dr@sahel.sn'), JSON.stringify(meds.body).slice(0, 200));
    // La fiche donne adresse et téléphone (formulaire « Modifier »)
    const fiche = await get(superAdmin, `/api/etablissements/${sahel.id}`);
    assert.equal(fiche.body.hopitaux[0].telephone, '338001122');
  });

  test("renommer avec le nom d'un autre hôpital du même établissement : refusé", async () => {
    const annexe = await M.Hopital.create({ nom: 'Annexe Sahel', ville: 'Dakar', etablissement_id: sahel.id });
    const res = await en(superAdmin, request(app).put(`/api/hopitaux/${annexe.id}`)).send({ nom: 'Sahel Plateau' });
    assert.equal(res.status, 409);
    await annexe.destroy();
  });
});

describe('Connexion du super admin', () => {
  test("depuis l'adresse ou l'aperçu d'une clinique", async () => {
    const surClinique = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL)
      .send({ email: 'patron@medconnect.sn', password: 'motdepasse123' });
    assert.equal(surClinique.status, 200);
    assert.equal(surClinique.body.user.role, 'admin');
    const apercu = await request(app).post('/api/auth/login').set('X-Etablissement', 'sahel')
      .send({ email: 'patron@medconnect.sn', password: 'motdepasse123' });
    assert.equal(apercu.status, 200);
  });

  test("mais pas un autre compte de MedConnect sur l'adresse d'une clinique", async () => {
    const res = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL)
      .send({ email: patient.user.email, password: 'motdepasse123' });
    assert.equal(res.status, 400);
  });
});

describe("Désactiver un établissement", () => {
  test('déconnecte immédiatement ses comptes, et eux seuls', async () => {
    const login = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL).send({ email: ADMIN.email, password: 'sahel-admin-1' });
    const cookie = login.headers['set-cookie'];
    const jeton = login.body.token;
    assert.equal((await request(app).get('/api/admin-hopital/me').set('Authorization', `Bearer ${jeton}`)).status, 200);

    const off = await en(superAdmin, request(app).patch(`/api/etablissements/${sahel.id}`)).send({ actif: false });
    assert.equal(off.status, 200);

    assert.equal((await request(app).get('/api/admin-hopital/me').set('Authorization', `Bearer ${jeton}`)).status, 401, 'jeton coupé');
    assert.equal((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status, 401, 'session coupée');
    const encore = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL).send({ email: ADMIN.email, password: 'sahel-admin-1' });
    assert.notEqual(encore.status, 200, 'plus de connexion');
    // Les autres établissements ne sont pas touchés
    assert.equal((await get(adminFann, '/api/admin-hopital/me')).status, 200);
    assert.equal((await get(superAdmin, '/api/etablissements')).status, 200);
  });

  test('réactivé : ses comptes se reconnectent', async () => {
    await en(superAdmin, request(app).patch(`/api/etablissements/${sahel.id}`)).send({ actif: true });
    const res = await request(app).post('/api/auth/login').set('Host', HOTE_SAHEL).send({ email: ADMIN.email, password: 'sahel-admin-1' });
    assert.equal(res.status, 200);
  });
});
