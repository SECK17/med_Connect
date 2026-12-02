// Téléphone : barre de raccourcis du bas, bandeau d'installation, notifications absentes (iPhone).
import { describe, test, expect, vi, afterEach } from "vitest";
import { render, screen, renderHook } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { Home, Calendar, MessageSquare, FolderOpen, User, Bell } from "lucide-react";
import BarreOnglets from "./BarreOnglets.jsx";

const ELEMENTS = [
  { cle: "accueil", label: "Tableau de bord", court: "Accueil", icon: Home },
  { cle: "rendezvous", label: "Mes rendez-vous", court: "Rendez-vous", icon: Calendar },
  { cle: "messages", label: "Messages", icon: MessageSquare },
  { cle: "dossier", label: "Dossier médical", court: "Dossier", icon: FolderOpen },
  { cle: "alertes", label: "Alertes", icon: Bell },
  { cle: "profil", label: "Mon profil", icon: User },
];
const PRINCIPAUX = ["accueil", "rendezvous", "messages", "dossier"];

describe("Barre de raccourcis du bas", () => {
  test("affiche les raccourcis principaux (libellés courts), le badge et « Plus »", () => {
    render(<MemoryRouter initialEntries={["/messages"]}>
      <BarreOnglets elements={ELEMENTS} principaux={PRINCIPAUX} badges={{ messages: 3 }} onDeconnexion={() => {}} />
    </MemoryRouter>);
    const barre = screen.getByRole("navigation", { name: "Raccourcis" });
    for (const t of ["Accueil", "Rendez-vous", "Messages", "Dossier", "Plus"]) expect(barre).toHaveTextContent(t);
    expect(barre).not.toHaveTextContent("Mon profil");
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Messages/ })).toHaveAttribute("href", "/messages");
  });

  test("« Plus » ouvre les autres pages et la déconnexion", async () => {
    const deconnexion = vi.fn();
    render(<MemoryRouter>
      <BarreOnglets elements={ELEMENTS} principaux={PRINCIPAUX} titre="Espace patient" onDeconnexion={deconnexion} />
    </MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: /Plus/ }));
    const panneau = screen.getByRole("dialog", { name: "Espace patient" });
    expect(panneau).toHaveTextContent("Alertes");
    expect(panneau).toHaveTextContent("Mon profil");
    expect(panneau).not.toHaveTextContent("Dossier médical"); // déjà dans la barre
    await userEvent.click(screen.getByRole("button", { name: /Se déconnecter/ }));
    expect(deconnexion).toHaveBeenCalledOnce();
  });

  test("mode section (super admin) : un toucher change de section", async () => {
    const choisir = vi.fn();
    render(<BarreOnglets elements={ELEMENTS} principaux={PRINCIPAUX} actif="accueil" onChoisir={choisir} />);
    expect(screen.getByRole("button", { name: /Accueil/ })).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", { name: /Dossier/ }));
    expect(choisir).toHaveBeenCalledWith("dossier");
    await userEvent.click(screen.getByRole("button", { name: /Plus/ }));
    await userEvent.click(screen.getByRole("button", { name: /Mon profil/ }));
    expect(choisir).toHaveBeenLastCalledWith("profil");
  });
});

describe("Bandeau d'installation", () => {
  const ua = Object.getOwnPropertyDescriptor(window.navigator, "userAgent");
  afterEach(() => {
    if (ua) Object.defineProperty(window.navigator, "userAgent", ua);
    else delete window.navigator.userAgent;
    vi.resetModules();
  });
  const simulerIphone = () => Object.defineProperty(window.navigator, "userAgent", {
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1", configurable: true,
  });

  test("iPhone : explique Partager → Sur l'écran d'accueil ; « Plus tard » le cache", async () => {
    simulerIphone();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    const { default: BandeauInstallation } = await import("./BandeauInstallation.jsx");
    render(<BandeauInstallation />);
    expect(screen.getByRole("dialog", { name: "Installer MedConnect" })).toHaveTextContent("Sur l'écran d'accueil");
    await userEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(localStorage.getItem("medconnect_installation_refusee")).not.toBeNull();
  });

  test("déjà installée : rien ne s'affiche", async () => {
    simulerIphone();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }); // display-mode: standalone
    const { default: BandeauInstallation } = await import("./BandeauInstallation.jsx");
    render(<BandeauInstallation />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("Android : bouton « Installer » quand le navigateur le permet", async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    const { default: BandeauInstallation } = await import("./BandeauInstallation.jsx");
    render(<BandeauInstallation />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const evt = new Event("beforeinstallprompt");
    evt.prompt = vi.fn();
    evt.userChoice = Promise.resolve({ outcome: "accepted" });
    const { act } = await import("@testing-library/react");
    await act(async () => { window.dispatchEvent(evt); });
    await userEvent.click(screen.getByRole("button", { name: "Installer" }));
    expect(evt.prompt).toHaveBeenCalledOnce();
  });
});

describe("Notifications sur iPhone (Safari, site non installé)", () => {
  test("l'absence de l'API Notification ne fait plus planter l'espace médecin", async () => {
    const sauvegarde = window.Notification;
    delete window.Notification;
    try {
      const { usePushNotifications } = await import("../hooks/usePushNotifications.js");
      const { result } = renderHook(() => usePushNotifications());
      expect(result.current.permission).toBe("unsupported");
    } finally {
      if (sauvegarde) window.Notification = sauvegarde;
    }
  });
});
