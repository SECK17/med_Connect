// Hôpitaux et leurs administrateurs (liste des comptes : hôpital de chaque admin d'hôpital).
// La gestion des hôpitaux se fait dans la fiche de chaque établissement (sections/HopitauxClient).
import { useState } from "react";
import { API_URL } from "../../../config.js";
import { signalerErreur } from "../../../utils/erreurs.js";

export default function useHopitaux({ token }) {
  const [hopitaux, setHopitaux]           = useState([]);
  const [hopitalAdmins, setHopitalAdmins] = useState([]);

  const charger = async (url, ranger) => {
    try {
      const res = await fetch(`${API_URL}${url}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) ranger(await res.json());
    } catch (err) { signalerErreur(err); }
  };

  return {
    hopitaux,
    hopitalAdmins,
    fetchHopitaux: () => charger("/api/hopitaux", setHopitaux),
    fetchHopitalAdmins: () => charger("/api/admin-hopital", setHopitalAdmins),
  };
}
