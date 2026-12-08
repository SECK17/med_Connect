// etablissement.js — habillage « marque blanche » de l'établissement (clinique, hôpital).
//
// Au démarrage (main.jsx), on demande au serveur quel établissement correspond à l'adresse
// du site (sous-domaine ou domaine propre), puis on applique :
//   - sa couleur : toutes les classes Tailwind « blue-* » en dépendent (tailwind.config.js) ;
//   - son nom : titre de l'onglet, nom de l'application installée ;
//   - son logo : icône de l'onglet et de l'écran d'accueil du téléphone.
// Sans établissement particulier, c'est MedConnect (bleu, logo MedConnect).
//
// Aperçu avant d'avoir un domaine : ouvrir le site avec ?etablissement=<identifiant>.
import { useSyncExternalStore } from "react";
import { API_URL } from "./config.js";

export const MEDCONNECT = {
  slug: "medconnect", nom: "MedConnect", couleur: null, logo: null, marqueMedConnect: true,
};
export const CLE_APERCU = "medconnect_apercu_etablissement";

let actuel = MEDCONNECT;
const abonnes = new Set();

const appliInstallee = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

/**
 * Identifiant demandé en aperçu (?etablissement=…), gardé pendant la visite.
 * Dans l'application installée sur le téléphone, il est aussi gardé d'un lancement à l'autre :
 * l'application d'une clinique reste celle de la clinique, même ouverte depuis une notification.
 */
function apercuDemande() {
  try {
    const p = new URLSearchParams(window.location.search).get("etablissement");
    if (p) {
      sessionStorage.setItem(CLE_APERCU, p.toLowerCase());
      if (appliInstallee()) localStorage.setItem(CLE_APERCU, p.toLowerCase());
    } else if (!sessionStorage.getItem(CLE_APERCU) && appliInstallee()) {
      const garde = localStorage.getItem(CLE_APERCU);
      if (garde) sessionStorage.setItem(CLE_APERCU, garde);
    }
    return sessionStorage.getItem(CLE_APERCU) || "";
  } catch {
    return "";
  }
}

// ── Couleurs ─────────────────────────────────────────────────
const versRvb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const melanger = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const BLANC = [255, 255, 255];
const NOIR = [0, 0, 0];

// Contraste avec le blanc (WCAG) : le texte blanc des boutons doit rester lisible
const luminance = (rvb) => {
  const [r, g, b] = rvb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrasteAvecBlanc = (rvb) => 1.05 / (luminance(rvb) + 0.05);

/** Teintes 50 à 950 à partir de la couleur de l'établissement (utilisée comme 600). */
export function teintes(hex) {
  let base = versRvb(hex);
  // Couleur trop claire : assombrie juste assez pour un contraste de 4,5 avec le texte blanc
  for (let i = 0; i < 20 && contrasteAvecBlanc(base) < 4.5; i++) base = melanger(base, NOIR, 0.08);
  const clair = { 50: 0.95, 100: 0.88, 200: 0.76, 300: 0.6, 400: 0.38, 500: 0.16 };
  const fonce = { 700: 0.16, 800: 0.32, 900: 0.46, 950: 0.64 };
  const t = { 600: base };
  for (const [k, v] of Object.entries(clair)) t[k] = melanger(base, BLANC, v);
  for (const [k, v] of Object.entries(fonce)) t[k] = melanger(base, NOIR, v);
  return t;
}

function appliquerCouleur(hex) {
  const style = document.documentElement.style;
  if (!hex) {
    // Bleu MedConnect : valeurs par défaut de index.css
    for (const k of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) style.removeProperty(`--marque-${k}`);
    return;
  }
  for (const [k, rvb] of Object.entries(teintes(hex))) style.setProperty(`--marque-${k}`, rvb.join(" "));
}

// ── En-tête de la page (onglet, icônes, installation) ───────
function lien(rel, attrs = {}) {
  let el = document.head.querySelector(`link[rel="${rel}"]${attrs.sizes ? `[sizes="${attrs.sizes}"]` : ""}`);
  if (!el) { el = document.createElement("link"); el.rel = rel; document.head.appendChild(el); }
  return el;
}
function meta(nom) {
  let el = document.head.querySelector(`meta[name="${nom}"]`);
  if (!el) { el = document.createElement("meta"); el.name = nom; document.head.appendChild(el); }
  return el;
}

function appliquerEnTete(e, apercu) {
  document.title = e.nom;
  meta("apple-mobile-web-app-title").content = e.nom;
  if (e.couleur) meta("theme-color").content = e.couleur;
  if (e.logo) {
    for (const el of document.head.querySelectorAll('link[rel="icon"]')) el.remove();
    const icone = lien("icon"); icone.type = ""; icone.href = e.logo;
    // Écran d'accueil de l'iPhone : icône carrée sur fond blanc (le logo brut y deviendrait noir)
    lien("apple-touch-icon").href = e.icone || e.logo;
  }
  // Le manifeste (nom et icône de l'application installée) suit l'établissement de l'adresse ;
  // en aperçu, on lui transmet l'identifiant demandé.
  if (apercu) lien("manifest").href = `/manifest.webmanifest?etablissement=${encodeURIComponent(apercu)}`;
}

/** Appliqué au démarrage, avant le premier affichage. Ne lève jamais : MedConnect par défaut. */
export async function chargerEtablissement() {
  const apercu = apercuDemande();
  try {
    const q = apercu ? `?etablissement=${encodeURIComponent(apercu)}` : "";
    const res = await fetch(`${API_URL}/api/etablissements/courant${q}`);
    if (res.ok) {
      const e = await res.json();
      // Les adresses de logo sont relatives à l'API
      actuel = {
        ...MEDCONNECT, ...e,
        logo: e.logo ? `${API_URL}${e.logo}` : null,
        icone: e.icone ? `${API_URL}${e.icone}` : null,
      };
    }
  } catch {
    /* serveur injoignable : on garde MedConnect */
  }
  appliquerCouleur(actuel.couleur);
  appliquerEnTete(actuel, actuel.marqueMedConnect ? "" : apercu);
  abonnes.forEach((fn) => fn());
  return actuel;
}

/** Identifiant de l'établissement affiché en aperçu (sans domaine), ou "". */
export const apercuActuel = () => {
  try { return sessionStorage.getItem(CLE_APERCU) || ""; } catch { return ""; }
};

/** L'établissement affiché (nom, logo, couleur). */
export function useEtablissement() {
  return useSyncExternalStore(
    (fn) => { abonnes.add(fn); return () => abonnes.delete(fn); },
    () => actuel,
  );
}

export const etablissementActuel = () => actuel;
