// Interrogation régulière du serveur (messagerie).
// Le site est hébergé sur Vercel, qui ne garde pas de connexion ouverte avec le navigateur :
// les nouveautés sont redemandées toutes les quelques secondes.
// En pause quand l'onglet est caché, et relancée dès qu'il redevient visible.
import { useEffect, useRef } from "react";

export function useInterrogation(fn, delaiMs, actif = true) {
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });

  useEffect(() => {
    if (!actif) return;
    const tic = () => { if (document.visibilityState === "visible") fnRef.current(); };
    const id = setInterval(tic, delaiMs);
    const auRetour = () => { if (document.visibilityState === "visible") fnRef.current(); };
    document.addEventListener("visibilitychange", auRetour);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", auRetour); };
  }, [delaiMs, actif]);
}

/** Fusionne les messages récents reçus avec ceux déjà affichés (modifiés, supprimés, nouveaux). */
export function fusionnerMessages(affiches, recents) {
  if (!recents.length) return affiches;
  const parId = new Map(recents.map((m) => [m.id, m]));
  const misAJour = affiches.map((m) => parId.get(m.id) ?? m);
  const connus = new Set(affiches.map((m) => m.id));
  const nouveaux = recents.filter((m) => !connus.has(m.id));
  if (!nouveaux.length && misAJour.every((m, i) => m === affiches[i] || memeMessage(m, affiches[i]))) {
    return affiches; // rien n'a changé : pas de nouveau rendu
  }
  return [...misAJour, ...nouveaux].sort((a, b) => a.id - b.id);
}

const memeMessage = (a, b) =>
  a.contenu === b.contenu && a.supprime === b.supprime && a.modifie === b.modifie;
