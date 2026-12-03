// Couleur de marque : les classes « blue-* » (utilisées partout dans l'interface) suivent la
// couleur de l'établissement affiché (marque blanche). Les valeurs sont des variables CSS,
// réglées par src/etablissement.js ; par défaut, c'est le bleu MedConnect (index.css).
const marque = (teinte) => `rgb(var(--marque-${teinte}) / <alpha-value>)`;
const TEINTES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        blue: Object.fromEntries(TEINTES.map((t) => [t, marque(t)])),
      },
    },
  },
  plugins: [],
}
