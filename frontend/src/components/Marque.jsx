// Logo et nom de l'établissement affiché (marque blanche).
// MedConnect par défaut ; le nom et le logo de la clinique sur son adresse.
import { useEtablissement } from "../etablissement.js";

/** Le logo : celui de l'établissement, sinon l'icône MedConnect. */
export function LogoEtablissement({ className = "w-9 h-9 rounded-xl" }) {
  const e = useEtablissement();
  if (!e.logo) return <img src="/favicon.svg" alt="" className={className} />;
  // Logo d'une clinique : jamais déformé ni coupé, sur fond blanc s'il est transparent
  return <img src={e.logo} alt="" className={`${className} object-contain bg-white`} />;
}

/**
 * Le nom. Pour MedConnect, « Connect » prend la couleur `accent` (comme le logo complet) ;
 * pour une clinique, son nom tel quel. `simple` : texte brut, sans mise en forme.
 */
export function NomEtablissement({ accent = "text-blue-600", simple = false }) {
  const e = useEtablissement();
  if (simple || !e.marqueMedConnect) return <>{e.nom}</>;
  return <>Med<span className={accent}>Connect</span></>;
}
