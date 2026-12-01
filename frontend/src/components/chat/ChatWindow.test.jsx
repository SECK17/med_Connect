// Messagerie sans Socket.io : envoi par l'API, message conservé en cas d'échec,
// nouveaux messages récupérés par interrogation régulière.
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ChatWindow from "./ChatWindow.jsx";
import { fusionnerMessages } from "../../utils/interrogation.js";
import { EVENEMENT_ERREUR } from "../../utils/erreurs.js";

const reponse = (corps, status = 200, entetes = {}) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json", ...entetes } });

const msg = (id, contenu, expediteur_id = 7, extra = {}) => ({
  id, contenu, expediteur_id, destinataire_id: expediteur_id === 5 ? 7 : 5,
  created_at: "2026-11-28T10:00:00Z", supprime: false, modifie: false, ...extra,
});

const ouvrir = () => render(<ChatWindow meId={5} interlocuteur={{ id: 7, nom: "Dr Fall", role: "medecin" }} />);

beforeEach(() => {
  sessionStorage.setItem("token", "t");
  Element.prototype.scrollIntoView = vi.fn();
});

describe("Fenêtre de discussion", () => {
  test("l'envoi passe par POST /api/messages et affiche le message enregistré", async () => {
    const fetch = vi.spyOn(window, "fetch").mockImplementation((url, options = {}) => {
      if (options.method === "POST") return Promise.resolve(reponse(msg(2, "Bonjour docteur", 5), 201));
      return Promise.resolve(reponse([msg(1, "Bonjour")], 200, { "X-Has-More": "false" }));
    });
    ouvrir();
    await screen.findByText("Bonjour");
    await userEvent.type(screen.getByPlaceholderText("Écrire un message…"), "Bonjour docteur{Enter}");
    expect(await screen.findByText("Bonjour docteur")).toBeInTheDocument();

    const [url, options] = fetch.mock.calls.find(([, o]) => o?.method === "POST");
    expect(url).toMatch(/\/api\/messages$/);
    expect(JSON.parse(options.body)).toEqual({ destinataire_id: 7, contenu: "Bonjour docteur" });
    expect(options.headers.Authorization).toBe("Bearer t");
  });

  test("refus du serveur : le texte reste dans la zone de saisie et l'erreur est signalée", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(window, "fetch").mockImplementation((url, options = {}) => {
      if (options.method === "POST") return Promise.resolve(reponse({ message: "Le message est obligatoire." }, 400));
      return Promise.resolve(reponse([]));
    });
    const erreurs = [];
    const ecoute = (e) => erreurs.push(e.detail.message);
    window.addEventListener(EVENEMENT_ERREUR, ecoute);
    ouvrir();
    await screen.findByText("Démarrez la conversation");
    const zone = screen.getByPlaceholderText("Écrire un message…");
    await userEvent.type(zone, "À ne pas perdre{Enter}");
    await waitFor(() => expect(erreurs).toEqual(["Message non envoyé : Le message est obligatoire."]));
    expect(zone).toHaveValue("À ne pas perdre");
    window.removeEventListener(EVENEMENT_ERREUR, ecoute);
  });

  test("un message reçu apparaît sans recharger la page", async () => {
    let recus = [msg(1, "Bonjour")];
    vi.spyOn(window, "fetch").mockImplementation(() => Promise.resolve(reponse(recus)));
    ouvrir();
    await screen.findByText("Bonjour");
    recus = [msg(1, "Bonjour"), msg(2, "Vos résultats sont arrivés")];
    expect(await screen.findByText("Vos résultats sont arrivés", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("fusionnerMessages", () => {
  test("ajoute les nouveaux, applique modifications et suppressions, garde les anciens", () => {
    const affiches = [msg(1, "ancien"), msg(2, "avant"), msg(3, "à supprimer")];
    const recents = [msg(2, "après", 7, { modifie: true }), msg(3, "à supprimer", 7, { supprime: true }), msg(4, "nouveau")];
    const resultat = fusionnerMessages(affiches, recents);
    expect(resultat.map((m) => [m.id, m.contenu, m.supprime])).toEqual([
      [1, "ancien", false], [2, "après", false], [3, "à supprimer", true], [4, "nouveau", false],
    ]);
  });

  test("rien de changé : renvoie le même tableau (pas de nouveau rendu)", () => {
    const affiches = [msg(1, "a"), msg(2, "b")];
    expect(fusionnerMessages(affiches, [msg(1, "a"), msg(2, "b")])).toBe(affiches);
  });
});
