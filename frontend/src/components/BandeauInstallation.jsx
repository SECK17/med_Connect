// Bandeau « Installer <nom de l'établissement> » sur téléphone.
// Android : bouton qui ouvre la fenêtre d'installation du navigateur.
// iPhone : explication (Partager → Sur l'écran d'accueil), Safari n'ayant pas de bouton automatique.
// Caché si l'application est déjà installée, ou pendant 30 jours après « Plus tard ».
import { useEffect, useState } from "react";
import { Share, PlusSquare, X } from "lucide-react";
import { estInstallee, estAppareilApple, surInvitation, installer } from "../pwa.js";
import { LogoEtablissement, NomEtablissement } from "./Marque.jsx";
import { useEtablissement } from "../etablissement.js";

const CLE = "medconnect_installation_refusee";
const DELAI_MS = 30 * 24 * 3600 * 1000;

const refuseeRecemment = () => {
  const t = parseInt(localStorage.getItem(CLE) || "0", 10);
  return Date.now() - t < DELAI_MS;
};

export default function BandeauInstallation() {
  const { nom } = useEtablissement();
  const [android, setAndroid] = useState(false);
  const [masque, setMasque] = useState(() => estInstallee() || refuseeRecemment());
  const iphone = !masque && estAppareilApple();

  useEffect(() => surInvitation((inv) => setAndroid(!!inv)), []);

  if (masque || (!android && !iphone)) return null;

  const plusTard = () => {
    localStorage.setItem(CLE, String(Date.now()));
    setMasque(true);
  };

  return (
    <div
      role="dialog"
      aria-label={`Installer ${nom}`}
      className="md:hidden fixed left-3 right-3 z-[60] bg-white rounded-2xl shadow-2xl border border-gray-100 p-3.5 flex items-start gap-3"
      style={{ bottom: "calc(0.75rem + var(--barre, 0px))" }}
    >
      <LogoEtablissement className="w-11 h-11 rounded-xl flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-bold text-gray-900">Installer <NomEtablissement simple /></p>
        {android ? (
          <p className="text-[12px] text-gray-500 leading-snug mt-0.5">
            Ajoutez l'application à votre écran d'accueil pour l'ouvrir en un geste.
          </p>
        ) : (
          <p className="text-[12px] text-gray-500 leading-snug mt-0.5">
            Dans Safari, touchez <Share size={13} className="inline -mt-0.5 text-blue-600" aria-label="Partager" />{" "}
            <strong>Partager</strong>, puis{" "}
            <PlusSquare size={13} className="inline -mt-0.5 text-blue-600" aria-hidden="true" />{" "}
            <strong>Sur l'écran d'accueil</strong>.
          </p>
        )}
        <div className="flex gap-2 mt-2.5">
          {android && (
            <button
              onClick={async () => { if (await installer()) setMasque(true); }}
              className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-[13px] font-semibold"
            >
              Installer
            </button>
          )}
          <button onClick={plusTard} className="px-3 py-2 rounded-xl text-[13px] font-medium text-gray-500">
            Plus tard
          </button>
        </div>
      </div>
      <button onClick={plusTard} aria-label="Fermer" className="w-8 h-8 -mr-1 -mt-1 rounded-lg flex items-center justify-center text-gray-400">
        <X size={16} />
      </button>
    </div>
  );
}
