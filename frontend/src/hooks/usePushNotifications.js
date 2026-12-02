import { useState } from 'react';
import { API_URL } from "../config.js";

const API = API_URL;

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

// Safari sur iPhone ne connaît « Notification » que si le site est installé sur l'écran
// d'accueil : lire Notification.permission directement faisait planter l'espace médecin.
const notificationsDisponibles = () => typeof window !== 'undefined' && 'Notification' in window;

export function usePushNotifications() {
  const [permission, setPermission] = useState(() => (notificationsDisponibles() ? Notification.permission : 'unsupported'));
  const [subscribed, setSubscribed] = useState(false);

  const token = sessionStorage.getItem('token');

  const subscribe = async () => {
    if (!notificationsDisponibles() || !('serviceWorker' in navigator)) return;

    const perm = await Notification.requestPermission();
    setPermission(perm);
    if (perm !== 'granted') return;

    try {
      const res  = await fetch(`${API}/api/push/vapid-public-key`);
      const { publicKey } = await res.json();

      const reg  = await navigator.serviceWorker.ready;
      const sub  = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      await fetch(`${API}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(sub),
      });

      setSubscribed(true);
    } catch (err) {
      console.error('Push subscribe error:', err);
    }
  };

  const unsubscribe = async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      await fetch(`${API}/api/push/unsubscribe`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setSubscribed(false);
    } catch (err) {
      console.error('Push unsubscribe error:', err);
    }
  };

  return { permission, subscribed, subscribe, unsubscribe };
}
