// tests/etablissements.test.js — marque blanche : habillage par adresse, logo, manifeste, gestion
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

// Petite image PNG valide (1×1 pixel)
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
  + '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

let app, admin, patient, sahel;
before(async () => {
  process.env.DOMAINE_PRINCIPAL = 'medconnect.sn';
  await h.reinitialiserBase();
  app = h.charger().app;
  admin = await h.creerUtilisateur('admin');
  patient = await h.creerUtilisateur('patient');
});
after(async () => { delete process.env.DOMAINE_PRINCIPAL; await h.fermer(); });

const enAdmin = (r) => r.set('Authorization', `Bearer ${admin.token}`);

describe('Gestion par le super admin', () => {
  test('crée un établissement (identifiant en minuscules, couleur, domaines)', async () => {
    const res = await enAdmin(request(app).post('/api/etablissements')).send({
      nom: 'Clinique du Sahel', slug: 'Sahel', couleur: '#0F766E', domaines: ['RDV.clinique-sahel.sn'],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.slug, 'sahel');
    assert.equal(res.body.couleur, '#0f766e');
    assert.deepEqual(res.body.domaines, ['rdv.clinique-sahel.sn']);
    sahel = res.body;
  });

  test('refuse un identifiant réservé, déjà pris ou invalide, et un domaine déjà utilisé', async () => {
    const creer = (corps) => enAdmin(request(app).post('/api/etablissements')).send({ nom: 'X', ...corps });
    assert.equal((await creer({ slug: 'admin' })).status, 400);
    assert.equal((await creer({ slug: 'sahel' })).status, 400);
    assert.equal((await creer({ slug: 'a b' })).status, 400);
    assert.equal((await creer({ slug: 'autre', couleur: 'bleu' })).status, 400);
    const conflit = await creer({ slug: 'autre', domaines: ['rdv.clinique-sahel.sn'] });
    assert.equal(conflit.status, 400);
    assert.match(conflit.body.message, /déjà utilisé/);
  });

  test('réservé au super admin', async () => {
    const res = await request(app).post('/api/etablissements').set('Authorization', `Bearer ${patient.token}`)
      .send({ nom: 'Pirate', slug: 'pirate' });
    assert.equal(res.status, 403);
    assert.equal((await request(app).get('/api/etablissements')).status, 401);
  });

  test("l'établissement MedConnect par défaut ne peut pas être désactivé", async () => {
    const liste = await enAdmin(request(app).get('/api/etablissements'));
    const defaut = liste.body.find((e) => e.parDefaut);
    const res = await enAdmin(request(app).patch(`/api/etablissements/${defaut.id}`)).send({ actif: false });
    assert.equal(res.status, 400);
  });
});

describe("Habillage selon l'adresse", () => {
  const courant = (hote, query = '') => request(app).get(`/api/etablissements/courant${query}`).set('Host', hote);

  test('adresse inconnue : MedConnect par défaut', async () => {
    const res = await courant('medconnectsn.vercel.app');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { slug: 'medconnect', nom: 'MedConnect', couleur: null, logo: null, marqueMedConnect: true });
  });

  test('sous-domaine, domaine propre et aperçu ?etablissement=', async () => {
    for (const [hote, query] of [['sahel.medconnect.sn', ''], ['rdv.clinique-sahel.sn', ''], ['medconnectsn.vercel.app', '?etablissement=sahel']]) {
      const res = await courant(hote, query);
      assert.equal(res.body.nom, 'Clinique du Sahel', hote + query);
      assert.equal(res.body.marqueMedConnect, false);
    }
    // Sous-domaine réservé ou inconnu : retour à MedConnect
    assert.equal((await courant('www.medconnect.sn')).body.slug, 'medconnect');
    assert.equal((await courant('inconnu.medconnect.sn')).body.slug, 'medconnect');
  });

  test("seul l'habillage est public : ni domaines, ni identifiant interne", async () => {
    const res = await courant('sahel.medconnect.sn');
    assert.deepEqual(Object.keys(res.body).sort(), ['couleur', 'logo', 'marqueMedConnect', 'nom', 'slug']);
  });

  test('un établissement désactivé ne s\'affiche plus', async () => {
    await enAdmin(request(app).patch(`/api/etablissements/${sahel.id}`)).send({ actif: false });
    assert.equal((await courant('sahel.medconnect.sn')).body.slug, 'medconnect');
    await enAdmin(request(app).patch(`/api/etablissements/${sahel.id}`)).send({ actif: true });
  });
});

describe('Logo et installation sur téléphone', () => {
  test('refuse un fichier qui n\'est pas une vraie image, même nommé .png', async () => {
    const res = await enAdmin(request(app).post(`/api/etablissements/${sahel.id}/logo`))
      .attach('logo', Buffer.from('<svg onload="alert(1)">'), { filename: 'logo.png', contentType: 'image/png' });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /PNG, JPEG ou WebP/);
  });

  test('le logo envoyé est servi publiquement et annoncé dans l\'habillage', async () => {
    const envoi = await enAdmin(request(app).post(`/api/etablissements/${sahel.id}/logo`))
      .attach('logo', PNG, { filename: 'logo.png', contentType: 'image/png' });
    assert.equal(envoi.status, 200, JSON.stringify(envoi.body));
    const { body } = await request(app).get('/api/etablissements/courant').set('Host', 'sahel.medconnect.sn');
    assert.match(body.logo, /^\/api\/etablissements\/sahel\/logo\?v=\d+$/);
    const image = await request(app).get(body.logo).buffer(true).parse((r, cb) => {
      const m = []; r.on('data', (c) => m.push(c)); r.on('end', () => cb(null, Buffer.concat(m)));
    });
    assert.equal(image.status, 200);
    assert.equal(image.headers['content-type'], 'image/png');
    assert.deepEqual(image.body, PNG);
  });

  test("le manifeste d'installation porte le nom, la couleur et le logo de l'établissement", async () => {
    const sahelM = await request(app).get('/manifest.webmanifest').set('Host', 'sahel.medconnect.sn');
    assert.equal(sahelM.status, 200);
    const m = JSON.parse(sahelM.text);
    assert.equal(m.name, 'Clinique du Sahel');
    assert.equal(m.theme_color, '#0f766e');
    assert.match(m.icons[0].src, /\/api\/etablissements\/sahel\/logo/);

    const defaut = JSON.parse((await request(app).get('/manifest.webmanifest').set('Host', 'medconnectsn.vercel.app')).text);
    assert.equal(defaut.name, 'MedConnect');
    assert.equal(defaut.icons[0].src, '/icons/icon-192.png');
  });
});
