# Mettre MedConnect en ligne avec Vercel et Supabase

- **Vercel** sert le site (React) et l'API (Express, dans une fonction : `api/index.js`).
- **Supabase** fournit la base PostgreSQL et le stockage des fichiers médicaux.

Le site et l'API ont la même adresse (`https://<projet>.vercel.app`). Les requêtes `/api/*`
et `/uploads/*` sont envoyées à la fonction, et toutes les autres pages à l'application React.

```
navigateur ──► Vercel ─┬─ /, /patient/…    → site React (frontend/dist)
                       └─ /api, /uploads   → fonction api/index.js (Express)
                                                 ├─► Supabase PostgreSQL (Transaction pooler)
                                                 └─► Supabase Storage (compartiment privé)
```

> ⚠️ **Données de santé.** Avant d'y mettre de vrais patients, vérifie les obligations légales
> sur l'hébergement de données de santé (au Sénégal : déclaration auprès de la CDP). Vérifie
> aussi les conditions des offres gratuites : celle de Vercel (Hobby) est réservée à un usage
> non commercial.

## Méthode rapide : l'intégration Supabase ↔ Vercel

L'intégration officielle copie elle-même les adresses de la base et les clés Supabase dans
le projet Vercel. Le code les reconnaît sous leurs noms : `POSTGRES_URL` pour
l'application, `POSTGRES_URL_NON_POOLING` pour les migrations, `SUPABASE_URL` et
`SUPABASE_SERVICE_ROLE_KEY`.

1. **Vercel** : importe le dépôt (étape 3 ci-dessous, points 1 et 2). Le premier déploiement
   peut échouer faute de variables, c'est normal.
2. **Supabase** → ton projet → **Project Settings → Integrations → Vercel** : installe
   l'intégration, autorise-la sur ton compte Vercel, puis choisis ton projet Vercel.
3. **Vercel** → **Settings → Environment Variables** : vérifie que `POSTGRES_URL`,
   `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont apparues.
   Colle ensuite les autres variables (secrets, email, `CLIENT_URL`, `NODE_ENV`) : on peut
   coller plusieurs lignes `NOM=valeur` d'un coup dans le premier champ.
4. **Deployments** → dernier déploiement → **Redeploy**.

Si la construction échoue à la connexion pendant les migrations, l'adresse
`POSTGRES_URL_NON_POOLING` n'est sans doute pas joignable depuis Vercel (connexion directe
en IPv6). Ajoute alors `MIGRATION_DATABASE_URL` = adresse **Session pooler** (étape 1.2),
qui passe en priorité.

L'intégration ajoute aussi ses variables aux versions de test (« preview ») : ces versions
utilisent donc la même base. Elles ne lancent jamais les migrations, mais ce qu'on y crée
(comptes, rendez-vous) arrive dans la vraie base.

La méthode manuelle (étapes 1 à 3) reste valable.

---

## 1. Supabase

1. Crée un projet sur [supabase.com](https://supabase.com).
   - **Région : Paris (West EU, eu-west-3).** Les fonctions Vercel tournent à Paris (`cdg1`,
     dans `vercel.json`). Si tu choisis une autre région, change `regions` dans `vercel.json`.
   - Note le **mot de passe de la base** : il n'est plus affiché ensuite.
2. Récupère les adresses de connexion : bouton **Connect** en haut du tableau de bord.
   - **Transaction pooler** (port **6543**) → variable `DATABASE_URL`
   - **Session pooler** (port **5432**) → variable `MIGRATION_DATABASE_URL`

   Remplace `[YOUR-PASSWORD]` par le mot de passe. S'il contient des caractères spéciaux
   (`@`, `#`, `/`, `%`…), encode-les (`@` → `%40`, `#` → `%23`…) ou choisis un mot de passe
   sans caractères spéciaux.
3. Récupère les clés : **Project Settings → API Keys**.
   - **URL du projet** (`https://xxxx.supabase.co`) → `SUPABASE_URL`
   - **Clé secrète** (`sb_secret_…`, ou `service_role` sur les anciens projets) →
     `SUPABASE_SERVICE_ROLE_KEY`. Cette clé donne tous les droits : ne la mets **jamais**
     dans le frontend ni dans le dépôt.
4. **Project Settings → Data API** : désactive le Data API si l'option existe. MedConnect ne
   s'en sert pas. De toute façon, chaque déploiement ferme toutes les tables à cette API
   (sécurité par lignes, RLS).

Tu n'as rien d'autre à créer à la main. Au premier déploiement, le script
`backend/scripts/deployer.js` crée les tables (migrations), les hôpitaux de départ et le
compartiment privé `medconnect` pour les fichiers.

## 2. Secrets à générer

Dans un terminal :

```bash
openssl rand -hex 32   # → JWT_SECRET
openssl rand -hex 16   # → ADMIN_CODE (code pour créer le premier admin)
openssl rand -hex 32   # → CRON_SECRET
npx web-push generate-vapid-keys   # → VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY (notifications)
```

En production, le serveur **refuse de démarrer** avec un `JWT_SECRET` de moins de
32 caractères ou un `ADMIN_CODE` laissé à sa valeur d'exemple.

## 3. Vercel

1. Sur [vercel.com](https://vercel.com) : **Add New → Project**, puis importe le dépôt GitHub.
2. Réglages du projet :
   - **Root Directory** : laisse la racine du dépôt (pas `frontend`, pas `backend`).
   - **Framework Preset** : `Other`. La construction est décrite dans `vercel.json`.
3. **Environment Variables** : coche seulement **Production**. Les versions de test
   (« preview ») ne doivent pas toucher la base réelle.

   | Variable | Valeur |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | adresse Transaction pooler (port 6543) |
   | `MIGRATION_DATABASE_URL` | adresse Session pooler (port 5432) |
   | `SUPABASE_URL` | `https://xxxx.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | clé secrète Supabase |
   | `JWT_SECRET` | généré à l'étape 2 |
   | `ADMIN_CODE` | généré à l'étape 2 |
   | `CRON_SECRET` | généré à l'étape 2 |
   | `CLIENT_URL` | `https://<projet>.vercel.app` (l'adresse du site, utilisée dans les emails) |
   | `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS` | ton serveur SMTP (ex. Gmail + mot de passe d'application) |
   | `VAPID_EMAIL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | notifications push (`VAPID_EMAIL` = `mailto:ton@adresse`) |
   | `JOURNAL_RETENTION_JOURS` | facultatif : durée de conservation du journal d'accès |

   Tu n'as pas à définir `TRUST_PROXY`, `COOKIE_SECURE` ni `FICHIER_MAX_MO` : sur Vercel,
   leurs valeurs par défaut conviennent.
4. **Deploy.** Dans les logs de construction, tu dois voir :
   ```
   ✅ N migration(s) appliquée(s)
   ✅ Tables fermées à l'API publique de Supabase : … table(s)
   ✅ Stockage des fichiers : supabase:medconnect (créé)
   ✓ built in …
   ```
   Si une de ces étapes échoue, la construction s'arrête et la version en ligne ne change
   pas. Le message d'erreur dit quoi corriger (secret faible, base injoignable…).

## 4. Après le premier déploiement

1. Va sur `https://<projet>.vercel.app/api/health` : tu dois voir `{"status":"ok"}`.
2. Crée le premier administrateur sur `https://<projet>.vercel.app/create-admin` avec ton
   `ADMIN_CODE`. Ensuite, cette page refuse toute nouvelle création : les autres admins se
   créent depuis le compte admin.
3. Vérifie un envoi d'ordonnance, puis son ouverture par le patient. Le fichier doit
   apparaître dans Supabase, **Storage → medconnect**.

À chaque `git push` sur la branche de production, Vercel reconstruit le site et applique
les nouvelles migrations.

## Ce qui change par rapport à un serveur classique

| Sujet | Sur Vercel |
|---|---|
| **Messagerie** | Pas de connexion permanente. La conversation ouverte récupère les nouveaux messages toutes les **3 s**, et la liste des conversations toutes les 10 s. |
| **Taille des fichiers** | **4 Mo** au maximum (Vercel refuse les requêtes de plus de 4,5 Mo). Le site prévient avant l'envoi. |
| **Fichiers** | Dans Supabase Storage, en compartiment privé. Ils ne sont servis qu'après contrôle des droits, et chaque accès est inscrit au journal. |
| **Migrations** | Appliquées pendant la construction, pas au démarrage. |
| **Nettoyage** | Une fois par jour à 3 h (UTC), par la tâche planifiée `/api/taches/quotidienne` : sessions expirées, journal ancien, compteurs anti brute-force. |
| **Limite anti brute-force** | Compteurs gardés dans la base, partagés entre toutes les instances. |

L'offre gratuite de Supabase met en pause un projet resté **inactif une semaine**. La tâche
quotidienne interroge la base chaque jour, ce qui devrait suffire à l'éviter. Vérifie les
conditions en vigueur.

## En local et avec Docker

Rien ne change : `npm run dev` et `docker compose up` utilisent toujours `DB_*` et le disque
(`backend/uploads`). Pour tester en local contre Supabase, mets `DATABASE_URL` (et au besoin
`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`) dans `backend/.env`.

## En cas de problème

| Symptôme | Cause probable |
|---|---|
| La construction échoue sur « Secrets invalides » | `JWT_SECRET` ou `ADMIN_CODE` absent, trop court ou laissé à sa valeur d'exemple |
| La construction échoue sur la connexion à la base | `MIGRATION_DATABASE_URL` incorrecte (mot de passe, caractères spéciaux non encodés), ou projet Supabase en pause |
| `/api/health` répond 503 | `DATABASE_URL` incorrecte. Vérifie que c'est bien l'adresse du Transaction pooler (6543). |
| Toutes les requêtes API répondent 500 | Variables absentes de l'environnement Production. Regarde les logs de la fonction (Vercel → Logs). |
| « Stockage Supabase : … » à l'envoi d'un fichier | `SUPABASE_URL` ou `SUPABASE_SERVICE_ROLE_KEY` incorrecte |
| Les emails ne partent pas | Variables `EMAIL_*`. Avec Gmail, il faut un mot de passe d'application. |
