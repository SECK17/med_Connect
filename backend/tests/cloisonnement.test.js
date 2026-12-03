// tests/cloisonnement.test.js — marque blanche, étape 2 : aucune donnée ne passe d'un
// établissement à l'autre. Deux établissements côte à côte, avec chacun un hôpital nommé
// « CHU de Fann » (les médecins sont rattachés à leur hôpital par son nom : piège classique).
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const HOTE_A = 'medconnectsn.vercel.app';  // MedConnect (établissement par défaut)
const HOTE_B = 'sahel.medconnect.sn';      // Clinique du Sahel

let app, M, A, B;
const cmpt = {}; // comptes de test : cmpt.patientA, cmpt.medecinB…

before(async () => {
  process.env.DOMAINE_PRINCIPAL = 'medconnect.sn';
  await h.reinitialiserBase();
  ({ app } = h.charger());
  M = h.charger().models;
  A = await M.Etablissement.findOne({ where: { slug: 'medconnect' } });
  B = await M.Etablissement.create({ slug: 'sahel', nom: 'Clinique du Sahel', couleur: '#0f766e' });
  await M.Hopital.create({ nom: 'CHU de Fann', ville: 'Dakar', type: 'Clinique', etablissement_id: B.id });

  const enA = (role, o = {}) => h.creerUtilisateur(role, { ...o, etablissement_id: A.id });
  const enB = (role, o = {}) => h.creerUtilisateur(role, { ...o, etablissement_id: B.id });
  cmpt.superAdmin = await enA('admin');
  cmpt.patientA = await enA('patient', { nom: 'Awa (A)' });
  cmpt.donneurA = await enA('donneur', { nom: 'Donneur A' });
  cmpt.medecinA = await enA('medecin', { nom: 'Dr A', hopital: 'CHU de Fann' });
  cmpt.adminA = await enA('admin_hopital', { hopital: 'CHU de Fann' });
  cmpt.patientB = await enB('patient', { nom: 'Binta (B)' });
  cmpt.donneurB = await enB('donneur', { nom: 'Donneur B' });
  cmpt.medecinB = await enB('medecin', { nom: 'Dr B', hopital: 'CHU de Fann' });
  cmpt.adminB = await enB('admin_hopital', { hopital: 'CHU de Fann' });
  for (const d of [cmpt.donneurA, cmpt.donneurB]) await M.Patient.update({ groupeSanguin: 'O+' }, { where: { id: d.user.id } });

  cmpt.rdvA = await h.creerRdv(cmpt.patientA.user.id, cmpt.medecinA.user.id);
  cmpt.rdvB = await h.creerRdv(cmpt.patientB.user.id, cmpt.medecinB.user.id);
});
after(async () => { delete process.env.DOMAINE_PRINCIPAL; await h.fermer(); });

const en = (qui) => (r) => r.set('Authorization', `Bearer ${cmpt[qui].token}`);
const get = (qui, url) => en(qui)(request(app).get(url));
const ids = (res) => res.body.map((x) => x.id);

describe('Comptes : un email désigne un compte DANS un établissement', () => {
  // Les comptes sont créés par l'admin de l'hôpital, dans SON établissement (quelle que soit l'adresse)
  const inscrire = (admin, hote, email) => en(admin)(request(app).post('/api/admin-hopital/comptes').set('Host', hote))
    .send({ nom: 'Fatou Sow', email, telephone: '770000000', role: 'patient' });

  test('le même email peut avoir un compte dans chaque établissement (deux comptes séparés)', async () => {
    assert.equal((await inscrire('adminA', HOTE_B, 'fatou@x.sn')).status, 201);
    assert.equal((await inscrire('adminB', HOTE_A, 'Fatou@x.sn')).status, 201);
    assert.equal((await inscrire('adminB', HOTE_B, 'FATOU@x.sn')).status, 409, 'doublon dans le même établissement');
    const comptes = await M.User.findAll({ where: { email: 'fatou@x.sn' }, order: [['id', 'ASC']] });
    assert.deepEqual(comptes.map((u) => u.etablissement_id), [A.id, B.id]);
  });

  test("l'invitation ramène sur le site de l'établissement du compte", async () => {
    await h.envoisTermines();
    const invitations = h.charger().outbox.filter((e) => e.to === 'fatou@x.sn' && e.type === 'invitation');
    assert.equal(invitations.length, 2);
    const versA = invitations.find((e) => /^http:\/\/localhost:5173\/activer-compte\?token=/.test(e.lien));
    const versB = invitations.find((e) => /^https:\/\/sahel\.medconnect\.sn\/activer-compte\?token=/.test(e.lien));
    assert.ok(versA && versB, 'un lien vers chaque site');
    // Chaque lien active le compte de son établissement
    for (const [inv, etab] of [[versA, A], [versB, B]]) {
      const res = await request(app).post('/api/auth/reset-password').send({ token: inv.token, password: 'motdepasse1' });
      assert.equal(res.status, 200, res.body.message);
      const u = await M.User.findOne({ where: { email: 'fatou@x.sn', etablissement_id: etab.id } });
      assert.equal(u.email_verifie, true);
    }
  });

  test("la connexion trouve le compte de l'établissement de l'adresse", async () => {
    const surA = await request(app).post('/api/auth/login').set('Host', HOTE_A).send({ email: 'fatou@x.sn', password: 'motdepasse1' });
    const surB = await request(app).post('/api/auth/login').set('Host', HOTE_B).send({ email: 'fatou@x.sn', password: 'motdepasse1' });
    assert.equal(surA.status, 200);
    assert.equal(surB.status, 200);
    assert.notEqual(surA.body.user.id, surB.body.user.id);
    // Un compte de A ne se connecte pas sur l'adresse de B
    const intrus = await request(app).post('/api/auth/login').set('Host', HOTE_B)
      .send({ email: cmpt.patientA.user.email, password: 'motdepasse123' });
    assert.equal(intrus.status, 400);
    // Aperçu (sans domaine) : l'en-tête X-Etablissement désigne l'établissement
    const apercu = await request(app).post('/api/auth/login').set('Host', HOTE_A).set('X-Etablissement', 'sahel')
      .send({ email: cmpt.patientB.user.email, password: 'motdepasse123' });
    assert.equal(apercu.status, 200);
  });

  test('mot de passe oublié : le lien concerne le compte de cet établissement', async () => {
    await request(app).post('/api/auth/forgot-password').set('Host', HOTE_B).send({ email: 'fatou@x.sn' });
    await h.envoisTermines();
    const { token, lien } = h.dernierEmail('fatou@x.sn', 'reset-password');
    assert.match(lien, /^https:\/\/sahel\.medconnect\.sn\/reset-password\?token=/);
    const compteB = await M.User.findOne({ where: { email: 'fatou@x.sn', etablissement_id: B.id } });
    assert.equal(jwt.decode(token).id, compteB.id);
  });
});

describe('Annuaires', () => {
  test("médecins : seulement ceux de l'établissement (compte connecté, sinon adresse)", async () => {
    assert.deepEqual(ids(await get('patientB', '/api/medecins')), [cmpt.medecinB.user.id]);
    assert.deepEqual(ids(await get('patientA', '/api/medecins')), [cmpt.medecinA.user.id]);
    assert.deepEqual(ids(await request(app).get('/api/medecins').set('Host', HOTE_B)), [cmpt.medecinB.user.id]);
    // L'adresse ne donne pas accès à un autre établissement : le compte prime
    assert.deepEqual(ids(await get('patientA', '/api/medecins').set('Host', HOTE_B)), [cmpt.medecinA.user.id]);
  });

  test("fiche et avis d'un médecin d'un autre établissement : introuvables", async () => {
    assert.equal((await get('patientB', `/api/medecins/${cmpt.medecinA.user.id}`)).status, 404);
    assert.equal((await get('patientA', `/api/medecins/${cmpt.medecinA.user.id}`)).status, 200);
    assert.equal((await get('patientB', `/api/evaluations/medecin/${cmpt.medecinA.user.id}`)).status, 404);
  });

  test('hôpitaux : ceux de l\'établissement ; le super admin voit tout', async () => {
    const deB = await get('patientB', '/api/hopitaux');
    assert.deepEqual(deB.body.map((x) => x.etablissement_id), [B.id]);
    const tous = await get('superAdmin', '/api/hopitaux');
    assert.ok(tous.body.some((x) => x.etablissement_id === A.id) && tous.body.some((x) => x.etablissement_id === B.id));
  });
});

describe('Rien ne relie deux établissements', () => {
  test('rendez-vous avec un médecin d\'un autre établissement : refusé', async () => {
    const res = await en('patientB')(request(app).post('/api/rendezvous'))
      .send({ medecinId: cmpt.medecinA.user.id, date: '2099-01-15', heure: '10:00', motif: 'test' });
    assert.equal(res.status, 404);
  });

  test("message à quelqu'un d'un autre établissement : refusé", async () => {
    const res = await en('patientB')(request(app).post('/api/messages')).send({ destinataire_id: cmpt.medecinA.user.id, contenu: 'Bonjour' });
    assert.equal(res.status, 404);
    const ok = await en('patientB')(request(app).post('/api/messages')).send({ destinataire_id: cmpt.medecinB.user.id, contenu: 'Bonjour' });
    assert.equal(ok.status, 201);
  });

  test("partage du dossier avec un médecin d'un autre établissement : refusé", async () => {
    const res = await en('patientB')(request(app).post('/api/partages')).send({ medecin_id: cmpt.medecinA.user.id });
    assert.equal(res.status, 404);
  });
});

describe("Admin d'hôpital : son établissement seulement, même avec un hôpital du même nom", () => {
  test('médecins, rendez-vous et patients de SON « CHU de Fann »', async () => {
    assert.deepEqual(ids(await get('adminB', '/api/admin-hopital/medecins')), [cmpt.medecinB.user.id]);
    assert.deepEqual(ids(await get('adminB', '/api/admin-hopital/rendez-vous')), [cmpt.rdvB.id]);
    // Son patient avec rendez-vous, et la patiente qu'il a inscrite (pas celle de A, même email)
    const fatouB = await M.User.findOne({ where: { email: 'fatou@x.sn', etablissement_id: B.id } });
    assert.deepEqual(ids(await get('adminB', '/api/admin-hopital/patients')).sort(), [cmpt.patientB.user.id, fatouB.id].sort());
    assert.deepEqual(ids(await get('adminA', '/api/admin-hopital/medecins')), [cmpt.medecinA.user.id]);
  });

  test("ne peut ni valider un médecin ni traiter un rendez-vous de l'autre établissement", async () => {
    assert.equal((await en('adminB')(request(app).put(`/api/admin-hopital/medecins/${cmpt.medecinA.user.id}/valider`))).status, 404);
    assert.equal((await en('adminB')(request(app).put(`/api/admin-hopital/rendez-vous/${cmpt.rdvA.id}/transferer`))).status, 403);
    await cmpt.rdvA.reload();
    assert.equal(cmpt.rdvA.statut, 'en_attente');
  });

  test('donneurs : ceux de son établissement', async () => {
    assert.deepEqual(ids(await get('adminB', '/api/admin-hopital/donneurs')), [cmpt.donneurB.user.id]);
  });
});

describe('Don de sang', () => {
  let alerteB;
  test("une alerte de B n'est vue et ne reçoit de réponse que dans B", async () => {
    const creee = await en('adminB')(request(app).post('/api/alertes-sang')).send({ groupe_sang: 'O+', urgence: 'Urgent' });
    assert.equal(creee.status, 201, JSON.stringify(creee.body));
    alerteB = creee.body;

    assert.ok(ids(await get('patientB', '/api/alertes-sang/patient')).includes(alerteB.id));
    assert.ok(!ids(await get('patientA', '/api/alertes-sang/patient')).includes(alerteB.id));
    assert.ok(ids(await get('donneurB', '/api/alertes-sang/donneur')).includes(alerteB.id));
    assert.ok(!ids(await get('donneurA', '/api/alertes-sang/donneur')).includes(alerteB.id));

    assert.equal((await en('donneurA')(request(app).post(`/api/alertes-sang/${alerteB.id}/repondre`))).status, 404);
    assert.equal((await en('donneurB')(request(app).post(`/api/alertes-sang/${alerteB.id}/repondre`))).status, 200);
  });

  test('tableau de bord donneur : un nombre par établissement, sans coordonnées', async () => {
    const res = await get('patientB', '/api/donneur/dashboard');
    assert.equal(res.body.stats.donorCount, 1);
    assert.deepEqual(res.body.donneurs, []);
  });
});

describe('Super admin (propriétaire de la plateforme)', () => {
  test('voit les comptes de tous les établissements', async () => {
    const res = await get('superAdmin', '/api/users');
    const noms = res.body.map((u) => u.nom);
    assert.ok(noms.includes('Awa (A)') && noms.includes('Binta (B)'));
  });

  test('crée un hôpital dans un établissement ; ses admins y appartiennent', async () => {
    const hop = await en('superAdmin')(request(app).post('/api/hopitaux'))
      .send({ nom: 'Clinique du Sahel - Thiès', ville: 'Thiès', type: 'Clinique', etablissement_id: B.id });
    assert.equal(hop.status, 201);
    assert.equal(hop.body.etablissement_id, B.id);
    const adm = await en('superAdmin')(request(app).post('/api/admin-hopital'))
      .send({ nom: 'Admin Thiès', email: cmpt.patientA.user.email, password: 'motdepasse1', telephone: '770000000', hopital_id: hop.body.id });
    assert.equal(adm.status, 201, 'même email qu\'un compte de A : autorisé dans B');
    const u = await M.User.findByPk(adm.body.userId);
    assert.equal(u.etablissement_id, B.id);
  });
});
