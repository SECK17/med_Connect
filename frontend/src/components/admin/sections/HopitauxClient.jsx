// Fiche d'un établissement client (super admin) : ses chiffres, ses hôpitaux et leurs
// administrateurs, et l'ajout d'un hôpital avec son administrateur en une seule fois
// (l'administrateur reçoit une invitation par email pour choisir son mot de passe).
import { useEffect, useState } from "react";
import { Building2, Plus, Loader2, ShieldCheck, Mail, X } from "lucide-react";
import { API_URL } from "../../../config.js";

const TYPES = ["Clinique", "Hôpital", "CHU", "Centre"];
const VIDE = { hopNom: "", type: "Clinique", ville: "", nom: "", email: "", telephone: "" };
const CHAMP = "w-full px-3 py-2 border border-gray-200 rounded-lg text-[13px] focus:outline-none focus:border-indigo-400";

const appeler = (chemin, options = {}) => fetch(`${API_URL}/api/etablissements${chemin}`, {
  ...options,
  headers: {
    Authorization: `Bearer ${sessionStorage.getItem("token")}`,
    ...(options.body ? { "Content-Type": "application/json" } : {}),
  },
});

/** Chiffres compacts d'un établissement (cartes et fiche). */
export function ChiffresEtablissement({ stats }) {
  if (!stats) return null;
  const elements = [
    ["hôpital", "hôpitaux", stats.hopitaux],
    ["médecin", "médecins", stats.medecins],
    ["patient", "patients", stats.patients],
    ["donneur", "donneurs", stats.donneurs],
  ];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500">
      {elements.map(([un, plusieurs, n]) => (
        <span key={un}><strong className="text-gray-800">{n}</strong> {n > 1 ? plusieurs : un}</span>
      ))}
      {stats.enAttente > 0 && (
        <span className="text-sky-700"><strong>{stats.enAttente}</strong> invitation{stats.enAttente > 1 ? "s" : ""} en attente</span>
      )}
    </div>
  );
}

export default function HopitauxClient({ etablissementId, showToast, onChange }) {
  const [fiche, setFiche] = useState(null);
  const [form, setForm] = useState(null); // null = formulaire fermé
  const [envoi, setEnvoi] = useState(false);

  const charger = () => appeler(`/${etablissementId}`)
    .then((r) => (r.ok ? r.json() : null))
    .then(setFiche)
    .catch(() => setFiche(null));
  useEffect(() => { charger(); }, [etablissementId]);

  const set = (cle) => (e) => setForm((f) => ({ ...f, [cle]: e.target.value }));

  const ajouter = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    try {
      const res = await appeler(`/${etablissementId}/hopitaux`, {
        method: "POST",
        body: JSON.stringify({
          hopital: { nom: form.hopNom, type: form.type, ville: form.ville },
          admin: { nom: form.nom, email: form.email, telephone: form.telephone },
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.erreurs?.map((x) => x.message).join(" ") || d.message || "Création impossible.");
      showToast(d.message);
      setForm(null);
      charger();
      onChange?.();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="px-5 pb-5">
      <div className="border-t border-gray-100 pt-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-bold text-indigo-950">
            <Building2 size={16} /> Hôpitaux et administrateurs
          </div>
          {!form && (
            <button type="button" onClick={() => setForm({ ...VIDE })}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-white bg-indigo-950 hover:bg-indigo-900 px-3 py-1.5 rounded-lg">
              <Plus size={12} /> Ajouter un hôpital
            </button>
          )}
        </div>

        {fiche && <ChiffresEtablissement stats={fiche.stats} />}

        {!fiche ? (
          <div className="py-4 text-center text-gray-400"><Loader2 size={16} className="animate-spin inline" /></div>
        ) : fiche.hopitaux.length === 0 && !form ? (
          <p className="text-[12px] text-gray-400">
            Aucun hôpital pour l'instant. Ajoutez le premier avec son administrateur : il recevra une invitation
            et pourra ensuite inscrire ses médecins et ses patients.
          </p>
        ) : (
          <ul className="space-y-2">
            {fiche.hopitaux.map((h) => (
              <li key={h.id} className="border border-gray-200 rounded-xl px-3 py-2.5">
                <div className="text-[13px] font-semibold text-gray-900">{h.nom}</div>
                <div className="text-[11px] text-gray-400">{[h.type, h.ville].filter(Boolean).join(" · ")}</div>
                {h.admins.length === 0 ? (
                  <div className="text-[11px] text-amber-600 mt-1">Pas d'administrateur (à assigner depuis la page Hôpitaux)</div>
                ) : h.admins.map((a) => (
                  <div key={a.id} className="flex items-center gap-1.5 flex-wrap text-[11px] text-gray-600 mt-1">
                    <ShieldCheck size={11} className="text-indigo-500" /> {a.nom} — {a.email}
                    {a.actif
                      ? <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 rounded-full font-semibold">actif</span>
                      : <span className="flex items-center gap-1 text-sky-700 bg-sky-50 border border-sky-200 px-1.5 rounded-full font-semibold"><Mail size={9} /> invitation envoyée</span>}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}

        {form && (
          <form onSubmit={ajouter} className="border border-indigo-100 bg-indigo-50/40 rounded-xl p-3 space-y-3" aria-label="Nouvel hôpital">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-indigo-950">Nouvel hôpital et son administrateur</span>
              <button type="button" onClick={() => setForm(null)} aria-label="Annuler" className="text-gray-400 hover:text-gray-600"><X size={14} /></button>
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <label className="sm:col-span-3 block text-[11px] font-semibold text-gray-600">Nom de l'hôpital *
                <input value={form.hopNom} onChange={set("hopNom")} required maxLength={200} className={`${CHAMP} mt-1`} placeholder="Clinique du Sahel — Plateau" />
              </label>
              <label className="block text-[11px] font-semibold text-gray-600">Type
                <select value={form.type} onChange={set("type")} className={`${CHAMP} mt-1 bg-white`}>
                  {TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label className="sm:col-span-2 block text-[11px] font-semibold text-gray-600">Ville
                <input value={form.ville} onChange={set("ville")} maxLength={100} className={`${CHAMP} mt-1`} />
              </label>
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <label className="block text-[11px] font-semibold text-gray-600">Administrateur *
                <input value={form.nom} onChange={set("nom")} required maxLength={100} className={`${CHAMP} mt-1`} placeholder="Nom complet" />
              </label>
              <label className="block text-[11px] font-semibold text-gray-600">Son email *
                <input type="email" value={form.email} onChange={set("email")} required className={`${CHAMP} mt-1`} />
              </label>
              <label className="block text-[11px] font-semibold text-gray-600">Téléphone
                <input type="tel" value={form.telephone} onChange={set("telephone")} className={`${CHAMP} mt-1`} />
              </label>
            </div>
            <p className="text-[11px] text-gray-500">L'administrateur recevra une invitation par email pour choisir son mot de passe.</p>
            <button type="submit" disabled={envoi}
              className="w-full h-10 flex items-center justify-center gap-2 rounded-xl bg-indigo-950 hover:bg-indigo-900 text-white text-[13px] font-semibold disabled:opacity-50">
              {envoi && <Loader2 size={14} className="animate-spin" />} Créer et inviter l'administrateur
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
