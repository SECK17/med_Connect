// tests/comptes.test.js — marque blanche, étape 3 : les comptes sont créés par l'admin de l'hôpital.
// La personne reçoit une invitation par email et choisit elle-même son mot de passe.
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const FANN = 'CHU de Fann';
let app, M, adminFann, adminAutre, patient, superAdmin, hopitalFann, nomAutre;

before(async () => {
  await h.reinitialiserBase();
  ({ app } = h.charger());
  M = h.charger().models;
  hopitalFann = await M.Hopital.findOne({ where: { nom: FANN } });
  nomAutre = (await M.Hopital.findOne({ where: { nom: { [require('sequelize').Op.ne]: FANN } } })).nom;
  adminFann = await h.creerUtilisateur('admin_hopital', { hopital: FANN });
  adminAutre = await h.creerUtilisateur('admin_hopital', { hopital: nomAutre });
  patient = await h.creerUtilisateur('patient');
  superAdmin = await h.creerUtilisateur('admin');
});
after(h.fermer);

const creer = (qui, body) => request(app).post('/api/admin-hopital/comptes')
  .set('Authorization', `Bearer ${qui.token}`)
  .send({ telephone: '770000000', ...body });
const get = (qui, url) => request(app).get(url).set('Authorization', `Bearer ${qui.token}`);
const connecter = (email, password) => request(app).post('/api/auth/login').send({ email, password });
const invitation = async (email) => { await h.envoisTermines(); return h.dernierEmail(email, 'invitation'); };
const activer = (token, password = 'monmotdepasse1') =>
  request(app).post('/api/auth/reset-password').send({ token, password });

describe('Qui peut créer des comptes', () => {
  test('seul un admin d\'hôpital (ni patient, ni médecin, ni super admin, ni visiteur)', async () => {
    const corps = { role: 'patient', nom: 'Intrus', email: 'intrus@x.sn' };
    assert.equal((await creer(patient, corps)).status, 403);
    assert.equal((await creer(superAdmin, corps)).status, 403);
    assert.equal((await request(app).post('/api/admin-hopital/comptes').send(corps)).status, 401);
    assert.equal(await M.User.count({ where: { email: 'intrus@x.sn' } }), 0);
  });

  test('pas de compte admin par cette voie', async () => {
    const res = await creer(adminFann, { role: 'admin', nom: 'Pirate', email: 'pirate@x.sn' });
    assert.equal(res.status, 400);
  });
});

describe('Médecin inscrit par l\'hôpital', () => {
  test('rattaché à l\'hôpital de l\'admin et validé d\'office', async () => {
    const res = await creer(adminFann, {
      role: 'medecin', nom: 'Dr Ndiaye', email: 'ndiaye@x.sn', specialite: 'Cardiologie', numeroOrdre: 'SN-42',
    });
    assert.equal(res.status, 201, res.body.message);
    const m = await M.Medecin.findByPk(res.body.user.id);
    assert.equal(m.hopital, FANN);
    assert.equal(m.valide, true);
    assert.equal(m.specialite, 'Cardiologie');

    const liste = await get(adminFann, '/api/admin-hopital/medecins');
    const dr = liste.body.find((x) => x.id === res.body.user.id);
    assert.equal(dr.actif, false, 'pas encore activé');
  });

  test('ne peut pas se connecter avant d\'avoir choisi son mot de passe', async () => {
    for (const mdp of ['', 'motdepasse123', 'undefined', 'null']) {
      assert.notEqual((await connecter('ndiaye@x.sn', mdp)).status, 200, mdp);
    }
  });

  test('l\'invitation (une seule fois) active le compte, puis la connexion fonctionne', async () => {
    const inv = await invitation('ndiaye@x.sn');
    assert.ok(inv, 'invitation envoyée');
    assert.match(inv.lien, /\/activer-compte\?token=/);

    const court = await activer(inv.token, 'abc');
    assert.equal(court.status, 400);
    const ok = await activer(inv.token);
    assert.equal(ok.status, 200);
    assert.match(ok.body.message, /Compte activé/);
    assert.equal((await activer(inv.token, 'autremotdepasse')).status, 400, 'lien à usage unique');

    const res = await connecter('ndiaye@x.sn', 'monmotdepasse1');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.role, 'medecin');
    const liste = await get(adminFann, '/api/admin-hopital/medecins');
    assert.equal(liste.body.find((x) => x.email === 'ndiaye@x.sn').actif, true);
  });

  test('l\'invitation ne sert pas de jeton de connexion', async () => {
    const inv = h.dernierEmail('ndiaye@x.sn', 'invitation');
    assert.equal((await request(app).get('/api/messages').set('Authorization', `Bearer ${inv.token}`)).status, 401);
  });
});

describe('Patients et donneurs inscrits par l\'hôpital', () => {
  let idPatient;

  test('patient : visible par son hôpital avant tout rendez-vous, pas par un autre hôpital', async () => {
    const res = await creer(adminFann, {
      role: 'patient', nom: 'Khady Ba', email: 'khady@x.sn', dateNaissance: '1990-05-01', groupeSanguin: 'A+', adresse: 'Dakar',
    });
    assert.equal(res.status, 201, res.body.message);
    idPatient = res.body.user.id;
    const p = await M.Patient.findByPk(idPatient);
    assert.equal(p.hopitalId, hopitalFann.id);
    assert.equal(p.donneurDisponible, false);

    const chezFann = await get(adminFann, '/api/admin-hopital/patients');
    const khady = chezFann.body.find((x) => x.id === idPatient);
    assert.ok(khady, 'dans la liste de son hôpital');
    assert.equal(khady.actif, false);
    assert.equal(khady.dernier_rdv, null);
    const ailleurs = await get(adminAutre, '/api/admin-hopital/patients');
    assert.ok(!ailleurs.body.some((x) => x.id === idPatient), 'invisible pour un autre hôpital');
  });

  test('un patient ayant eu rendez-vous dans l\'hôpital y apparaît aussi', async () => {
    const dr = await h.creerUtilisateur('medecin', { hopital: FANN });
    await h.creerRdv(patient.user.id, dr.user.id);
    const res = await get(adminFann, '/api/admin-hopital/patients');
    const p = res.body.find((x) => x.id === patient.user.id);
    assert.ok(p);
    assert.equal(p.actif, true);
    assert.ok(p.dernier_rdv);
  });

  test('donneur : profil donneur disponible, dans la liste des donneurs', async () => {
    const res = await creer(adminFann, { role: 'donneur', nom: 'Ousmane', email: 'ousmane@x.sn', groupeSanguin: 'O-' });
    assert.equal(res.status, 201, res.body.message);
    assert.equal((await M.Patient.findByPk(res.body.user.id)).donneurDisponible, true);
    const liste = await get(adminFann, '/api/admin-hopital/donneurs');
    const d = liste.body.find((x) => x.id === res.body.user.id);
    assert.equal(d.groupe, 'O-');
    assert.equal(d.actif, false);
  });

  test('email déjà utilisé dans l\'établissement : 409', async () => {
    const res = await creer(adminFann, { role: 'patient', nom: 'Autre', email: 'KHADY@x.sn' });
    assert.equal(res.status, 409);
  });

  test('renvoyer l\'invitation : son hôpital seulement, et tant que le compte n\'est pas activé', async () => {
    const renvoyer = (qui, id) => request(app).post(`/api/admin-hopital/comptes/${id}/inviter`)
      .set('Authorization', `Bearer ${qui.token}`);
    h.charger().outbox.length = 0;
    assert.equal((await renvoyer(adminFann, idPatient)).status, 200);
    assert.ok(await invitation('khady@x.sn'), 'nouvelle invitation envoyée');
    assert.equal((await renvoyer(adminAutre, idPatient)).status, 404, 'autre hôpital');
    assert.equal((await renvoyer(adminFann, patient.user.id)).status, 404, 'patient non inscrit par cet hôpital');
    const actifMedecin = await M.User.findOne({ where: { email: 'ndiaye@x.sn' } });
    assert.equal((await renvoyer(adminFann, actifMedecin.id)).status, 400, 'déjà activé');
  });

  test('invitation perdue : « mot de passe oublié » active aussi le compte', async () => {
    await request(app).post('/api/auth/forgot-password').send({ email: 'khady@x.sn' });
    await h.envoisTermines();
    const { token } = h.dernierEmail('khady@x.sn', 'reset-password');
    assert.equal((await activer(token)).status, 200);
    assert.equal((await connecter('khady@x.sn', 'monmotdepasse1')).status, 200);
  });
});
