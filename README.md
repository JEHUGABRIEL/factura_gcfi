# Factura GCFI-Telecom

Application de facturation hors ligne (React + Vite + TypeScript) pour
GCFI-Telecom (République centrafricaine) : gestion des clients et des produits, factures avec
TVA et remise, export PDF A4, synchronisation Supabase quand le réseau revient.

Pour utiliser Factura au quotidien, consulter le [guide utilisateur en français](docs/guide-utilisateur.md).

## Prérequis

- **Node.js 22.6 ou plus récent** — les tests sont des fichiers `.ts` lancés
  directement par `node --test` (dépassement de types natif de Node, absent de
  Node 20).
- npm 10 ou plus récent.

## Installation

```bash
npm install
cp .env.example .env.development.local   # Windows : copy .env.example .env.development.local
```

Renseigner ensuite les deux variables du projet Supabase de **développement**
(`factura-rca-dev`, voir plus bas). Sans elles, l'application démarre en local
(IndexedDB) avec la session de test et la synchronisation est désactivée :
le développement ne touche jamais la base de production.

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run dev` | serveur de développement Vite (http://localhost:5173) |
| `npm run build` | `tsc -b` puis build de production dans `dist/` |
| `npm test` | tests unitaires (`node --test`, fichiers `src/**/*.test.ts`) |
| `npm run icons` | régénère `public/pwa-192.png` et `public/pwa-512.png` depuis `public/logo.svg` |
| `npm run verify:pdf` | rend la facture de contrôle et vérifie chaque champ du PDF (valeurs de `src/config/company.ts`), sortie dans `.verify/controle.pdf` ; `-- --strict` échoue aussi sur les valeurs provisoires |
| `npm run lint` | ESLint sur tout le projet |
| `npm run preview` | sert le build de production (http://localhost:4173) |

## Variables d'environnement

| Variable | Contenu |
| --- | --- |
| `VITE_SUPABASE_URL` | URL du projet Supabase, `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | clé publishable (ou anon) du projet |

Deux fichiers locaux, jamais versionnés, séparent les environnements :

- `.env.development.local` : projet Supabase de développement `factura-rca-dev` ;
- `.env.production.local` : projet de production `factura-rca`, uniquement pour
  un build local (`npm run build`). Vercel ne lit pas ce fichier : il injecte
  ses propres variables par environnement (Production vs Preview).

`.env.example` sert de modèle. La clé publishable est visible côté navigateur :
les droits réels sont dans les policies RLS de `supabase-schema.sql`. En
développement, `src/lib/supabase.ts` refuse de démarrer si l'URL pointe vers le
projet de production (sauf override explicite, voir `knowledge.md`).

## Structure de `src/`

- `main.tsx`, `App.tsx` — point d'entrée et routes (react-router).
- `pages/` — `Login`, `ResetPassword`, `Dashboard`, `Clients`, `ClientDetail`,
  `Products`, `Invoices`, `InvoiceDetail`, `InvoiceNew`, `InvoiceEdit`,
  `ActivityLog`, `Users`.
- `components/` — `Layout` (navigation + bouton de synchronisation),
  `InvoiceForm`, `ClientFormModal`, `Autocomplete`.
- `db/` — base Dexie (IndexedDB) et types `Client`, `Product`, `Invoice`.
- `lib/` — synchronisation Supabase (`sync.ts`), rôles (`roles.ts`),
  permissions métier (`permissions.ts`), gestion des utilisateurs (`users.ts`),
  totaux, statuts de facture, formats, sauvegarde/restauration JSON.
- `pdf/` — document A4 `@react-pdf/renderer`.
- `config/` — informations de l'entreprise et montant en toutes lettres.
- `store/`, `hooks/` — session (`zustand`) et état de synchronisation.

## Gestion des utilisateurs (superadmin)

La page `/users` est réservée au rôle `superadmin` (table `profiles`). Les
opérations sensibles passent par deux Edge Functions déployées avec la CLI
Supabase :

```bash
npx supabase link --project-ref <ref-du-projet>
npx supabase functions deploy create-user
npx supabase functions deploy manage-user
```

Le schéma `supabase-schema.sql` doit être réexécuté avant la première
utilisation : il contient les policies RLS par rôle et la RPC
`reset_demo_database` (superadmin). Pour le premier superadmin, créer le compte
dans Supabase Auth puis exécuter
`update public.profiles set role = 'superadmin' where email = '...';`.
Le lien de réinitialisation ouvre `/reset-password` : ajouter cette URL dans
Authentication → URL Configuration → Redirect URLs. Le login propose aussi
« Mot de passe oublié ? » (`/forgot-password`). Les admins activent la double
authentification TOTP dans `/security` ; voir la section ticket 66 de
`knowledge.md` et `npm run auth:configure`.

## Journalisation et alertes

Le journal des factures est append-only et les événements sensibles
(connexions échouées, accès admin refusés, suppressions, PDF signés) sont
enregistrés dans `security_events`. Déployer la fonction d'alerte sans
vérification JWT à la passerelle (elle contrôle elle-même le rôle admin pour
les événements authentifiés) et configurer si besoin le destinataire :

```bash
npx supabase functions deploy security-alert --no-verify-jwt
npx supabase secrets set SECURITY_ALERT_EMAIL=securite@example.com
```

Sans `RESEND_API_KEY`/`NOTIFY_FROM_EMAIL`, les événements restent consultables
dans Supabase → Logs et `security_events`. La procédure de vérification et la
rétention des logs Auth sont décrites dans `knowledge.md` (ticket 70).

## Notes projet

`knowledge.md` (racine) rassemble les notes de travail : commandes, conventions,
pièges connus (formatage des montants dans le PDF, pagination, statuts réels) et
procédure de vérification. À lire avant de modifier le PDF ou la synchronisation.

## Intégration continue et déploiement

`.github/workflows/ci.yml` exécute `npm ci`, `npm audit --audit-level=high`,
`npx tsc -b`, `npm test`, `npm run verify:pdf` et `npm run build` sur chaque
push et pull request vers `main`. Le déploiement
Vercel s'appuie sur `vercel.json` : build Vite, en-têtes de sécurité/CSP, rewrite
SPA vers `index.html` en excluant `/.env` et `/.git` (404). Les polices Montserrat
(et Inter pour l'en-tête de la sidebar) sont auto-hébergées pour rester
compatibles avec la CSP. Après déploiement, vérifier
les en-têtes et le score sur securityheaders.com (voir ticket 67 dans
`knowledge.md`).
