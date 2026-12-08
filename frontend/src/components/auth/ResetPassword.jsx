import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { Lock, KeyRound, AlertCircle, CheckCircle, ArrowLeft } from "lucide-react";
import { API_URL } from "../../config.js";
import { deconnexion } from "../../auth.js";
import { LogoEtablissement, NomEtablissement } from "../Marque.jsx";

const inputClass =
  "w-full pl-9 pr-4 py-3 border border-gray-200 rounded-xl text-[14px] focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 bg-blue-50/50 focus:bg-white transition-colors";

// Sert aussi à activer un compte créé par l'établissement (lien d'invitation : /activer-compte)
export default function ResetPassword({ invitation = false }) {
  const [params]  = useSearchParams();
  const token     = params.get("token") || "";
  const navigate  = useNavigate();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm]   = useState("");
  const [error, setError]       = useState(token ? "" : "Lien invalide : aucun token fourni.");
  const [success, setSuccess]   = useState("");
  const [loading, setLoading]   = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (password !== confirm) return setError("Les deux mots de passe ne correspondent pas.");

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setSuccess(data.message);
      // Un autre compte était ouvert dans ce navigateur (ex. le super admin) : on le ferme pour
      // que la connexion se fasse avec le compte qui vient d'être activé.
      if (sessionStorage.getItem("token")) await deconnexion();
      setTimeout(() => navigate("/login"), 2500);
    } catch (err) {
      setError(err.message || "Erreur lors de la réinitialisation.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-blue-50 p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-blue-100 p-10"
      >
        <div className="flex items-center gap-2 mb-8">
          <LogoEtablissement className="w-8 h-8 rounded-xl flex-shrink-0 shadow-md" />
          <span className="text-lg font-bold text-gray-900"><NomEtablissement accent="text-blue-600" /></span>
        </div>

        <h2 className="text-3xl font-extrabold text-gray-900 mb-1 tracking-tight">
          {invitation ? "Activer mon compte" : "Nouveau mot de passe"}
        </h2>
        <p className="text-gray-400 text-sm mb-8">
          {invitation
            ? "Bienvenue ! Choisissez votre mot de passe (au moins 8 caractères) pour accéder à votre espace."
            : "Choisissez un mot de passe d'au moins 8 caractères."}
        </p>

        {error && (
          <div className="flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-[13px] border bg-red-50 border-red-200 text-red-700">
            <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
            <div className="font-medium">{error}</div>
          </div>
        )}

        {success ? (
          <div className="flex items-start gap-3 px-4 py-3 rounded-xl mb-6 text-[13px] border bg-green-50 border-green-200 text-green-700">
            <CheckCircle size={15} className="flex-shrink-0 mt-0.5" />
            <div className="font-medium">{success} Redirection…</div>
          </div>
        ) : token && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">{invitation ? "Mot de passe" : "Nouveau mot de passe"}</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••" required minLength={8} autoComplete="new-password" className={inputClass} />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">Confirmer le mot de passe</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  placeholder="••••••••" required minLength={8} autoComplete="new-password" className={inputClass} />
              </div>
            </div>

            <button
              type="submit" disabled={loading}
              className="w-full h-12 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors mt-2 shadow-md shadow-blue-200"
            >
              {loading
                ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <><KeyRound size={16} /> {invitation ? "Activer mon compte" : "Modifier le mot de passe"}</>
              }
            </button>
          </form>
        )}

        <p className="text-center text-sm text-gray-400 mt-6">
          {!success && error && error.includes("expiré") && (
            <Link to="/forgot-password" className="block mb-3 text-blue-600 font-semibold hover:text-blue-700">
              {invitation ? "Recevoir un nouveau lien" : "Refaire une demande"}
            </Link>
          )}
          <Link to="/login" className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:text-blue-700">
            <ArrowLeft size={14} /> Retour à la connexion
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
