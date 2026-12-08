// Section « Hôpital d'exercice » : l'hôpital du médecin, en lecture seule.
// Le médecin est rattaché à son hôpital par l'administrateur de son établissement : c'est lui
// qui gère un éventuel changement.
import { Building2 } from "lucide-react";

export default function HopitalExercice({ hopital }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="flex items-center gap-2 text-[14px] font-semibold text-gray-900 mb-4">
        <Building2 size={14} className="text-blue-600" /> Hôpital d'exercice
      </div>
      <label className="text-[12px] font-medium text-gray-500 uppercase tracking-wide block mb-1">Hôpital / Clinique</label>
      <div className="flex items-center gap-2 text-[13px] text-gray-900 py-2 border-b border-gray-100">
        <Building2 size={12} className="text-gray-400" /> {hopital || "—"}
      </div>
      <p className="text-[11px] text-gray-400 mt-1.5">
        Pour changer d'hôpital, adressez-vous à l'administrateur de votre établissement.
      </p>
    </div>
  );
}
