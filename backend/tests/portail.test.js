// tests/portail.test.js — marque blanche, étape 5 : portail public MedConnect « Don de sang ».
//  - besoins publiés seulement par des hôpitaux (vérifiés : enregistrés sur la plateforme) ;
//  - une clinique choisit, alerte par alerte, de la diffuser au public ;
//  - tout le monde peut s'inscrire comme donneur, sur le portail public uniquement ;
//  - l'hôpital ne voit le téléphone d'un donneur du public que s'il a accepté d'être rappelé.
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const HOTE_PUBLIC = 'medconnectsn.vercel.app';
const HOTE_SAHEL = 'sahel.medconnect.sn';
let app, M, sahel, adminSahel, donneurSahel, patientSahel, donneurAutre, alertePublique, alertePrivee;
let donneurPublic; // { token, user } après inscription + confirmation

before(async () => {
  process.env.DOMAINE_PRINCIPAL = 'medconnect.sn';
  await h.reinitialiserBase();
  ({ app } = h.charger());
  M = h.charger().models;
  sahel = await M.Etablissement.create({ slug: 'sahel', nom: 'Clinique du Sahel' });
  const autre = await M.Etablissement.create({ slug: 'autre', nom: 'Clinique Autre' });
  await M.Hopital.create({ nom: 'Sahel Plateau', ville: 'Dakar', adresse: 'Rue 10', telephone: '338000000', type: 'Clinique', etablissement_id: sahel.id });
  adminSahel = await h.creerUtilisateur('admin_hopital', { hopital: 'Sahel Plateau', etablissement_id: sahel.id });
  donneurSahel = await h.creerUtilisateur('donneur', { etablissement_id: sahel.id });
  patientSahel = await h.creerUtilisateur('patient', { etablissement_id: sahel.id });
  donneurAutre = await h.creerUtilisateur('donneur', { etablissement_id: autre.id });
  for (const d of [donneurSahel, donneurAutre]) await M.Patient.update({ groupeSanguin: 'O-' }, { where: { id: d.user.id } });
});
after(async () => { delete process.env.DOMAINE_PRINCIPAL; await h.fermer(); });

const en = (qui, r) => r.set('Authorization', `Bearer ${qui.token}`);
const alerte = (body) => en(adminSahel, request(app).post('/api/alertes-sang')).send({ groupe_sang: 'A+', urgence: 'Critique', ...body });

describe('Diffusion des alertes', () => {
  test('la clinique choisit à chaque alerte de la diffuser au public (non par défaut)', async () => {
    const pub = await alerte({ publique: true, message: 'Accident sur la VDN' });
    const priv = await alerte({ message: 'Stock interne' });
    assert.equal(pub.status, 201);
    assert.equal(pub.body.publique, true);
    assert.equal(priv.body.publique, false);
    alertePublique = pub.body.id;
    alertePrivee = priv.body.id;
  });

  test('portail public, sans connexion : seulement les alertes diffusées, sans données personnelles', async () => {
    const res = await request(app).get('/api/public/don-de-sang');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((a) => a.id), [alertePublique]);
    const a = res.body[0];
    assert.equal(a.hopital.nom, 'Sahel Plateau');
    assert.equal(a.hopital.telephone, '338000000');
    assert.equal(a.admin_id, undefined, "pas d'identifiant de l'admin");
    assert.equal(a.hopital_id, undefined);
  });

  test("une alerte terminée disparaît du portail", async () => {
    const tmp = await alerte({ publique: true });
    await en(adminSahel, request(app).put(`/api/alertes-sang/${tmp.body.id}`)).send({ statut: 'terminee' });
    const res = await request(app).get('/api/public/don-de-sang');
    assert.ok(!res.body.some((a) => a.id === tmp.body.id));
  });
});

describe('Inscription des donneurs sur le portail public', () => {
  const inscrire = (hote, body = {}) => request(app).post('/api/auth/inscription-donneur').set('Host', hote).send({
    nom: 'Aliou Ndiaye', email: 'aliou@x.sn', password: 'donneur-123', telephone: '771234567', groupeSanguin: 'O-', adresse: 'Pikine', ...body,
  });

  test("refusée sur le site d'une clinique (l'inscription y reste fermée)", async () => {
    const res = await inscrire(HOTE_SAHEL, { email: 'clinique@x.sn' });
    assert.equal(res.status, 403);
    assert.equal(await M.User.count({ where: { email: 'clinique@x.sn' } }), 0);
  });

  test("ouverte sur le portail public : compte donneur MedConnect, email à confirmer", async () => {
    const res = await inscrire(HOTE_PUBLIC);
    assert.equal(res.status, 201, res.body.message);
    const u = await M.User.findOne({ where: { email: 'aliou@x.sn' } });
    const defaut = await M.Etablissement.findOne({ where: { slug: 'medconnect' } });
    assert.equal(u.role, 'donneur');
    assert.equal(u.etablissement_id, defaut.id);
    const p = await M.Patient.findByPk(u.id);
    assert.equal(p.groupeSanguin, 'O-');
    assert.equal(p.donneurDisponible, true);

    assert.equal((await request(app).post('/api/auth/login').set('Host', HOTE_PUBLIC).send({ email: 'aliou@x.sn', password: 'donneur-123' })).status, 403, 'email non confirmé');
    await h.envoisTermines();
    const { token } = h.dernierEmail('aliou@x.sn', 'verify-email');
    assert.equal((await request(app).post('/api/auth/verify-email').send({ token })).status, 200);
    const login = await request(app).post('/api/auth/login').set('Host', HOTE_PUBLIC).send({ email: 'aliou@x.sn', password: 'donneur-123' });
    assert.equal(login.status, 200);
    donneurPublic = { token: login.body.token, user: u };
  });

  test("email déjà inscrit : même réponse, pas de second compte (on ne révèle pas qui est inscrit)", async () => {
    const res = await inscrire(HOTE_PUBLIC, { email: 'ALIOU@x.sn', nom: 'Autre' });
    assert.equal(res.status, 201);
    assert.equal(await M.User.count({ where: { email: 'aliou@x.sn' } }), 1);
  });

  test('seul le rôle donneur : impossible de choisir un autre rôle', async () => {
    const res = await inscrire(HOTE_PUBLIC, { email: 'role@x.sn', role: 'admin' });
    assert.equal(res.status, 201);
    assert.equal((await M.User.findOne({ where: { email: 'role@x.sn' } })).role, 'donneur');
  });
});

describe('Qui voit quelles alertes', () => {
  const ids = (res) => res.body.map((a) => a.id).sort();

  test('donneur du public : les alertes diffusées au public, pas les alertes internes', async () => {
    const res = await en(donneurPublic, request(app).get('/api/alertes-sang/donneur'));
    assert.equal(res.status, 200);
    assert.ok(ids(res).includes(alertePublique));
    assert.ok(!ids(res).includes(alertePrivee));
    assert.equal(res.body[0].admin_id, undefined);
  });

  test('donneur et patient de la clinique : toutes ses alertes, comme avant', async () => {
    const d = await en(donneurSahel, request(app).get('/api/alertes-sang/donneur'));
    assert.deepEqual(ids(d), [alertePublique, alertePrivee].sort());
    const p = await en(patientSahel, request(app).get('/api/alertes-sang/patient'));
    assert.deepEqual(ids(p), [alertePublique, alertePrivee].sort());
  });

  test("donneur d'une autre clinique : rien (chaque clinique garde ses donneurs)", async () => {
    const res = await en(donneurAutre, request(app).get('/api/alertes-sang/donneur'));
    assert.deepEqual(res.body, []);
    assert.equal((await en(donneurAutre, request(app).post(`/api/alertes-sang/${alertePublique}/repondre`)).send({})).status, 404);
  });

  test("le donneur du public ne peut pas répondre à une alerte interne", async () => {
    const res = await en(donneurPublic, request(app).post(`/api/alertes-sang/${alertePrivee}/repondre`)).send({});
    assert.equal(res.status, 404);
  });
});

describe("Réponse d'un donneur du public et rappel par l'hôpital", () => {
  const reponses = () => en(adminSahel, request(app).get(`/api/alertes-sang/${alertePublique}/reponses`));

  test("sans accord : l'hôpital voit le nom et le groupe, jamais le téléphone ni l'email", async () => {
    const r = await en(donneurPublic, request(app).post(`/api/alertes-sang/${alertePublique}/repondre`)).send({});
    assert.equal(r.status, 200);
    assert.equal(r.body.telephone_partage, false);
    const liste = await reponses();
    const aliou = liste.body.find((x) => x.nom === 'Aliou Ndiaye');
    assert.equal(aliou.groupe_sanguin, 'O-');
    assert.equal(aliou.portail_public, true);
    assert.equal(aliou.telephone, null);
    assert.equal(aliou.email, null);
  });

  test("avec accord : l'hôpital peut le rappeler (téléphone seulement)", async () => {
    await en(donneurPublic, request(app).post(`/api/alertes-sang/${alertePublique}/repondre`)).send({ partagerTelephone: true });
    const aliou = (await reponses()).body.find((x) => x.nom === 'Aliou Ndiaye');
    assert.equal(aliou.telephone, '771234567');
    assert.equal(aliou.email, null);
    assert.equal(aliou.telephone_partage, true);
  });

  test("un donneur de la clinique : coordonnées visibles comme avant", async () => {
    await en(donneurSahel, request(app).post(`/api/alertes-sang/${alertePublique}/repondre`)).send({});
    const d = (await reponses()).body.find((x) => x.nom === donneurSahel.user.nom);
    assert.equal(d.portail_public, false);
    assert.equal(d.telephone, '770000000');
    assert.ok(d.email);
  });
});
