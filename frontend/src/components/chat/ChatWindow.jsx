import { useState, useEffect, useRef } from "react";
import { Send, ArrowLeft, Trash2, Pencil, Check, X } from "lucide-react";
import { API_URL } from "../../config.js";
import { signalerErreur } from "../../utils/erreurs.js";
import { useInterrogation, fusionnerMessages } from "../../utils/interrogation.js";

const COLORS = [
  "bg-blue-500","bg-emerald-500","bg-violet-500","bg-orange-500",
  "bg-rose-500","bg-teal-500","bg-amber-500","bg-indigo-500",
];
const avatarColor = (id) => COLORS[(id || 0) % COLORS.length];

// Délai entre deux demandes de nouveaux messages pendant qu'une conversation est ouverte
const INTERVALLE_MS = 3000;
const PAGE = 50;

// Le jeton est relu à chaque appel : il est renouvelé toutes les 15 minutes (auth.js)
const appeler = (chemin, options = {}) => fetch(`${API_URL}${chemin}`, {
  ...options,
  headers: {
    Authorization: `Bearer ${sessionStorage.getItem("token")}`,
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  },
});

/** Réponse JSON d'une requête qui doit réussir, sinon une erreur avec le message du serveur. */
const reponseOk = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Erreur ${res.status}`);
  return data;
};

export default function ChatWindow({ meId, interlocuteur, onClose, onNewMessage }) {
  const [messages,    setMessages]    = useState([]);
  const [texte,       setTexte]       = useState("");
  const [loading,     setLoading]     = useState(true);
  const [hoveredId,   setHoveredId]   = useState(null);
  const [editingMsg,  setEditingMsg]  = useState(null); // { id, contenu }
  const [editTexte,   setEditTexte]   = useState("");
  const [hasMore,     setHasMore]     = useState(false);
  const [loadingOld,  setLoadingOld]  = useState(false);
  const [envoi,       setEnvoi]       = useState(false);
  const bottomRef = useRef(null);
  const editRef   = useRef(null);
  const listRef   = useRef(null);
  const dernierIdRef = useRef(null); // descendre en bas seulement quand un nouveau message arrive

  const chargerAnciens = async () => {
    if (!messages.length || loadingOld) return;
    setLoadingOld(true);
    const el = listRef.current;
    const prevHeight = el?.scrollHeight || 0;
    try {
      const res = await appeler(`/api/messages/${interlocuteur.id}?limit=${PAGE}&before=${messages[0].id}`);
      const data = await res.json();
      setHasMore(res.headers.get("X-Has-More") === "true");
      if (Array.isArray(data) && data.length) {
        setMessages(prev => [...data, ...prev]);
        // Conserver la position de lecture après l'ajout en haut
        requestAnimationFrame(() => {
          if (el) el.scrollTop = el.scrollHeight - prevHeight;
        });
      }
    } catch {
      /* on laisse le bouton disponible pour réessayer */
    } finally {
      setLoadingOld(false);
    }
  };

  useEffect(() => {
    if (!interlocuteur) return;
    let annule = false;
    dernierIdRef.current = null;
    appeler(`/api/messages/${interlocuteur.id}?limit=${PAGE}`)
      .then(r => { if (!annule) setHasMore(r.headers.get("X-Has-More") === "true"); return r.json(); })
      .then(data => { if (!annule) { setMessages(Array.isArray(data) ? data : []); setLoading(false); } })
      .catch(() => { if (!annule) setLoading(false); });
    return () => { annule = true; };
  }, [interlocuteur?.id]);

  // Nouveaux messages, modifications et suppressions de l'interlocuteur
  useInterrogation(async () => {
    try {
      const res = await appeler(`/api/messages/${interlocuteur.id}?limit=${PAGE}`);
      if (!res.ok) return;
      const recents = await res.json();
      if (Array.isArray(recents)) setMessages(prev => fusionnerMessages(prev, recents));
    } catch {
      /* réseau momentanément coupé : on réessaie au prochain tour */
    }
  }, INTERVALLE_MS, !!interlocuteur && !loading);

  useEffect(() => {
    const dernier = messages[messages.length - 1]?.id ?? null;
    if (dernier === dernierIdRef.current) return;
    dernierIdRef.current = dernier;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (editingMsg) editRef.current?.focus();
  }, [editingMsg]);

  const remplacer = (msg) => setMessages(prev => prev.map(m => m.id === msg.id ? msg : m));

  const envoyer = async () => {
    const txt = texte.trim();
    if (!txt || envoi) return;
    setEnvoi(true);
    setTexte("");
    try {
      const msg = await reponseOk(await appeler("/api/messages", {
        method: "POST",
        body: JSON.stringify({ destinataire_id: interlocuteur.id, contenu: txt }),
      }));
      setMessages(prev => fusionnerMessages(prev, [msg]));
      onNewMessage?.();
    } catch (err) {
      setTexte(txt); // le message n'est pas perdu : il reste dans la zone de saisie
      signalerErreur(err, `Message non envoyé : ${err.message}`);
    } finally {
      setEnvoi(false);
    }
  };

  const supprimerMsg = async (msg) => {
    setHoveredId(null);
    try {
      remplacer(await reponseOk(await appeler(`/api/messages/${msg.id}`, { method: "DELETE" })));
    } catch (err) {
      signalerErreur(err, `Suppression impossible : ${err.message}`);
    }
  };

  const demarrerEdit = (msg) => {
    setEditingMsg(msg);
    setEditTexte(msg.contenu);
    setHoveredId(null);
  };

  const validerEdit = async () => {
    const txt = editTexte.trim();
    if (!txt || !editingMsg) return;
    const cible = editingMsg;
    setEditingMsg(null);
    setEditTexte("");
    try {
      remplacer(await reponseOk(await appeler(`/api/messages/${cible.id}`, {
        method: "PATCH",
        body: JSON.stringify({ contenu: txt }),
      })));
    } catch (err) {
      signalerErreur(err, `Modification impossible : ${err.message}`);
    }
  };

  const annulerEdit = () => { setEditingMsg(null); setEditTexte(""); };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); envoyer(); }
  };

  const onEditKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); validerEdit(); }
    if (e.key === "Escape") annulerEdit();
  };

  const fmt = (d) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  const initials = (nom) => {
    if (!nom) return "?";
    return nom.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  };

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">

      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3.5 bg-blue-700 flex-shrink-0">
        {onClose && (
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors flex-shrink-0"
          >
            <ArrowLeft size={16} />
          </button>
        )}
        <div className={`w-10 h-10 rounded-full ${avatarColor(interlocuteur?.id)} flex items-center justify-center text-white font-bold text-[13px] flex-shrink-0 ring-2 ring-white/30`}>
          {initials(interlocuteur?.nom)}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[14px] font-bold text-white truncate">
            {interlocuteur?.role === "medecin" ? "Dr. " : ""}{interlocuteur?.nom}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></span>
            <span className="text-[10px] text-blue-200">
              {interlocuteur?.role === "medecin" ? "Médecin" : "Patient"}
            </span>
          </div>
        </div>
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-1" style={{ background: "#f0f2f5" }}>
        {!loading && hasMore && (
          <div className="flex justify-center pb-2">
            <button
              onClick={chargerAnciens} disabled={loadingOld}
              className="text-[11px] font-medium text-blue-700 bg-white hover:bg-blue-50 disabled:opacity-60 px-3 py-1.5 rounded-full shadow-sm border border-blue-100 transition-colors"
            >
              {loadingOld ? "Chargement…" : "Charger les messages précédents"}
            </button>
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center h-full text-[13px] text-gray-400">Chargement…</div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className={`w-16 h-16 rounded-full ${avatarColor(interlocuteur?.id)} flex items-center justify-center text-white font-bold text-[20px] shadow-lg`}>
              {initials(interlocuteur?.nom)}
            </div>
            <p className="text-[13px] text-gray-500 font-medium">
              {interlocuteur?.role === "medecin" ? "Dr. " : ""}{interlocuteur?.nom}
            </p>
            <p className="text-[11px] text-gray-400">Démarrez la conversation</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.expediteur_id === meId;
            const isHovered = hoveredId === m.id;
            const isEditing = editingMsg?.id === m.id;

            return (
              <div
                key={m.id}
                className={`flex items-end gap-2 ${isMine ? "justify-end" : "justify-start"}`}
                onMouseEnter={() => !m.supprime && setHoveredId(m.id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                {/* Actions — côté gauche pour mes messages */}
                {isMine && isHovered && !isEditing && !m.supprime && (
                  <div className="flex items-center gap-1 mb-1">
                    <button
                      onClick={() => demarrerEdit(m)}
                      className="w-6 h-6 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-blue-600 hover:border-blue-300 shadow-sm transition-colors"
                      title="Modifier"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      onClick={() => supprimerMsg(m)}
                      className="w-6 h-6 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:text-red-500 hover:border-red-300 shadow-sm transition-colors"
                      title="Supprimer"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                )}

                {/* Bulle */}
                <div className={`max-w-[72%] ${isMine ? "" : ""}`}>
                  {m.supprime ? (
                    <div className={`px-3.5 py-2 rounded-2xl text-[12px] italic border ${
                      isMine
                        ? "bg-blue-100 text-blue-400 border-blue-200 rounded-br-none"
                        : "bg-gray-100 text-gray-400 border-gray-200 rounded-bl-none"
                    }`}>
                      Message supprimé
                    </div>
                  ) : isEditing ? (
                    <div className="bg-white border-2 border-blue-400 rounded-2xl overflow-hidden shadow-md">
                      <textarea
                        ref={editRef}
                        value={editTexte}
                        onChange={e => setEditTexte(e.target.value)}
                        onKeyDown={onEditKeyDown}
                        rows={2}
                        className="w-full px-3 pt-2 text-[13px] resize-none outline-none text-gray-800 min-w-[180px]"
                      />
                      <div className="flex items-center justify-end gap-1.5 px-2 pb-2">
                        <span className="text-[10px] text-gray-400 mr-auto">Entrée pour valider · Échap pour annuler</span>
                        <button onClick={annulerEdit} className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-red-50 hover:text-red-500 transition-colors">
                          <X size={11} />
                        </button>
                        <button onClick={validerEdit} className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-white hover:bg-blue-700 transition-colors">
                          <Check size={11} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className={`px-3.5 py-2 rounded-2xl text-[13px] leading-relaxed shadow-sm ${
                      isMine
                        ? "bg-blue-600 text-white rounded-br-none"
                        : "bg-white text-gray-800 rounded-bl-none"
                    }`}>
                      <p>{m.contenu}</p>
                      <div className={`flex items-center justify-end gap-1.5 mt-0.5`}>
                        {m.modifie && (
                          <span className={`text-[9px] ${isMine ? "text-blue-200" : "text-gray-400"}`}>modifié</span>
                        )}
                        <span className={`text-[10px] ${isMine ? "text-blue-200" : "text-gray-400"}`}>
                          {fmt(m.created_at)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex items-end gap-2 px-3 py-3 border-t border-gray-100 bg-white flex-shrink-0">
        <textarea
          value={texte}
          onChange={e => setTexte(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Écrire un message…"
          rows={1}
          className="flex-1 resize-none px-3.5 py-2.5 bg-gray-100 rounded-2xl text-[13px] focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-200 max-h-28 transition-colors"
        />
        <button
          onClick={envoyer}
          disabled={!texte.trim() || envoi}
          className="w-10 h-10 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-full flex items-center justify-center transition-colors flex-shrink-0 shadow-md"
        >
          <Send size={15} />
        </button>
      </div>
    </div>
  );
}
