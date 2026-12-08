// Marque blanche : habillage de l'établissement (couleurs, nom, logo, aperçu).
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const reponse = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });

// Contraste WCAG avec le blanc, pour vérifier la lisibilité des boutons
const contraste = ([r, g, b]) => {
  const l = [r, g, b].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] + 0.05);
};

beforeEach(() => {
  vi.resetModules();
  document.documentElement.removeAttribute("style");
  document.head.innerHTML = '<link rel="icon" href="/favicon.svg"><link rel="manifest" href="/manifest.webmanifest">';
  window.history.replaceState(null, "", "/");
});

describe("Teintes de la couleur de l'établissement", () => {
  test("une couleur trop claire est assombrie : le texte blanc des boutons reste lisible", async () => {
    const { teintes } = await import("./etablissement.js");
    for (const couleur of ["#ffd60a", "#7dd3fc", "#0f766e", "#1d4ed8"]) {
      const t = teintes(couleur);
      expect(contraste(t[600]), couleur).toBeGreaterThanOrEqual(4.5);
      // Du plus clair au plus foncé
      const lum = [50, 100, 300, 600, 900].map((k) => t[k].reduce((a, b) => a + b, 0));
      expect([...lum].sort((a, b) => b - a)).toEqual(lum);
    }
  });
});

describe("Chargement de l'habillage", () => {
  test("clinique : couleur, nom de l'onglet, logo et nom affichés", async () => {
    vi.spyOn(window, "fetch").mockResolvedValue(reponse({
      slug: "sahel", nom: "Clinique du Sahel", couleur: "#0f766e", logo: "/api/etablissements/sahel/logo?v=1",
      icone: "/api/etablissements/sahel/icone?v=1&taille=180", marqueMedConnect: false,
    }));
    const { chargerEtablissement } = await import("./etablissement.js");
    const { NomEtablissement, LogoEtablissement } = await import("./components/Marque.jsx");
    await chargerEtablissement();

    expect(document.title).toBe("Clinique du Sahel");
    expect(document.documentElement.style.getPropertyValue("--marque-600")).toBe("15 118 110");
    // Écran d'accueil de l'iPhone : l'icône carrée sur fond blanc, pas le logo brut
    expect(document.head.querySelector('link[rel="apple-touch-icon"]').getAttribute("href")).toContain("/api/etablissements/sahel/icone");

    const { container } = render(<p><LogoEtablissement className="w-8" /> <NomEtablissement /></p>);
    expect(screen.getByText("Clinique du Sahel")).toBeInTheDocument();
    expect(container.querySelector("img").getAttribute("src")).toContain("/api/etablissements/sahel/logo");
    expect(container).not.toHaveTextContent("MedConnect");
  });

  test("aperçu ?etablissement= : transmis à l'API et au manifeste d'installation", async () => {
    window.history.replaceState(null, "", "/login?etablissement=Sahel");
    const fetch = vi.spyOn(window, "fetch").mockResolvedValue(reponse({
      slug: "sahel", nom: "Clinique du Sahel", couleur: null, logo: null, marqueMedConnect: false,
    }));
    const { chargerEtablissement } = await import("./etablissement.js");
    await chargerEtablissement();
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/etablissements\/courant\?etablissement=sahel$/);
    expect(document.head.querySelector('link[rel="manifest"]').getAttribute("href")).toBe("/manifest.webmanifest?etablissement=sahel");
  });

  test("application installée sur le téléphone : elle reste celle de la clinique d'un lancement à l'autre", async () => {
    const standalone = (actif) => { window.matchMedia = (q) => ({ matches: actif && q.includes("standalone") }); };
    const sahel = () => reponse({ slug: "sahel", nom: "Clinique du Sahel", couleur: null, logo: null, marqueMedConnect: false });
    try {
      standalone(true);
      // 1er lancement (adresse de départ du manifeste)
      window.history.replaceState(null, "", "/?etablissement=sahel");
      vi.spyOn(window, "fetch").mockResolvedValue(sahel());
      await (await import("./etablissement.js")).chargerEtablissement();

      // Relancée plus tard sans le paramètre (ex. depuis une notification), session vidée
      sessionStorage.clear();
      vi.resetModules();
      window.history.replaceState(null, "", "/dashboard/admin-hopital/accueil");
      const fetch = vi.spyOn(window, "fetch").mockResolvedValue(sahel());
      await (await import("./etablissement.js")).chargerEtablissement();
      expect(fetch.mock.calls.at(-1)[0]).toMatch(/\?etablissement=sahel$/);

      // Dans le navigateur (pas l'application installée), rien n'est imposé
      sessionStorage.clear();
      vi.resetModules();
      standalone(false);
      const f2 = vi.spyOn(window, "fetch").mockResolvedValue(sahel());
      await (await import("./etablissement.js")).chargerEtablissement();
      expect(f2.mock.calls.at(-1)[0]).toMatch(/\/courant$/);
    } finally {
      delete window.matchMedia;
      localStorage.clear();
      sessionStorage.clear();
    }
  });

  test("serveur injoignable : MedConnect par défaut, sans erreur", async () => {
    vi.spyOn(window, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    const { chargerEtablissement } = await import("./etablissement.js");
    const { NomEtablissement } = await import("./components/Marque.jsx");
    const e = await chargerEtablissement();
    expect(e.nom).toBe("MedConnect");
    expect(document.documentElement.style.getPropertyValue("--marque-600")).toBe("");
    render(<p><NomEtablissement /></p>);
    expect(screen.getByText("Connect")).toBeInTheDocument();
  });
});
