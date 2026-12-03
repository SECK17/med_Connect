// Étape 4 : espace du super admin (chiffres, hôpitaux et administrateurs d'un client, comptes par établissement).
import { describe, test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import HopitauxClient, { ChiffresEtablissement } from "./HopitauxClient.jsx";
import Utilisateurs from "./Utilisateurs.jsx";

const reponse = (corps, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => vi.restoreAllMocks());

const FICHE = {
  id: 2, nom: "Clinique du Sahel",
  stats: { hopitaux: 1, patients: 3, donneurs: 0, medecins: 2, admins: 1, enAttente: 2 },
  hopitaux: [{ id: 7, nom: "Sahel Plateau", type: "Clinique", ville: "Dakar",
    admins: [{ id: 1, userId: 9, nom: "Mariama Sy", email: "mariama@sahel.sn", actif: false }] }],
};

describe("Fiche d'un établissement client", () => {
  test("chiffres : pluriels et invitations en attente", () => {
    render(<ChiffresEtablissement stats={FICHE.stats} />);
    expect(screen.getByText(/hôpital$/)).toBeInTheDocument();
    expect(screen.getByText(/médecins/)).toBeInTheDocument();
    expect(screen.getByText(/invitations en attente/)).toBeInTheDocument();
  });

  test("affiche les hôpitaux et ajoute un hôpital avec son administrateur", async () => {
    const fetch = vi.spyOn(window, "fetch")
      .mockResolvedValueOnce(reponse(FICHE))
      .mockResolvedValueOnce(reponse({ message: "« Annexe » créé. Invitation envoyée à a@sahel.sn." }, 201))
      .mockResolvedValue(reponse(FICHE));
    const showToast = vi.fn();
    render(<HopitauxClient etablissementId={2} showToast={showToast} />);

    expect(await screen.findByText("Sahel Plateau")).toBeInTheDocument();
    expect(screen.getByText(/invitation envoyée/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ajouter un hôpital/ }));
    fireEvent.change(screen.getByLabelText(/Nom de l'hôpital/), { target: { value: "Annexe" } });
    fireEvent.change(screen.getByLabelText(/Administrateur \*/), { target: { value: "Awa" } });
    fireEvent.change(screen.getByLabelText(/Son email/), { target: { value: "a@sahel.sn" } });
    fireEvent.click(screen.getByRole("button", { name: /Créer et inviter/ }));

    await waitFor(() => expect(showToast).toHaveBeenCalledWith("« Annexe » créé. Invitation envoyée à a@sahel.sn."));
    const [url, options] = fetch.mock.calls[1];
    expect(url).toMatch(/\/api\/etablissements\/2\/hopitaux$/);
    expect(JSON.parse(options.body)).toEqual({
      hopital: { nom: "Annexe", type: "Clinique", ville: "" },
      admin: { nom: "Awa", email: "a@sahel.sn", telephone: "" },
    });
  });
});

describe("Comptes de la plateforme", () => {
  test("établissement du compte, invitation en attente, filtre par établissement", () => {
    const setUserEtab = vi.fn();
    const u = { id: 1, nom: "Binta", email: "b@sahel.sn", role: "patient", actif: false, etablissement: { id: 2, nom: "Clinique du Sahel" } };
    render(<Utilisateurs stats={{}} userFilter="tous" setUserFilter={() => {}} userSearch="" setUserSearch={() => {}}
      userEtab="tous" setUserEtab={setUserEtab}
      etablissementsUsers={[{ id: 1, nom: "MedConnect" }, { id: 2, nom: "Clinique du Sahel" }]}
      loading={false} filteredUsers={[u]} hopitalAdmins={[]} hopitaux={[]}
      handleValidate={() => {}} setRejectModal={() => {}} setDeleteModal={() => {}} />);
    expect(screen.getByText("Invitation en attente")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Établissement"), { target: { value: "2" } });
    expect(setUserEtab).toHaveBeenCalledWith("2");
    expect(screen.getAllByText("Clinique du Sahel").length).toBeGreaterThan(1);
  });
});
