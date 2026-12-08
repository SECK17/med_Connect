import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { Mail, Lock, LogIn, AlertCircle, Clock, Heart, Stethoscope, Shield, Info } from "lucide-react";
import { API_URL } from "../../config.js";
import { LogoEtablissement, NomEtablissement } from "../Marque.jsx";
import { useEtablissement } from "../../etablissement.js";

export default function Login() {
  const portailPublic = useEtablissement().marqueMedConnect;
  const [form, setForm]     = useState({ email: "", password: "" });
  const [error, setError]   = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nonVerifie, setNonVerifie] = useState(false);
  const [renvoi, setRenvoi]   = useState(""); // message après renvoi du lien
  const navigate = useNavigate();
  // Message transmis par la page précédente (ex. « déconnecté de tous vos appareils »)
  const messageInfo = useLocation().state?.message;
  // Super admin qui regarde la page de connexion d'une clinique (aperçu) en restant connecté
  const superAdminEnApercu = !!sessionStorage.getItem("token") && sessionStorage.getItem("role") === "admin";

  const renvoyerLien = async () => {
    setRenvoi("");
    try {
      const res = await fetch(`${API_URL}/api/auth/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email }),
      });
      const data = await res.json();
      setRenvoi(data.message || "Lien renvoyé.");
    } catch {
      setRenvoi("Impossible de renvoyer le lien pour le moment.");
    }
  };

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(""); setPending(false); setNonVerifie(false); setRenvoi(""); setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "EMAIL_NON_VERIFIE") setNonVerifie(true);
        throw new Error(data.message);
      }

      sessionStorage.setItem("token",  data.token);
      sessionStorage.setItem("role",   data.user.role);
      sessionStorage.setItem("nom",    data.user.nom);
      sessionStorage.setItem("email",  data.user.email);
      sessionStorage.setItem("userId", data.user.id);

      if (data.user.role === "admin")        navigate("/dashboard");
      else if (data.user.role === "admin_hopital") navigate("/dashboard/admin-hopital/accueil");
      else if (data.user.role === "medecin") navigate("/dashboard/medecin/accueil");
      else if (data.user.role === "donneur") navigate("/dashboard/donneur/don-sang");
      else                                   navigate("/dashboard/patient/accueil");
    } catch (err) {
      const msg = err.message || "Erreur de connexion";
      setError(msg);
      if (msg.includes("attente") || msg.includes("validation")) setPending(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">

      {/* ── PANNEAU GAUCHE — bleu foncé (thème patient) ── */}
      <div className="hidden lg:flex w-[45%] bg-blue-700 flex-col justify-between px-14 py-12 relative overflow-hidden">
        {/* Déco */}
        <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full bg-white/5" />
        <div className="absolute top-1/3 -left-10 w-52 h-52 rounded-full bg-blue-600/60" />
        <div className="absolute bottom-10 right-10 w-40 h-40 rounded-full bg-blue-800/60" />

        {/* Logo */}
        <div className="relative z-10 flex items-center gap-3">
          <LogoEtablissement className="w-10 h-10 rounded-xl flex-shrink-0 shadow-md" />
          <span className="text-xl font-extrabold text-white tracking-tight"><NomEtablissement accent="text-blue-200" /></span>
        </div>

        {/* Texte principal */}
        <div className="relative z-10">
          <h1 className="text-5xl font-extrabold text-white leading-tight mb-5 tracking-tight">
            Votre santé,<br />notre priorité.
          </h1>
          <p className="text-blue-100 text-[15px] leading-relaxed max-w-sm">
            Connectez-vous à votre espace santé numérique et gérez vos rendez-vous, dossiers médicaux et bien plus encore.
          </p>
        </div>

        {/* Fonctionnalités */}
        <div className="relative z-10 space-y-3">
          {[
            [Stethoscope, "Consultez les meilleurs médecins"],
            [Shield,      "Données médicales sécurisées"],
            [Heart,       "Suivi de santé personnalisé"],
          ].map(([Icon, txt]) => (
            <div key={txt} className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0">
                <Icon size={14} className="text-white" />
              </div>
              <span className="text-blue-100 text-[13px]">{txt}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── PANNEAU DROIT — fond bleu-50 (thème patient) ── */}
      <div className="flex-1 flex items-center justify-center bg-blue-50 p-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-blue-100 p-10"
        >
          {/* Logo mobile */}
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <LogoEtablissement className="w-8 h-8 rounded-xl flex-shrink-0 shadow-md" />
            <span className="text-lg font-bold text-gray-900"><NomEtablissement accent="text-blue-600" /></span>
          </div>

          <h2 className="text-3xl font-extrabold text-gray-900 mb-1 tracking-tight">Connexion</h2>
          <p className="text-gray-400 text-sm mb-8">Accédez à votre espace santé</p>

          {superAdminEnApercu && (
            <div className="flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-[13px] border bg-amber-50 border-amber-200 text-amber-800">
              <Info size={16} className="flex-shrink-0 mt-0.5" />
              <div>
                Aperçu : vous êtes connecté en super admin. Vous connecter ici avec un compte de la clinique
                remplacera votre session. <Link to="/dashboard" className="font-semibold underline">Retour à mon espace</Link>
              </div>
            </div>
          )}

          {/* Information (après une redirection) */}
          {messageInfo && !error && (
            <div className="flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-[13px] border bg-blue-50 border-blue-200 text-blue-800">
              <Info size={16} className="flex-shrink-0 mt-0.5" />
              <div className="font-medium">{messageInfo}</div>
            </div>
          )}

          {/* Erreur */}
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
              className={`flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-[13px] border ${
                pending || nonVerifie
                  ? "bg-amber-50 border-amber-200 text-amber-800"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {pending || nonVerifie
                ? <Clock size={15} className="flex-shrink-0 mt-0.5" />
                : <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
              }
              <div>
                <div className="font-medium">{error}</div>
                {pending && (
                  <div className="mt-1 text-amber-700">
                    Vous serez notifié une fois votre compte validé par l'administrateur.
                  </div>
                )}
                {nonVerifie && (
                  <div className="mt-1 text-amber-700">
                    {renvoi || (
                      <>
                        Vous n'avez pas reçu l'email ?{" "}
                        <button type="button" onClick={renvoyerLien} className="font-semibold underline hover:text-amber-900">
                          Renvoyer le lien
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Adresse email</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  name="email" type="email" value={form.email} onChange={set}
                  placeholder="vous@exemple.com" required
                  className="w-full pl-9 pr-4 py-3 border border-gray-200 rounded-xl text-[14px] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-blue-50/50 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Mot de passe</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  name="password" type="password" value={form.password} onChange={set}
                  placeholder="••••••••" required
                  className="w-full pl-9 pr-4 py-3 border border-gray-200 rounded-xl text-[14px] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-blue-50/50 focus:bg-white transition-colors"
                />
              </div>
              <div className="text-right mt-1.5">
                <Link to="/forgot-password" className="text-[12px] text-blue-600 hover:text-blue-700 font-medium">
                  Mot de passe oublié ?
                </Link>
              </div>
            </div>

            <button
              type="submit" disabled={loading}
              className="w-full h-12 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors mt-2 shadow-md shadow-blue-200"
            >
              {loading
                ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <><LogIn size={16} /> Se connecter</>
              }
            </button>
          </form>

          <p className="text-center text-[13px] text-gray-400 mt-6 leading-relaxed">
            Pas encore de compte ? Il est créé par votre établissement de santé :
            vous recevrez une invitation par email pour choisir votre mot de passe.
          </p>
          {portailPublic && (
            <Link to="/don-de-sang"
              className="mt-4 flex items-center justify-center gap-2 text-[13px] font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 rounded-xl py-2.5">
              <Heart size={14} /> Vous voulez donner votre sang ? Devenir donneur
            </Link>
          )}
        </motion.div>
      </div>
    </div>
  );
}
