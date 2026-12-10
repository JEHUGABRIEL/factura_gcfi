# Factura GCFI-Telecom

Application de facturation hors ligne (React + Vite + TypeScript) pour
GCFI-Telecom (République centrafricaine) : gestion des clients et des produits, factures avec
TVA et remise, export PDF A4, synchronisation Supabase quand le réseau revient.

## Prérequis

- **Node.js 22.6 ou plus récent** — les tests sont des fichiers `.ts` lancés
  directement par `node --test` (dépassement de types natif de Node, absent de
  Node 20).
- npm 10 ou plus récent.

## Installation

```bash
npm install
cp .env.example .env.local     # Windows : copy .env.example .env.local
```

Renseigner ensuite les deux variables dans `.env.local` (voir plus bas). Sans
elles, l'application démarre en local (IndexedDB) mais la synchronisation
échoue et l'écran de connexion Supabase est inutilisable.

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

`.env.local` n'est jamais versionné ; `.env.example` sert de modèle. La clé
publishable est visible côté navigateur : les droits réels sont dans les
policies RLS de `supabase-schema.sql`.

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
Authentication → URL Configuration → Redirect URLs.

## Notes projet

`knowledge.md` (racine) rassemble les notes de travail : commandes, conventions,
pièges connus (formatage des montants dans le PDF, pagination, statuts réels) et
procédure de vérification. À lire avant de modifier le PDF ou la synchronisation.

## Intégration continue et déploiement

`.github/workflows/ci.yml` exécute `npm ci`, `npx tsc -b`, `npm test` et
`npm run build` sur chaque push et pull request vers `main`. Le déploiement
Vercel s'appuie sur `vercel.json` (build Vite, rewrite SPA vers `index.html`).
