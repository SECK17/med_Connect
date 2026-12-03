// Portail public MedConnect « Don de sang » (sans connexion).
// Les besoins sont publiés uniquement par des hôpitaux enregistrés sur la plateforme ; chacun
// peut s'inscrire comme donneur pour répondre. Le don se fait toujours à l'hôpital.
// Uniquement sur l'adresse MedConnect : le site d'une clinique renvoie vers sa page de connexion.
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Heart, MapPin, Phone, Clock, Droplet, AlertCircle, CheckCircle, ShieldCheck, LogIn } from "lucide-react";
import { API_URL } from "../../config.js";
import { useEtablissement } from "../../etablissement.js";
import { LogoEtablissement, NomEtablissement } from "../Marque.jsx";

const GROUPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const URGENCE = {
  Critique: "bg-red-600 text-white",
  Urgent: "bg-orange-500 text-white",
  Moyen: "bg-amber-100 text-amber-800",
  Faible: "bg-gray-100 text-gray-700",
};
const VIDE = { nom: "", email: "", telephone: "", groupeSanguin: "", adresse: "", password: "" };
const CHAMP = "w-full px-3 py-2.5 border border-gray-200 rounded-xl text-[14px] bg-white focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100";

const dateCourte = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function Besoin({ a, connecteDonneur }) {
  return (
    <article className="bg-white border border-gray-200 rounded-2xl p-4 flex gap-4">
      <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 flex flex-col items-center justify-center flex-shrink-0">
        <Droplet size={14} className="text-red-500" />
        <span className="text-[20px] font-black text-red-600 leading-none">{a.groupe_sang}</span>
      </div>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-[15px] font-bold text-gray-900">{a.hopital?.nom}</h3>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${URGENCE[a.urgence] || URGENCE.Urgent}`}>{a.urgence}</span>
        </div>
        {(a.hopital?.adresse || a.hopital?.ville) && (
          <div className="flex items-center gap-1 text-[12px] text-gray-500">
            <MapPin size={12} /> {[a.hopital.adresse, a.hopital.ville].filter(Boolean).join(", ")}
          </div>
        )}
        {a.message && <p className="text-[13px] text-gray-600 italic">« {a.message} »</p>}
        <div className="text-[12px] text-gray-500">
          Donneurs compatibles : <strong className="text-gray-700">{(a.groupes_donneurs || []).join(", ")}</strong>
          {a.quantite && <> · Besoin : <strong className="text-gray-700">{a.quantite}</strong></>}
        </div>
        <div className="flex items-center gap-3 flex-wrap pt-1">
          <span className="flex items-center gap-1 text-[11px] text-gray-400"><Clock size={11} /> {dateCourte(a.created_at)}</span>
          {a.hopital?.telephone && (
            <a href={`tel:${a.hopital.telephone}`} className="flex items-center gap-1 text-[12px] font-semibold text-gray-700 hover:text-red-600">
              <Phone size={12} /> {a.hopital.telephone}
            </a>
          )}
          {connecteDonneur && (
            <Link to="/dashboard/donneur/don-sang" className="text-[12px] font-semibold text-red-600 hover:text-red-700">
              Répondre depuis mon espace →
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

export default function PortailDonSang() {
  const etablissement = useEtablissement();
  const [besoins, setBesoins] = useState(null);
  const [form, setForm] = useState(VIDE);
  const [etat, setEtat] = useState({ envoi: false, erreur: "", succes: "" });
  const connecteDonneur = !!sessionStorage.getItem("token") && sessionStorage.getItem("role") === "donneur";

  useEffect(() => {
    fetch(`${API_URL}/api/public/don-de-sang`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setBesoins)
      .catch(() => setBesoins([]));
  }, []);

  if (!etablissement.marqueMedConnect) return <Navigate to="/login" replace />;

  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const inscrire = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) return setEtat({ envoi: false, erreur: "Le mot de passe doit contenir au moins 8 caractères.", succes: "" });
    setEtat({ envoi: true, erreur: "", succes: "" });
    try {
      const res = await fetch(`${API_URL}/api/auth/inscription-donneur`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.erreurs?.map((x) => x.message).join(" ") || d.message || "Inscription impossible.");
      setForm(VIDE);
      setEtat({ envoi: false, erreur: "", succes: d.message });
    } catch (err) {
      setEtat({ envoi: false, erreur: err.message === "Failed to fetch" ? "Erreur réseau." : err.message, succes: "" });
    }
  };

  return (
    <div className="min-h-dvh bg-gradient-to-b from-red-50 to-white">
      <header className="max-w-5xl mx-auto px-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <LogoEtablissement className="w-9 h-9 rounded-xl shadow-md" />
          <span className="text-lg font-bold text-gray-900"><NomEtablissement accent="text-blue-600" /></span>
        </div>
        <Link to={connecteDonneur ? "/dashboard/donneur/don-sang" : "/login"}
          className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-700 bg-white border border-gray-200 hover:border-red-300 px-3 py-2 rounded-xl">
          <LogIn size={14} /> {connecteDonneur ? "Mon espace" : "Se connecter"}
        </Link>
      </header>

      <main className="max-w-5xl mx-auto px-5 pb-16 space-y-8">
        <section className="pt-4">
          <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-red-700 bg-red-100 px-3 py-1 rounded-full mb-3">
            <Heart size={12} /> Don de sang
          </div>
          <h1 className="text-[30px] sm:text-[38px] font-extrabold text-gray-900 tracking-tight leading-tight">
            Un don de sang peut sauver une vie, aujourd'hui.
          </h1>
          <p className="text-[15px] text-gray-600 mt-2 max-w-2xl">
            Les hôpitaux et cliniques partenaires publient ici leurs besoins urgents. Inscrivez-vous comme donneur
            pour être prévenu quand votre groupe sanguin est recherché près de chez vous.
          </p>
          <div className="flex items-center gap-2 text-[12px] text-gray-500 mt-3">
            <ShieldCheck size={14} className="text-emerald-600" />
            Besoins publiés uniquement par des établissements de santé vérifiés. Le don se fait toujours à l'hôpital.
          </div>
        </section>

        <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
          <section aria-label="Besoins en sang" className="space-y-3">
            <h2 className="text-[18px] font-bold text-gray-900">Besoins en cours</h2>
            {besoins === null ? (
              <div className="text-[13px] text-gray-400 py-8 text-center">Chargement…</div>
            ) : besoins.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-[14px] text-gray-500">
                Aucun besoin urgent publié pour le moment. Inscrivez-vous pour être prévenu dès qu'un hôpital recherche votre groupe.
              </div>
            ) : besoins.map((a) => <Besoin key={a.id} a={a} connecteDonneur={connecteDonneur} />)}
          </section>

          <aside id="inscription" className="bg-white border border-red-100 rounded-2xl p-5 shadow-sm lg:sticky lg:top-4">
            {connecteDonneur ? (
              <div className="text-center space-y-3">
                <Heart size={28} className="mx-auto text-red-500" />
                <p className="text-[14px] text-gray-700">Vous êtes inscrit comme donneur. Merci !</p>
                <Link to="/dashboard/donneur/don-sang" className="inline-block text-[13px] font-semibold text-white bg-red-600 hover:bg-red-700 px-4 py-2.5 rounded-xl">
                  Voir les alertes pour mon groupe
                </Link>
              </div>
            ) : (
              <form onSubmit={inscrire} className="space-y-3" aria-label="Devenir donneur">
                <h2 className="text-[17px] font-bold text-gray-900 flex items-center gap-2"><Heart size={16} className="text-red-500" /> Devenir donneur</h2>
                {etat.succes && (
                  <div role="status" className="flex items-start gap-2 text-[13px] text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                    <CheckCircle size={14} className="flex-shrink-0 mt-0.5" /> {etat.succes}
                  </div>
                )}
                {etat.erreur && (
                  <div role="alert" className="flex items-start gap-2 text-[13px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    <AlertCircle size={14} className="flex-shrink-0 mt-0.5" /> {etat.erreur}
                  </div>
                )}
                <label className="block text-[12px] font-medium text-gray-700">Nom complet
                  <input name="nom" value={form.nom} onChange={set} required maxLength={100} className={`${CHAMP} mt-1`} autoComplete="name" />
                </label>
                <label className="block text-[12px] font-medium text-gray-700">Groupe sanguin
                  <select name="groupeSanguin" value={form.groupeSanguin} onChange={set} required className={`${CHAMP} mt-1`}>
                    <option value="">Choisir…</option>
                    {GROUPES.map((g) => <option key={g}>{g}</option>)}
                  </select>
                </label>
                <label className="block text-[12px] font-medium text-gray-700">Email
                  <input name="email" type="email" value={form.email} onChange={set} required className={`${CHAMP} mt-1`} autoComplete="email" />
                </label>
                <label className="block text-[12px] font-medium text-gray-700">Téléphone
                  <input name="telephone" type="tel" value={form.telephone} onChange={set} required className={`${CHAMP} mt-1`} autoComplete="tel" />
                </label>
                <label className="block text-[12px] font-medium text-gray-700">Ville ou quartier (facultatif)
                  <input name="adresse" value={form.adresse} onChange={set} maxLength={200} className={`${CHAMP} mt-1`} />
                </label>
                <label className="block text-[12px] font-medium text-gray-700">Mot de passe (8 caractères minimum)
                  <input name="password" type="password" value={form.password} onChange={set} required minLength={8} className={`${CHAMP} mt-1`} autoComplete="new-password" />
                </label>
                <p className="text-[11px] text-gray-500">
                  Votre téléphone n'est jamais affiché publiquement. Il n'est transmis à un hôpital que si vous l'acceptez, quand vous répondez à une alerte.
                </p>
                <button type="submit" disabled={etat.envoi}
                  className="w-full h-11 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-[14px] font-semibold rounded-xl">
                  {etat.envoi ? "Envoi…" : "M'inscrire comme donneur"}
                </button>
              </form>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
