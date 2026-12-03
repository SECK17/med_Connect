// Étape 3 : comptes créés par l'admin de l'hôpital (invitation), inscription libre fermée.
import { describe, test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ModaleNouveauCompte from "./ModaleNouveauCompte.jsx";
import ResetPassword from "../auth/ResetPassword.jsx";
import Login from "../auth/Login.jsx";

const reponse = (corps, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.restoreAllMocks());

describe("Nouveau compte (admin d'hôpital)", () => {
  test("médecin : envoie le formulaire sans mot de passe, puis prévient", async () => {
    const fetch = vi.spyOn(window, "fetch").mockResolvedValue(reponse({ message: "Compte créé. Une invitation a été envoyée à dr@x.sn." }, 201));
    const onCree = vi.fn();
    render(<ModaleNouveauCompte role="medecin" onFermer={() => {}} onCree={onCree} />);

    expect(screen.getByText("Nouveau médecin")).toBeInTheDocument();
    expect(screen.queryByLabelText(/mot de passe/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("Nom complet *"), { target: { value: "Dr Ndiaye" } });
    fireEvent.change(screen.getByLabelText("Email *"), { target: { value: "dr@x.sn" } });
    fireEvent.change(screen.getByLabelText("Téléphone *"), { target: { value: "771234567" } });
    fireEvent.change(screen.getByLabelText("Spécialité"), { target: { value: "Cardiologue" } });
    fireEvent.click(screen.getByRole("button", { name: /Créer et envoyer l'invitation/ }));

    await waitFor(() => expect(onCree).toHaveBeenCalledWith("Compte créé. Une invitation a été envoyée à dr@x.sn."));
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/admin-hopital\/comptes$/);
    const corps = JSON.parse(options.body);
    expect(corps).toMatchObject({ role: "medecin", nom: "Dr Ndiaye", email: "dr@x.sn", specialite: "Cardiologue" });
    expect(corps.password).toBeUndefined();
  });

  test("donneur : groupe sanguin demandé ; erreur du serveur affichée", async () => {
    vi.spyOn(window, "fetch").mockResolvedValue(reponse({ message: "Un compte existe déjà avec cet email dans votre établissement." }, 409));
    render(<ModaleNouveauCompte role="donneur" onFermer={() => {}} onCree={() => {}} />);
    expect(screen.getByLabelText("Groupe sanguin *")).toBeRequired();
    fireEvent.change(screen.getByLabelText("Nom complet *"), { target: { value: "Ousmane" } });
    fireEvent.change(screen.getByLabelText("Email *"), { target: { value: "o@x.sn" } });
    fireEvent.change(screen.getByLabelText("Téléphone *"), { target: { value: "771234567" } });
    fireEvent.change(screen.getByLabelText("Groupe sanguin *"), { target: { value: "O-" } });
    fireEvent.click(screen.getByRole("button", { name: /Créer et envoyer l'invitation/ }));
    expect(await screen.findByText(/existe déjà/)).toBeInTheDocument();
  });
});

describe("Pages publiques", () => {
  test("connexion : plus de lien « S'inscrire »", () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(screen.queryByText("S'inscrire")).toBeNull();
    expect(screen.getByText(/créé par votre établissement/)).toBeInTheDocument();
  });

  test("activation du compte depuis l'invitation", async () => {
    const fetch = vi.spyOn(window, "fetch").mockResolvedValue(reponse({ message: "Compte activé. Vous pouvez maintenant vous connecter." }));
    render(<MemoryRouter initialEntries={["/activer-compte?token=abc"]}><ResetPassword invitation /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Activer mon compte" })).toBeInTheDocument();
    const champs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(champs[0], { target: { value: "monmotdepasse1" } });
    fireEvent.change(champs[1], { target: { value: "monmotdepasse1" } });
    fireEvent.click(screen.getByRole("button", { name: /Activer mon compte/ }));
    expect(await screen.findByText(/Compte activé/)).toBeInTheDocument();
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ token: "abc", password: "monmotdepasse1" });
  });
});
