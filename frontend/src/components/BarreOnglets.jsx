// Barre de raccourcis en bas de l'écran, sur téléphone (comme une application).
// Les raccourcis principaux sont toujours visibles ; « Plus » ouvre un panneau avec les
// autres pages et la déconnexion. Sur ordinateur, la barre est cachée : le menu latéral reste.
//
//   <BarreOnglets
//     elements={NAV}                         // [{ cle, label, court?, icon }]
//     principaux={["accueil", "rendezvous", "messages", "dossier"]}
//     badges={{ messages: 3 }}
//     masquerA="lg"                          // "md" ou "lg" : largeur où le menu latéral apparaît
//     onDeconnexion={logout}
//   />
// Mode « section » (super admin, sans adresses distinctes) : actif="users" onChoisir={setSection}.
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { MoreHorizontal, LogOut, X } from "lucide-react";

const MASQUER = { md: "md:hidden", lg: "lg:hidden" };

function Pastille({ n }) {
  if (!n) return null;
  return (
    <span className="absolute -top-1 left-1/2 ml-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}

export default function BarreOnglets({
  elements, principaux, badges = {}, masquerA = "lg", onDeconnexion,
  actif, onChoisir, titre = "Menu", actions = [], accent = "text-blue-600",
}) {
  const [plusOuvert, setPlusOuvert] = useState(false);
  const modeSection = typeof onChoisir === "function";
  const visibles = principaux.map((c) => elements.find((e) => e.cle === c)).filter(Boolean);
  const autres = elements.filter((e) => !principaux.includes(e.cle));
  const avecPlus = autres.length > 0 || actions.length > 0 || onDeconnexion;
  const autreActif = modeSection && autres.some((e) => e.cle === actif);
  const nbAutres = autres.reduce((s, e) => s + (badges[e.cle] || 0), 0);

  const classeOnglet = (estActif) =>
    `relative flex-1 flex flex-col items-center justify-center gap-0.5 h-16 text-[10.5px] font-semibold transition-colors ${
      estActif ? accent : "text-gray-400"
    }`;

  const contenuOnglet = ({ icon: Icon, label, court, cle }, estActif) => (
    <>
      <span className="relative">
        <Icon size={22} strokeWidth={estActif ? 2.4 : 2} />
        <Pastille n={badges[cle]} />
      </span>
      <span className="leading-none truncate max-w-[72px]">{court || label}</span>
    </>
  );

  const choisir = (cle) => { setPlusOuvert(false); onChoisir?.(cle); };

  return (
    <>
      <nav
        aria-label="Raccourcis"
        className={`${MASQUER[masquerA]} fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 pb-securite shadow-[0_-4px_16px_rgba(15,23,42,0.06)]`}
      >
        <div className="flex">
          {visibles.map((e) =>
            modeSection ? (
              <button key={e.cle} onClick={() => choisir(e.cle)} className={classeOnglet(actif === e.cle)}
                aria-current={actif === e.cle ? "page" : undefined}>
                {contenuOnglet(e, actif === e.cle)}
              </button>
            ) : (
              <NavLink key={e.cle} to={e.cle} onClick={() => setPlusOuvert(false)} className={({ isActive }) => classeOnglet(isActive)}>
                {({ isActive }) => contenuOnglet(e, isActive)}
              </NavLink>
            )
          )}
          {avecPlus && (
            <button onClick={() => setPlusOuvert(true)} className={classeOnglet(plusOuvert || autreActif)} aria-haspopup="dialog">
              <span className="relative">
                <MoreHorizontal size={22} />
                <Pastille n={nbAutres} />
              </span>
              <span className="leading-none">Plus</span>
            </button>
          )}
        </div>
      </nav>

      <AnimatePresence>
        {plusOuvert && (
          <>
            <motion.div
              className={`${MASQUER[masquerA]} fixed inset-0 z-[70] bg-black/40`}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setPlusOuvert(false)}
            />
            <motion.div
              role="dialog" aria-label={titre}
              className={`${MASQUER[masquerA]} fixed inset-x-0 bottom-0 z-[71] bg-white rounded-t-3xl shadow-2xl pb-securite max-h-[85dvh] overflow-y-auto`}
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 36 }}
            >
              <div className="flex items-center justify-between px-5 pt-3 pb-2">
                <span className="w-10 h-1 rounded-full bg-gray-200 absolute left-1/2 -translate-x-1/2 top-2" />
                <span className="text-[15px] font-bold text-gray-900 mt-2">{titre}</span>
                <button onClick={() => setPlusOuvert(false)} aria-label="Fermer"
                  className="mt-2 w-9 h-9 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center">
                  <X size={18} />
                </button>
              </div>

              <div className="px-3 pb-3">
                {autres.map(({ cle, label, icon: Icon }) => {
                  const classe = (estActif) =>
                    `flex items-center gap-3 px-3 py-3.5 rounded-2xl text-[15px] font-medium ${
                      estActif ? `bg-gray-100 ${accent}` : "text-gray-700 active:bg-gray-50"
                    }`;
                  const corps = (
                    <>
                      <span className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center"><Icon size={18} /></span>
                      <span className="flex-1">{label}</span>
                      {badges[cle] > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center">{badges[cle]}</span>
                      )}
                    </>
                  );
                  return modeSection ? (
                    <button key={cle} onClick={() => choisir(cle)} className={`w-full text-left ${classe(actif === cle)}`}>{corps}</button>
                  ) : (
                    <NavLink key={cle} to={cle} onClick={() => setPlusOuvert(false)} className={({ isActive }) => classe(isActive)}>{corps}</NavLink>
                  );
                })}

                {(actions.length > 0 || onDeconnexion) && <div className="h-px bg-gray-100 my-2 mx-3" />}

                {actions.map(({ label, icon: Icon, onClick }) => (
                  <button key={label} onClick={() => { setPlusOuvert(false); onClick(); }}
                    className="w-full flex items-center gap-3 px-3 py-3.5 rounded-2xl text-[15px] font-medium text-gray-700 active:bg-gray-50">
                    <span className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center"><Icon size={18} /></span>
                    {label}
                  </button>
                ))}

                {onDeconnexion && (
                  <button onClick={() => { setPlusOuvert(false); onDeconnexion(); }}
                    className="w-full flex items-center gap-3 px-3 py-3.5 rounded-2xl text-[15px] font-semibold text-red-600 active:bg-red-50">
                    <span className="w-9 h-9 rounded-xl bg-red-50 flex items-center justify-center"><LogOut size={18} /></span>
                    Se déconnecter
                  </button>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
