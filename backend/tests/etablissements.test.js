// tests/etablissements.test.js — marque blanche : habillage par adresse, logo, manifeste, gestion
const h = require('./helpers');
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

// Vraie image PNG (4×2 pixels, fond transparent) : comme un logo réel, plus large que haut
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVR4nGM4wcDAgIxROCABAHPCBkEqbKlfAAAAAElFTkSuQmCC', 'base64');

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
    assert.deepEqual(res.body, { slug: 'medconnect', nom: 'MedConnect', couleur: null, logo: null, icone: null, marqueMedConnect: true });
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
    assert.deepEqual(Object.keys(res.body).sort(), ['couleur', 'icone', 'logo', 'marqueMedConnect', 'nom', 'slug']);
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

    // Icône de l'écran d'accueil : carrée, sur fond blanc opaque, fabriquée à partir du logo
    assert.match(body.icone, /^\/api\/etablissements\/sahel\/icone\?v=\d+&taille=180$/);
    const icone = await request(app).get(body.icone).buffer(true).parse((r, cb) => {
      const m = []; r.on('data', (c) => m.push(c)); r.on('end', () => cb(null, Buffer.concat(m)));
    });
    assert.equal(icone.status, 200);
    assert.equal(icone.headers['content-type'], 'image/png');
    const meta = await require('sharp')(icone.body).metadata();
    assert.deepEqual([meta.width, meta.height], [180, 180]);
    const coin = await require('sharp')(icone.body).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    assert.deepEqual([...coin], [255, 255, 255], 'coin blanc, pas transparent (sinon noir sur iPhone)');
  });

  test("le manifeste d'installation porte le nom, la couleur et le logo de l'établissement", async () => {
    const sahelM = await request(app).get('/manifest.webmanifest').set('Host', 'sahel.medconnect.sn');
    assert.equal(sahelM.status, 200);
    const m = JSON.parse(sahelM.text);
    assert.equal(m.name, 'Clinique du Sahel');
    assert.equal(m.theme_color, '#0f766e');
    assert.deepEqual(m.icons.map((i) => [i.sizes, i.purpose]), [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]);
    assert.match(m.icons[0].src, /\/api\/etablissements\/sahel\/icone\?v=\d+&taille=192$/);
    assert.match(m.icons[2].src, /&taille=512&masque=1$/);
    assert.equal(m.start_url, '/');
    // Aperçu : application distincte de MedConnect, qui démarre sur la connexion de la clinique
    const apercu = JSON.parse((await request(app).get('/manifest.webmanifest?etablissement=sahel').set('Host', 'medconnectsn.vercel.app')).text);
    assert.equal(apercu.id, '/?etablissement=sahel');
    assert.equal(apercu.start_url, '/login?etablissement=sahel');

    const defaut = JSON.parse((await request(app).get('/manifest.webmanifest').set('Host', 'medconnectsn.vercel.app')).text);
    assert.equal(defaut.name, 'MedConnect');
    assert.equal(defaut.icons[0].src, '/icons/icon-192.png');
  });
});
