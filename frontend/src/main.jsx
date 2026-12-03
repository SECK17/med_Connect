import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/Auth.css'
import App from './App.jsx'
import { initialiserSession } from './auth.js'
import { enregistrerServiceWorker } from './pwa.js'
import { chargerEtablissement } from './etablissement.js'

// Notifications et installation comme application (Android)
enregistrerServiceWorker()

// Avant le premier rendu, en parallèle :
//  - reprend la session (cookie de rafraîchissement), pour que les routes protégées voient
//    l'utilisateur déjà connecté ;
//  - charge l'habillage de l'établissement (nom, logo, couleur), pour ne pas afficher
//    MedConnect puis la clinique.
Promise.allSettled([initialiserSession(), chargerEtablissement()]).finally(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
