// Section « Établissements » (super admin) : les cliniques et hôpitaux clients de la plateforme,
// avec leur habillage (nom, logo, couleur, adresses web), leurs chiffres, et leurs hôpitaux
// avec leurs administrateurs (ajoutés en une fois, administrateur invité par email). Marque blanche : chaque établissement
// voit l'application à son nom.
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Store, Plus, X, Loader2, Upload, ExternalLink, Pencil, Globe, Power } from "lucide-react";
import { API_URL } from "../../../config.js";
import { signalerErreur } from "../../../utils/erreurs.js";
import { teintes } from "../../../etablissement.js";
import HopitauxClient, { ChiffresEtablissement } from "./HopitauxClient.jsx";

const appeler = (chemin, options = {}) => fetch(`${API_URL}/api/etablissements${chemin}`, {
  ...options,
  headers: {
    Authorization: `Bearer ${sessionStorage.getItem("token")}`,
    ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
  },
});
const lire = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Erreur ${res.status}`);
  return data;
};

const VIDE = { nom: "", slug: "", couleur: "#1d4ed8", domaines: "" };
// Identifiant proposé à partir du nom : « Clinique du Sahel » → « clinique-du-sahel »
const versSlug = (nom) => nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const rvb = (t) => `rgb(${t.join(",")})`;

/** Aperçu de l'habillage : en-tête, bouton et pastilles avec la couleur choisie. */
function Apercu({ nom, couleur, logo }) {
  const t = teintes(/^#[0-9a-f]{6}$/i.test(couleur) ? couleur : "#1d4ed8");
  return (
    <div className="rounded-2xl border border-gray-200 overflow-hidden">
      <div className="h-12 flex items-center gap-2 px-3" style={{ background: rvb(t[700]) }}>
        {logo ? <img src={logo} alt="" className="w-7 h-7 rounded-lg bg-white object-contain" />
          : <span className="w-7 h-7 rounded-lg bg-white/25" />}
        <span className="text-white text-[14px] font-bold truncate">{nom || "Nom de l'établissement"}</span>
      </div>
      <div className="p-3 space-y-2 bg-white">
        <div className="text-[12px] rounded-lg px-3 py-2" style={{ background: rvb(t[50]), color: rvb(t[800]) }}>Prochain rendez-vous : demain, 10 h</div>
        <div className="text-[13px] font-semibold text-white text-center rounded-xl py-2" style={{ background: rvb(t[600]) }}>Prendre rendez-vous</div>
        <div className="flex gap-1">{[100, 300, 500, 700, 900].map((k) => <span key={k} className="flex-1 h-2 rounded" style={{ background: rvb(t[k]) }} />)}</div>
      </div>
    </div>
  );
}

export default function Etablissements({ showToast }) {
  const [liste, setListe] = useState([]);
  const [chargement, setChargement] = useState(true);
  const [modale, setModale] = useState(null); // null | { id?, ...formulaire }
  const [enCours, setEnCours] = useState(false);
  const fichierRef = useRef(null);

  const charger = async () => {
    try { setListe(await lire(await appeler(""))); }
    catch (err) { signalerErreur(err, `Établissements : ${err.message}`); }
    finally { setChargement(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement asynchrone au premier affichage
  useEffect(() => { charger(); }, []);

  const ouvrir = (e) => setModale(e
    ? { id: e.id, nom: e.nom, slug: e.slug, couleur: e.couleur || "#1d4ed8", domaines: e.domaines.join("\n"), logo: e.logo, parDefaut: e.parDefaut }
    : { ...VIDE });

  const enregistrer = async () => {
    setEnCours(true);
    try {
      const domaines = modale.domaines.split(/[\s,]+/).map((d) => d.trim()).filter(Boolean);
      const corps = { nom: modale.nom, couleur: modale.couleur, domaines };
      const res = modale.id
        ? await appeler(`/${modale.id}`, { method: "PATCH", body: JSON.stringify(corps) })
        : await appeler("", { method: "POST", body: JSON.stringify({ ...corps, slug: modale.slug }) });
      const e = await lire(res);
      showToast(modale.id ? "Établissement mis à jour" : `« ${e.nom} » créé`);
      setModale(modale.id ? null : { ...modale, id: e.id, slug: e.slug });
      charger();
    } catch (err) { showToast(err.message, "error"); }
    finally { setEnCours(false); }
  };

  const envoyerLogo = async (fichier) => {
    if (!fichier) return;
    if (fichier.size > 1024 * 1024) return showToast("Logo trop volumineux (1 Mo maximum).", "error");
    setEnCours(true);
    try {
      const fd = new FormData();
      fd.append("logo", fichier);
      const e = await lire(await appeler(`/${modale.id}/logo`, { method: "POST", body: fd }));
      setModale((m) => ({ ...m, logo: e.logo }));
      showToast("Logo enregistré");
      charger();
    } catch (err) { showToast(err.message, "error"); }
    finally { setEnCours(false); if (fichierRef.current) fichierRef.current.value = ""; }
  };

  const basculerActif = async (e) => {
    if (e.actif && !window.confirm(`Désactiver « ${e.nom} » ? Tous ses comptes (administrateurs, médecins, patients) seront déconnectés et ne pourront plus se connecter jusqu'à sa réactivation.`)) return;
    try {
      await lire(await appeler(`/${e.id}`, { method: "PATCH", body: JSON.stringify({ actif: !e.actif }) }));
      showToast(e.actif ? `« ${e.nom} » désactivé : ses comptes ont été déconnectés` : `« ${e.nom} » réactivé`);
      charger();
    } catch (err) { showToast(err.message, "error"); }
  };

  const lienApercu = (slug) => `${window.location.origin}/login?etablissement=${slug}`;
  const logoAffiche = (logo) => (logo ? `${API_URL}${logo}` : null);

  return (
    <motion.div key="etablissements" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold text-indigo-950 tracking-tight">Établissements</h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Cliniques et hôpitaux clients : chacun voit l'application à son nom, avec son logo et sa couleur.
          </p>
        </div>
        <button onClick={() => ouvrir(null)}
          className="flex items-center gap-2 bg-indigo-950 hover:bg-indigo-900 text-white text-[13px] font-semibold px-4 py-2.5 rounded-xl shadow-md shadow-indigo-200">
          <Plus size={14} /> Nouvel établissement
        </button>
      </div>

      {chargement ? (
        <div className="py-16 text-center text-slate-400"><Loader2 className="animate-spin inline" size={20} /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {liste.map((e) => (
            <div key={e.id} className={`bg-white border rounded-2xl overflow-hidden ${e.actif ? "border-gray-200" : "border-dashed border-gray-300 opacity-60"}`}>
              <div className="h-2" style={{ background: e.couleur || "#1d4ed8" }} />
              <div className="p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {e.logo ? <img src={logoAffiche(e.logo)} alt="" className="w-11 h-11 rounded-xl object-contain bg-white border border-gray-100" />
                    : <img src="/favicon.svg" alt="" className="w-11 h-11 rounded-xl" />}
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-gray-900 truncate">{e.nom}</div>
                    <div className="text-[12px] text-gray-400">{e.parDefaut ? "Habillage par défaut" : `Identifiant : ${e.slug}`}</div>
                  </div>
                </div>
                <ChiffresEtablissement stats={e.stats} />
                {e.domaines.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {e.domaines.map((d) => <span key={d} className="inline-flex items-center gap-1 text-[11px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full"><Globe size={10} />{d}</span>)}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button onClick={() => ouvrir(e)} className="flex items-center gap-1.5 text-[12px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg">
                    <Pencil size={12} /> Modifier
                  </button>
                  {!e.parDefaut && (
                    <>
                      <a href={lienApercu(e.slug)} target="_blank" rel="noreferrer"
                        className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg">
                        <ExternalLink size={12} /> Aperçu
                      </a>
                      <button onClick={() => basculerActif(e)} className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-500 hover:text-red-600 px-2 py-1.5 rounded-lg">
                        <Power size={12} /> {e.actif ? "Désactiver" : "Réactiver"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {modale && (
          <motion.div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !enCours && setModale(null)}>
            <motion.div role="dialog" aria-label={modale.id ? "Modifier l'établissement" : "Nouvel établissement"}
              className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92dvh] overflow-y-auto pb-securite"
              initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} onClick={(ev) => ev.stopPropagation()}>
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                <div className="flex items-center gap-2 text-[16px] font-bold text-indigo-950">
                  <Store size={18} /> {modale.id ? modale.nom : "Nouvel établissement"}
                </div>
                <button onClick={() => setModale(null)} aria-label="Fermer" className="w-9 h-9 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center"><X size={16} /></button>
              </div>

              <div className="grid sm:grid-cols-2 gap-5 p-5">
                <div className="space-y-4">
                  <label className="block">
                    <span className="text-[12px] font-semibold text-gray-600">Nom affiché</span>
                    <input value={modale.nom} maxLength={120}
                      onChange={(ev) => setModale((m) => ({ ...m, nom: ev.target.value, ...(m.id ? {} : { slug: versSlug(ev.target.value) }) }))}
                      placeholder="Clinique du Sahel" className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-[14px] focus:outline-none focus:border-indigo-400" />
                  </label>
                  {!modale.parDefaut && (
                    <label className="block">
                      <span className="text-[12px] font-semibold text-gray-600">Identifiant {modale.id && "(définitif)"}</span>
                      <input value={modale.slug} disabled={!!modale.id} maxLength={40}
                        onChange={(ev) => setModale((m) => ({ ...m, slug: ev.target.value.toLowerCase() }))}
                        className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-[14px] font-mono disabled:bg-gray-50 disabled:text-gray-400 focus:outline-none focus:border-indigo-400" />
                      <span className="text-[11px] text-gray-400">Sert d'adresse : {modale.slug || "identifiant"}.votre-domaine</span>
                    </label>
                  )}
                  <label className="block">
                    <span className="text-[12px] font-semibold text-gray-600">Couleur principale</span>
                    <div className="mt-1 flex items-center gap-2">
                      <input type="color" value={modale.couleur} onChange={(ev) => setModale((m) => ({ ...m, couleur: ev.target.value }))}
                        className="w-12 h-11 rounded-lg border border-gray-200 cursor-pointer" />
                      <input value={modale.couleur} onChange={(ev) => setModale((m) => ({ ...m, couleur: ev.target.value }))}
                        className="flex-1 px-3 py-2.5 border border-gray-200 rounded-xl text-[14px] font-mono focus:outline-none focus:border-indigo-400" />
                    </div>
                  </label>
                  {!modale.parDefaut && (
                    <label className="block">
                      <span className="text-[12px] font-semibold text-gray-600">Domaines propres (facultatif, un par ligne)</span>
                      <textarea value={modale.domaines} rows={2} placeholder="rdv.clinique-sahel.sn"
                        onChange={(ev) => setModale((m) => ({ ...m, domaines: ev.target.value }))}
                        className="mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-[14px] font-mono focus:outline-none focus:border-indigo-400" />
                    </label>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <span className="text-[12px] font-semibold text-gray-600">Aperçu</span>
                    <div className="mt-1"><Apercu nom={modale.nom} couleur={modale.couleur} logo={logoAffiche(modale.logo)} /></div>
                  </div>
                  <div>
                    <span className="text-[12px] font-semibold text-gray-600">Logo (PNG, JPEG ou WebP, carré, 1 Mo max.)</span>
                    {modale.id ? (
                      <>
                        <input ref={fichierRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                          onChange={(ev) => envoyerLogo(ev.target.files[0])} />
                        <button onClick={() => fichierRef.current?.click()} disabled={enCours}
                          className="mt-1 w-full flex items-center justify-center gap-2 border-2 border-dashed border-gray-200 hover:border-indigo-300 rounded-xl py-3 text-[13px] font-semibold text-gray-600 disabled:opacity-50">
                          <Upload size={15} /> {modale.logo ? "Remplacer le logo" : "Envoyer le logo"}
                        </button>
                      </>
                    ) : (
                      <p className="mt-1 text-[12px] text-gray-400">Enregistrez d'abord l'établissement, puis ajoutez son logo.</p>
                    )}
                  </div>
                </div>
              </div>

              {modale.id && <HopitauxClient etablissementId={modale.id} showToast={showToast} onChange={charger} />}

              <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-100">
                <button onClick={() => setModale(null)} className="px-4 py-2.5 rounded-xl text-[13px] font-semibold text-gray-600">Fermer</button>
                <button onClick={enregistrer} disabled={enCours || !modale.nom.trim() || (!modale.id && modale.slug.length < 2)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-950 hover:bg-indigo-900 text-white text-[13px] font-semibold disabled:opacity-50">
                  {enCours && <Loader2 size={14} className="animate-spin" />} {modale.id ? "Enregistrer" : "Créer"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
