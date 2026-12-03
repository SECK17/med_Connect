// Fenêtre « Nouveau compte » de l'admin d'hôpital : inscrit un médecin, un patient ou un donneur.
// Pas de mot de passe ici : la personne reçoit une invitation par email et choisit le sien.
import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { UserPlus, X, Send, AlertCircle } from "lucide-react";
import { API_URL } from "../../config.js";

const SPECIALITES = [
  "Généraliste", "Cardiologue", "Dentiste", "Gynécologue", "Pédiatre",
  "Dermatologue", "Ophtalmologue", "ORL", "Neurologue", "Pneumologue",
  "Gastro-entérologue", "Urologue", "Psychiatre", "Oncologue", "Radiologue",
  "Urgentiste", "Endocrinologue", "Rhumatologue", "Néphrologue", "Chirurgien",
];
const GROUPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const TITRES = { medecin: "Nouveau médecin", patient: "Nouveau patient", donneur: "Nouveau donneur de sang" };

const VIDE = {
  nom: "", email: "", telephone: "", dateNaissance: "", adresse: "", groupeSanguin: "", specialite: "", numeroOrdre: "",
};
const INPUT = "w-full px-3 py-2.5 border border-gray-200 rounded-xl text-[13px] bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

function Champ({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-gray-700 mb-1">{label}</span>
      {children}
    </label>
  );
}

/** role : "medecin" | "patient" | "donneur" (null = fermée). onCree(message) après succès. */
export default function ModaleNouveauCompte({ role, onFermer, onCree }) {
  const [form, setForm] = useState(VIDE);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const fermer = () => { setForm(VIDE); setErreur(""); onFermer(); };

  const soumettre = async (e) => {
    e.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      const res = await fetch(`${API_URL}/api/admin-hopital/comptes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionStorage.getItem("token")}` },
        body: JSON.stringify({ ...form, role }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = d.erreurs?.map((x) => x.message).join(" ");
        throw new Error(detail || d.message || "Création impossible.");
      }
      setForm(VIDE);
      onCree(d.message);
    } catch (err) {
      setErreur(err.message === "Failed to fetch" ? "Erreur réseau." : err.message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <AnimatePresence>
      {role && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center sm:p-4 backdrop-blur-sm"
          onClick={fermer}
        >
          <motion.div initial={{ y: 20 }} animate={{ y: 0 }} exit={{ y: 20 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-label={TITRES[role]}
            className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 sticky top-0 bg-white">
              <div className="flex items-center gap-2 font-bold text-gray-900">
                <UserPlus size={18} className="text-blue-600" /> {TITRES[role]}
              </div>
              <button type="button" onClick={fermer} aria-label="Fermer" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={soumettre} className="p-5 space-y-3">
              <p className="text-[12px] text-gray-500 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
                Une invitation sera envoyée à cette adresse email. La personne y choisira son mot de passe.
              </p>

              {erreur && (
                <div className="flex items-start gap-2 text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle size={14} className="flex-shrink-0 mt-0.5" /> {erreur}
                </div>
              )}

              <Champ label="Nom complet *">
                <input name="nom" value={form.nom} onChange={set} required maxLength={100} className={INPUT} autoComplete="off" />
              </Champ>
              <Champ label="Email *">
                <input name="email" type="email" value={form.email} onChange={set} required className={INPUT} autoComplete="off" />
              </Champ>
              <Champ label="Téléphone *">
                <input name="telephone" type="tel" value={form.telephone} onChange={set} required className={INPUT} placeholder="77 123 45 67" />
              </Champ>

              {role === "medecin" ? (
                <>
                  <Champ label="Spécialité">
                    <select name="specialite" value={form.specialite} onChange={set} className={INPUT}>
                      <option value="">—</option>
                      {SPECIALITES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Champ>
                  <Champ label="Numéro d'ordre">
                    <input name="numeroOrdre" value={form.numeroOrdre} onChange={set} maxLength={50} className={INPUT} />
                  </Champ>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Champ label="Date de naissance">
                      <input name="dateNaissance" type="date" value={form.dateNaissance} onChange={set} className={INPUT} />
                    </Champ>
                    <Champ label={role === "donneur" ? "Groupe sanguin *" : "Groupe sanguin"}>
                      <select name="groupeSanguin" value={form.groupeSanguin} onChange={set} required={role === "donneur"} className={INPUT}>
                        <option value="">—</option>
                        {GROUPES.map((g) => <option key={g}>{g}</option>)}
                      </select>
                    </Champ>
                  </div>
                  <Champ label="Adresse">
                    <input name="adresse" value={form.adresse} onChange={set} maxLength={200} className={INPUT} />
                  </Champ>
                </>
              )}

              <button type="submit" disabled={envoi}
                className="w-full h-11 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-[13px] font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors">
                {envoi
                  ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : <><Send size={14} /> Créer et envoyer l'invitation</>}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Pastille « invitation envoyée » + bouton pour la renvoyer (compte pas encore activé). */
export function InvitationEnAttente({ id, onMessage }) {
  const [envoi, setEnvoi] = useState(false);
  const renvoyer = async () => {
    setEnvoi(true);
    try {
      const res = await fetch(`${API_URL}/api/admin-hopital/comptes/${id}/inviter`, {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionStorage.getItem("token")}` },
      });
      const d = await res.json().catch(() => ({}));
      onMessage(d.message || (res.ok ? "Invitation renvoyée." : "Erreur"), res.ok ? "success" : "error");
    } catch {
      onMessage("Erreur réseau", "error");
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <div className="flex items-center gap-2 mt-2 flex-wrap">
      <span className="text-[10px] font-bold text-sky-700 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded-full">
        Invitation envoyée — pas encore activé
      </span>
      <button type="button" onClick={renvoyer} disabled={envoi}
        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50 underline">
        {envoi ? "Envoi…" : "Renvoyer"}
      </button>
    </div>
  );
}
