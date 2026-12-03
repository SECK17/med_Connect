// Étape 5 : portail public MedConnect « Don de sang ».
import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const reponse = (corps, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
const BESOIN = {
  id: 4, groupe_sang: "A+", groupes_donneurs: ["O-", "O+", "A-", "A+"], urgence: "Critique", quantite: "3 poches",
  message: "Accident sur la VDN", created_at: "2026-12-03T10:00:00Z",
  hopital: { nom: "Sahel Plateau", ville: "Dakar", adresse: "Rue 10", telephone: "338000000" },
};

beforeEach(() => { vi.resetModules(); sessionStorage.clear(); });
afterEach(() => vi.restoreAllMocks());

const afficher = async () => {
  const { default: PortailDonSang } = await import("./PortailDonSang.jsx");
  return render(
    <MemoryRouter initialEntries={["/don-de-sang"]}>
      <Routes>
        <Route path="/don-de-sang" element={<PortailDonSang />} />
        <Route path="/login" element={<p>Page de connexion</p>} />
      </Routes>
    </MemoryRouter>,
  );
};

describe("Portail public Don de sang", () => {
  test("affiche les besoins des hôpitaux, puis inscrit un donneur", async () => {
    const fetch = vi.spyOn(window, "fetch")
      .mockResolvedValueOnce(reponse([BESOIN]))
      .mockResolvedValueOnce(reponse({ message: "Inscription enregistrée. Confirmez votre adresse email pour activer votre compte donneur." }, 201));
    await afficher();

    expect(await screen.findByText("Sahel Plateau")).toBeInTheDocument();
    expect(screen.getByText("Critique")).toBeInTheDocument();
    expect(screen.getByText("O-, O+, A-, A+")).toBeInTheDocument();
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/public\/don-de-sang$/);

    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Aliou" } });
    fireEvent.change(screen.getByLabelText("Groupe sanguin"), { target: { value: "O-" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "aliou@x.sn" } });
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "771234567" } });
    fireEvent.change(screen.getByLabelText(/Mot de passe/), { target: { value: "donneur-123" } });
    fireEvent.click(screen.getByRole("button", { name: /M'inscrire comme donneur/ }));

    expect(await screen.findByText(/Confirmez votre adresse email/)).toBeInTheDocument();
    const [url, options] = fetch.mock.calls[1];
    expect(url).toMatch(/\/api\/auth\/inscription-donneur$/);
    expect(JSON.parse(options.body)).toMatchObject({ nom: "Aliou", groupeSanguin: "O-", email: "aliou@x.sn", telephone: "771234567" });
  });

  test("aucun besoin : message d'attente", async () => {
    vi.spyOn(window, "fetch").mockResolvedValue(reponse([]));
    await afficher();
    expect(await screen.findByText(/Aucun besoin urgent/)).toBeInTheDocument();
  });

  test("sur le site d'une clinique : pas de portail public, retour à la connexion", async () => {
    vi.spyOn(window, "fetch").mockResolvedValue(reponse({ slug: "sahel", nom: "Clinique du Sahel", couleur: null, logo: null, marqueMedConnect: false }));
    const { chargerEtablissement } = await import("../../etablissement.js");
    await chargerEtablissement();
    await afficher();
    await waitFor(() => expect(screen.getByText("Page de connexion")).toBeInTheDocument());
  });
});
