// tests/pageEtablissement.test.js — page du site envoyée déjà au nom et au logo d'une clinique
// (aperçu ?etablissement=…), pour que le téléphone installe l'application avec la bonne icône.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { habiller } = require('../src/services/pageEtablissement');

const INDEX = fs.readFileSync(path.join(__dirname, '../../frontend/index.html'), 'utf8');
const YK = { slug: 'clinique-yaye-khady', nom: 'Clinique Yaye Khady', couleur: '#b51a00', logo: 'yk.png', updated_at: '2026-12-01T00:00:00Z' };

test("nom, logo, icône d'écran d'accueil et manifeste de la clinique, plus rien de MedConnect", () => {
  const h = habiller(INDEX, YK);
  assert.match(h, /<title>Clinique Yaye Khady<\/title>/);
  assert.match(h, /<meta name="apple-mobile-web-app-title" content="Clinique Yaye Khady" \/>/);
  assert.match(h, /<link rel="apple-touch-icon" href="\/api\/etablissements\/clinique-yaye-khady\/icone\?v=\d+&amp;taille=180" \/>/);
  assert.match(h, /<link rel="icon" href="\/api\/etablissements\/clinique-yaye-khady\/logo\?v=\d+" \/>/);
  assert.match(h, /<link rel="manifest" href="\/manifest.webmanifest\?etablissement=clinique-yaye-khady" \/>/);
  assert.match(h, /<meta name="theme-color" content="#b51a00" \/>/);
  assert.doesNotMatch(h, /favicon|apple-touch-icon\.png|content="MedConnect"|<title>MedConnect/);
  assert.equal((h.match(/rel="apple-touch-icon"/g) || []).length, 1);
});

test('le nom est échappé (pas de HTML injecté)', () => {
  const h = habiller(INDEX, { ...YK, nom: 'A <script>x</script> & "B"' });
  assert.ok(!h.includes('<script>x'));
  assert.match(h, /<title>A &lt;script&gt;x&lt;\/script&gt; &amp; &quot;B&quot;<\/title>/);
});
