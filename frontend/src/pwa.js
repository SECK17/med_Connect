// pwa.js — installation de MedConnect comme application sur le téléphone.
//
//  - Android (Chrome, Edge, Samsung Internet) : le navigateur annonce qu'il peut installer le
//    site (événement « beforeinstallprompt ») ; on garde cet événement pour proposer un bouton
//    « Installer » au bon moment.
//  - iPhone / iPad (Safari) : aucune installation automatique. Il faut passer par
//    Partager → « Sur l'écran d'accueil » ; on l'explique à l'utilisateur.

/** Enregistre le service worker (notifications, et condition d'installation sur Android). */
export function enregistrerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

/** true si le site est déjà ouvert comme application installée. */
export const estInstallee = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

/** iPhone, iPod ou iPad (y compris les iPad récents, qui se présentent comme un Mac). */
export const estAppareilApple = () => {
  const ua = window.navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
};

// L'événement d'installation peut arriver avant que React n'affiche le bandeau : on le garde ici.
let invitation = null;
const abonnes = new Set();
const prevenir = () => abonnes.forEach((fn) => fn(invitation));

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // pas de mini-bandeau automatique : on propose notre propre bouton
    invitation = e;
    prevenir();
  });
  window.addEventListener("appinstalled", () => {
    invitation = null;
    prevenir();
  });
}

/** S'abonne à la disponibilité de l'installation Android. Renvoie la fonction de désabonnement. */
export function surInvitation(fn) {
  abonnes.add(fn);
  fn(invitation);
  return () => abonnes.delete(fn);
}

/** Ouvre la fenêtre d'installation Android. Renvoie true si l'utilisateur a accepté. */
export async function installer() {
  if (!invitation) return false;
  const e = invitation;
  invitation = null;
  prevenir();
  e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
}
