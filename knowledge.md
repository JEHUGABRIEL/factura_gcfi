# Factura GCFI-Telecom — notes projet

Application de facturation **hors ligne d'abord** (PWA) pour GCFI-Telecom
(République centrafricaine) : clients, produits, factures, PDF A4,
synchronisation Supabase. Interface et contenus en **français**, montants en
**FCFA**, sans décimales en pratique (`Math.round` pour les montants en lettres).

## Nom de l'application (ticket 71)

- Nom affiché partout : **Factura GCFI-Telecom** (titre du document, manifest
  PWA `name` / `short_name: 'Factura GCFI'`, page de connexion, barre latérale,
  nom convivial du facteur TOTP, README, `package.json`
  `factura-gcfi-telecom`).
- **URLs Vercel inchangées** pour l'instant : `https://factura-rca.vercel.app`
  reste l'adresse de production. Le renommage du projet Vercel et/ou le
  pointage d'un domaine `factura.gcfi-telecom.com` fera l'objet d'un ticket
  séparé (même chose pour le dépôt GitHub et le projet Supabase) : ne pas
  modifier les URLs avant cette bascule, les vérifications `curl` et les
  Redirect URLs Supabase en dépendent.
- Identifiants techniques **conservés** volontairement (ce sont des clés de
  stockage, pas du texte affiché) :
  - nom de la base IndexedDB `factura-rca` (`DB_NAME` dans `src/db/db.ts`) :
    renommer une base Dexie en crée une vide et perdrait les données locales ;
  - identifiant de format des sauvegardes : les exports portent désormais
    `app: 'factura-gcfi-telecom'`, mais `restoreBackup` accepte encore
    `'factura-rca'` pour les fichiers produits avant le renommage.
  - `.vercel/project.json` et `supabase/.temp/` ne sont pas versionnés.

## Stack

React 19 + TypeScript + Vite 8, Tailwind 3, Dexie 4 (IndexedDB),
`dexie-react-hooks` (`useLiveQuery`), Zustand (auth), React Router 7,
`@react-pdf/renderer` 4 (PDF), Supabase (`@supabase/supabase-js`, Edge
Functions Deno), `lucide-react` (icônes), `vite-plugin-pwa` (manifest + service
worker), `sharp` (génération d'icônes).

## Commandes

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # tsc -b && vite build  (échoue si le typage échoue)
npx tsc -b --pretty false   # vérification de types seule
npm run lint
npm test          # tests unitaires (node:test, TypeScript exécuté nativement)
npm run icons     # régénère public/pwa-192.png et pwa-512.png depuis logo.svg
npm run verify:pdf  # rend la facture de contrôle dans .verify/ (-- --strict :
                    # échoue aussi sur les valeurs provisoires de company.ts)
npm run preview   # http://localhost:4173
```

Aucun framework de test n'est installé : `npm test` utilise le runner intégré
`node:test`, qui exécute directement les `.ts`. Les tests vivent à côté du code
(`src/config/company.test.ts`, `src/lib/totals.test.ts`, motif `src/**/*.test.ts`).
La vérification d'ensemble reste `npm run build` puis recette manuelle navigateur.

## Où est quoi

- `src/db/db.ts` — `FacturaDB` (Dexie, base `factura-rca` via `DB_NAME`,
  identifiant historique conservé), types `Client`, `Product`, `Invoice`,
  `InvoiceLine`, helper `uuid()`.
- `src/pages/` — `Login`, `ForgotPassword` (`/forgot-password`), `ResetPassword`,
  `Mfa` (`/mfa`, challenge TOTP), `Dashboard`, `Clients`,
  `ClientDetail` (`/clients/:id`), `Products`, `Invoices` (liste, sélection
  multiple et exports), `InvoiceDetail`,
  `InvoiceNew` / `InvoiceEdit` (tous deux via `InvoiceForm`), `ActivityLog`
  (`/activity`, admins), `Security` (`/security`, MFA admin), `Users`
  (`/users`, superadmin), `Loading`.
- `src/components/` — `Layout` (nav filtrée par rôle, synchronisation, toasts),
  `MfaGate` (redirige les sessions AAL1 vers `/mfa`), `InvoiceForm`,
  `ClientFormModal`, `Autocomplete`, `InvoiceHistory`,
  `DuplicateInvoiceModal`, `ConfirmModal` (confirmation destructive
  réutilisable, `role="alertdialog"`, variant `danger`/`warning`, `loading`).
- `src/pages/Dashboard.tsx` — barre « Actions rapides » (liens
  `/invoices/new` et `/invoices`, `syncPending()` avec `useSyncStatus`,
  export/import JSON) rendue en icônes lucide `title` + `aria-label`.
- `src/lib/roles.ts` — rôles (`secretary`, `admin`, `superadmin`), libellés,
  garde-fou « dernier superadmin actif » (`canChangeUserRole`,
  `canToggleUserDisabled`, testés).
- `src/lib/permissions.ts` — règles métier pures (édition/suppression/
  conversion/journal/export/administration) selon le rôle.
- `src/lib/users.ts` — lecture des profils + Edge Functions `create-user` /
  `manage-user` (`service_role`), envoi du lien de réinitialisation.
- `src/lib/toast.ts` — `showToast` / `subscribeToToasts` (événement
  `factura:toast` rendu par `Layout`).
- `src/lib/history.ts` / `historyDisplay.ts` — journal des factures et
  mutualisation des libellés de champs.
- `src/lib/client.ts` — `clientMetrics` (CA cumulé, impayés) de la fiche client.
- `src/lib/clients.ts` — `createClient(input, store)` : écriture unique d'un
  nouveau client (`id`, `createdAt`, `syncStatus: 'pending'`, champs
  trimés), utilisée par `ClientFormModal` pour la création comme pour
  l'édition. Le store est injecté (`db.clients` en production) pour rester
  testable sous `node:test`, sans IndexedDB.
- `src/lib/bulkExport.ts` — noms de fichiers `GCFI-factures-AAAA-MM-JJ.pdf|csv`
  et sérialisation CSV (`;`, BOM UTF-8, échappement des guillemets).
- `src/lib/sync.ts` — `syncPending()` (push des `pending` puis pull), mappers
  row ⇄ entité, colonnes `deleted_at`.
- `src/lib/backup.ts` — `createBackup` / `downloadBackup` / `restoreBackup`
  (JSON `{ app: 'factura-gcfi-telecom', version: 1, clients, products,
  invoices }` ; l'identifiant historique `factura-rca` reste accepté en
  lecture).
- `src/lib/totals.ts` — `computeTotals(lines, remise, tva)` (partagé avec les
  tests) : lignes, sous-total, remise bornée, TVA après remise, total.
- `src/lib/invoices.ts` — `nextInvoiceNumber(date)` → `N°<compteur>/<JJMM>/<AA>-GCFI`
  (compteur global, proformas comprises). Logique pure dans
  `src/lib/invoiceNumber.ts`, testée par `invoiceNumber.test.ts`.
- `src/lib/format.ts` — `formatAmount()` (`12 500 FCFA`, `fr-FR`) et
  `formatDate()` (`JJ/MM/AAAA`) pour l'UI ; le PDF a son propre formatage.
- `src/lib/invoiceStatus.ts` — statuts, libellés et classes de pastille.
- `src/pdf/InvoicePDF.tsx` — `InvoicePage` (une page A4, logo, montant en
  toutes lettres) + `InvoicePDF` (Document autonome d'une facture).
- `src/pdf/InvoicesPDF.tsx` — `Document` multi-pages (une `InvoicePage` par
  facture) pour l'export/impression groupé.
- `supabase/functions/` — Edge Functions Deno `create-user`, `manage-user`
  (service_role) et `_shared` ; exclues d'ESLint (config navigateur).
- `src/config/company.ts` — infos entreprise + `numberToFrenchWords()`.
- `src/lib/testSession.ts` / `src/store/auth.ts` — session de test locale.
- `supabase-schema.sql` — tables, profiles/rôles, policies RLS par commande,
  GRANT `authenticated`, `deleted_at`, RPC `reset_demo_database`.
- `vercel.json` — build Vite, `outputDirectory: dist`, rewrite SPA
  `/(.*) → /index.html` (indispensable pour React Router en production).
- `scripts/generate-icons.js` — `sharp` : `logo.svg` → `pwa-192.png`,
  `pwa-512.png`.

## PDF (`src/pdf/InvoicePDF.tsx`)

- Une seule source de vérité pour la mise en page : styles locaux, aucune
  dépendance UI. Le PDF réaffiche les valeurs **stockées** (`computeTotals`
  seulement pour le formulaire).
- `amount()` : arrondi **entier** (`Math.round`), séparateur de milliers
  espace simple, **sans suffixe** — ex. `98 175`. Les montants du tableau et
  du `TOTAL HT` sont des nombres nus, comme sur les modèles GCFI.
- `THOUSANDS_SEPARATOR = ' '` (espace simple) : react-pdf normalise U+202F et
  U+00A0 en espace simple quelle que soit la police, une espace fine
  insécable est donc inatteignable dans le PDF (vérifié avec Helvetica et
  Inter).
- En-tête (template GCFI) : logo + `company.name` / `company.subtitle` (rouge),
  puis barre noire portant `isoMention`. Bloc références à gauche : `Réf. :`
  (`invoice.reference`), `Date :` en JJ/MM/AA, `Client:` (`clientName`, donc
  `walkinClient.name` pour un client de circonstance), `Objet:`
  (`invoice.objectLabel`).
- Encadré centré `FACTURE :` / `PROFORMA :` + numéro, puis tableau **bordé** à
  5 colonnes (`N°`, `DESIGNATION`, `P.U. HT`, `QTE`, `MONTANT TOTAL HT`) et
  ligne `TOTAL HT` fusionnée, rouge italique.
- Suite : « Arrêté la présente facture à la somme de : … Francs CFA », bloc
  `NB :` si `notes`, tableau de conditions (`SECRETARIAT` / `GCFI Telecom`,
  `paymentMethod` / `paymentDetails`), signatures à droite (`Fait à Bangui,
  le …`, cadre `LE DIRECTEUR`, `company.directorName`).
- Filigrane `GCFI Telecom` gris clair, rotation −45°, `fixed` : une fois par
  page. Pied de page `fixed` encadré : `legalMentions` à gauche, banque et
  contacts à droite.
- Montant en lettres : suffixe **`Francs CFA`** avec une majuscule, montant en
  rouge ; les montants chiffrés n'ont pas de suffixe.
- Totaux (`taxSummary`, `src/lib/document.ts`) : sans remise ni TVA, une seule
  ligne `TOTAL HT` (= `taxable`). Dès qu'une remise ou une TVA existe, le
  détail s'imprime : `Sous-total`, `Remise`, `TVA (x %)`, puis `TOTAL TTC` si
  TVA, sinon `TOTAL GÉNÉRAL`. Le montant en lettres suit toujours le **total
  final** (`tax.total`), jamais le HT.
- Export groupé : `InvoicePage` (une page A4) est réutilisé par
  `InvoicesPDF.tsx`, qui rend un `Document` de N pages ; ne jamais imbriquer un
  second `Document` dans un `Document`. L'impression groupée ouvre un onglet
  (`window.open` avant tout `await`) et charge le blob PDF.
- **Brouillons** : `InvoiceDetail` désactive PDF et Impression quand
  `status === 'draft'` (message « Passez la facture en « Envoyée »… ») ;
  garde aussi les handlers. Pour tester un PDF sur un brouillon, changer
  temporairement le statut via le `<select>` puis revenir.
- A4 = 595,28 × 841,89 pt, marges 30 pt, bas de page 96 pt (place du pied de
  page encadré). Pagination vérifiée à 30 lignes : en-tête du tableau répété
  (`fixed`), dernière ligne solidaire du `TOTAL HT`, filigrane et pied de page
  repris sur chaque page.
- Les en-têtes PDF n'utilisent ni `textTransform` ni `letterSpacing` (rendu
  incohérent) : les libellés sont écrits en majuscules dans le JSX.

## Vérification

- Types : `npx tsc -b --pretty false`. Build complet : `npm run build`.
- Logique : `npm test` (sans framework, `node:test`).
- PDF : `npm run verify:pdf` (39 champs vérifiés, `--strict` sans valeurs
  provisoires). `verify-pdf.mjs` importe `verify-pdf.tsx` via Vite SSR : ne
  jamais importer `./verify-pdf` depuis du code applicatif, Vite résoudrait le
  `.mjs` et exécuterait le script au chargement.
- Recette visuelle : `npm run preview -- --port 4173 --strictPort` puis Chrome,
  ou Playwright en outillage jetable (`playwright-core` + `pdfjs-dist`) dans un
  dossier temporaire supprimé après usage.
- Vérifier un PDF par extraction de texte (`pdfjs-dist/legacy/build/pdf.mjs`) :
  `page.view` = `[0, 0, 595.28, 841.89]` (largeur index 2, hauteur index 3).
  Rendu canvas en Node peu fiable pour Helvetica ; préférer Chrome + pdfjs
  dans une page HTML servie localement.
- Rendu d'un PDF avec pdfjs dans Chrome : le texte se découpe en fragments
  (`87 500` + `FCFA`, interlettrage des titres) — comparer les extractions
  **sans espaces**. Pour une capture, lire `canvas.toDataURL()` : la capture
  d'élément ajoute une icône « image cassée » absente du PDF. Un logo SVG est
  dessiné en vectoriel (aucun XObject image dans le fichier).
- Secrets : `.env.local` n'est jamais lu/synchronisé ; la clé publishable
  Supabase se récupère dans l'en-tête `apikey`, le bundle `dist` la tronque.

## Modèle de données

Tables métier : `clients`, `products`, `invoices`; plus `invoice_history`
(journal) et `profiles` (rôles et comptes).

- Chaque enregistrement porte `syncStatus: 'pending' | 'synced'` ; toute
  écriture locale doit le remettre à `'pending'`.
- **Suppression douce** : `deletedAt?: string` (ISO). On ne `delete()` jamais :
  `update(id, { deletedAt, syncStatus: 'pending' })`. Toutes les `useLiveQuery`
  de listes/KPI filtrent `!deletedAt`.
- `invoices[].clientSnapshot` fige le client au moment de l'émission : supprimer
  un client ne modifie pas les factures déjà émises (exigence comptable).
  `InvoiceForm` retombe sur ce snapshot si le client n'est plus dans la liste et
  l'ajoute aux options d'autocomplétion pour que le champ reste renseigné.
- Le pull (`pullRemoteData`) reporte désormais une suppression distante sur
  la ligne locale via `remoteDeletionPatch` (`syncMerge.ts`, testé) : elle se
  propage entre appareils, et un `deletedAt` local plus récent n'est jamais
  écrasé.
- **Journal (`invoice_history`, ticket 62)** : poussé *et* tiré. La clé locale
  reste un `++id` Dexie, mais chaque entrée porte un `remoteId` (uuid généré
  hors ligne) envoyé dans `entry_id` : c'est la cible de l'upsert
  (`{ onConflict: 'entry_id' }`) et la clé de déduplication du pull
  (`historyPullCandidates` dans `syncMerge.ts`, testé). Un renvoi du même
  journal met donc à jour la ligne au lieu d'en créer une seconde. Le pull lit
  toute la table (elle n'a ni `updated_at` ni suppression douce) et insère par
  `bulkAdd`, jamais `bulkPut` : la clé primaire entière est locale. Une entrée
  locale `pending` n'est jamais écrasée par sa jumelle distante ; les journaux
  poussés avant l'introduction d'`entry_id` sont reconnus par leur clé
  naturelle (facture + action + horodatage normalisé) et ne sont pas dupliqués.
  La policy de lecture réserve le journal aux administrateurs : un compte
  secrétaire reçoit zéro ligne au pull.

## Règles de calcul

`InvoiceForm` calcule en direct, et `InvoicePDF` réaffiche les valeurs stockées :

```
ligne.total   = round2(quantité × prixUnitaire)
subtotal      = Σ ligne.total
discount      = clamp(saisie, 0, subtotal)
taxable       = round2(subtotal − discount)
vatAmount     = round2(taxable × vatRate / 100)     // TVA APRÈS remise
total         = round2(taxable + vatAmount)
```

`vatRate` est un **pourcentage** (19, pas 0,19) dans le formulaire, la base
(`invoices.vat_rate`) et le PDF : ne pas migrer en fraction sans accord, les
factures existantes portent la convention pourcentage.

TVA : champ **vide par défaut** dans le formulaire (donc 0 %) ; la secrétaire
saisit un taux quand il s'applique. `vatRate` est optionnel et relu `?? 0`.
Une remise et/ou une TVA non nulle déclenche le détail (`Sous-total`,
`Remise`, `TVA (x %)`) puis `TOTAL TTC` (TVA) ou `TOTAL GÉNÉRAL` (remise
seule) — voir `taxSummary` dans `src/lib/document.ts`. Sans ajustement, le
document reste 100 % HT comme les modèles GCFI. Statuts : `draft` (Brouillon), `sent` (Envoyée),
`paid` (Payée), `partial` (Partielle), `cancelled` (Annulée), `converted`
(Convertie — proforma transformée en facture).

Tableau de bord (`dashboardMetrics`, `src/lib/dashboard.ts`, testé) : seules
les **factures** (`documentType !== 'proforma'`) comptent. CA du mois = `paid`
sur le mois courant ; impayés = `sent` + `partial` ; « Factures en cours » =
`draft` + `sent` + `partial`. Les proformas sont comptées à part (« Proformas
en attente » : ni `converted` ni `cancelled`) et la liste des 5 dernières
factures les exclut. Montants : `formatAmount` (fr-FR, espace insécable comme
séparateur de milliers, ex. `1 300 000 FCFA`).
Les libellés sont dans `invoiceStatus.ts` — l'UI dit « Envoyée », pas « Émise ».

Une proforma se convertit en facture depuis sa fiche (`convertProforma`,
`src/lib/invoices.ts`) : nouveau document `documentType: 'invoice'` avec le
numéro suivant, proforma d'origine passée en `converted` — les deux écritures
dans une seule transaction. `buildConvertedInvoice` (pur, testé) recopie
client, objet, référence, lignes, totaux, notes et paiement ; la conversion
n'est possible qu'une fois.

## Configuration entreprise

`src/config/company.ts` centralise tout ce qui s'imprime : `name`, `subtitle`,
`isoMention`, `legalMentions`, `address`, `phone`, `email`, `nif`, `rccm`,
`bankName`, `bankAccount`, `bankCode`, `directorName`, `defaultPaymentMethod`,
`defaultPaymentDetails`, `paymentTerms`, `latePenalty`, `thanks`. Les données
réelles de GCFI sont en place depuis le ticket 38. `nif` et `rccm` sont stockés
**sans préfixe** (`P369485 D 001`) : c'est le rendu qui ajoute `NIF :` /
`RCCM :`. `address` est la dernière ligne de `legalMentions` (constante
partagée, pas de copie à maintenir). `public/logo.svg` est le monogramme
vectorisé à partir des factures fournies (rouge `#C8102E` + noir `#0A0A0A`).
Calculs financiers (montants, taux) : ne jamais modifier sans accord explicite.

## Supabase et mode test

- Clés attendues dans `.env.local` : `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`.
- `src/lib/supabase.ts` utilise des valeurs de repli (`https://placeholder...`)
  pour que l'app démarre sans clés ; un `console.warn` le signale.
- **Mode test** : `import.meta.env.DEV` + clés vides ⇒ connexion locale avec
  `test@factura-gcfi-telecom.local` / `test1234`, session en `sessionStorage`.
  Dès que les clés sont renseignées, l'auth Supabase reprend la main.
- La table `invoice_history` distante a une clé primaire `bigint identity`
  locale au serveur ; l'ancien push y écrivait un `id` explicite, ce qui laisse
  la séquence en retard et fait échouer toute nouvelle insertion en
  `duplicate key (id)=(1)`. Le schéma resynchronise la séquence avec
  `setval(pg_get_serial_sequence('public.invoice_history','id'), max(id) + 1,
  false)` : à rejouer si une base a reçu des `id` explicites.
- Sans clés, `syncPending()` retourne `ok: false` avec
  « Supabase n’est pas configuré. » : le compteur de `pending` ne descend pas.
- Après toute modification du schéma, **réexécuter `supabase-schema.sql`** dans
  le SQL Editor, sinon le push échoue en `PGRST204` (colonne inconnue).

### Rôles et gestion des utilisateurs (tickets 55/56)

- La table `public.profiles` est alimentée par le trigger
  `on_auth_user_created` et par le backfill du schéma. Rôles : `secretary`,
  `admin`, `superadmin`. `disabled` (booléen) bloque l'accès sans supprimer le
  compte ; l'Edge Function bannit aussi le compte Auth.
- `src/store/auth.ts` : `setSession()` charge le profil après `getSession()` et à
  chaque `onAuthStateChange` (relecture unique après 400 ms si le trigger n'a
  pas encore commité). Expose `userProfile` (`{ id, email, fullName, role,
  disabled }`), `hasRole(...roles)` (refuse un profil désactivé),
  `refreshProfile()`. Si `profiles` est illisible (RLS/tables absentes), repli
  sur `secretary` pour ne pas bloquer l'app.
- Les écritures de profils passent par `create-user` et `manage-user`
  (`service_role`). Le client ne peut que lire son propre profil, ou tous les
  profils s'il est superadmin actif. La policy utilise `public.is_superadmin()`
  en `security definer` : **ne jamais remplacer par un `exists` direct sur
  `profiles`**, cela provoque une récursion RLS.
- La règle « dernier superadmin » est vérifiée côté client (`roles.ts`) et dans
  `manage-user` : impossible de rétrograder ou désactiver le dernier superadmin
  actif.
- Bootstrap du premier superadmin : créer le compte dans Auth, puis exécuter
  `update public.profiles set role = 'superadmin' where email = '...';`.
- Déploiement des fonctions (CLI Supabase, une fois par changement) :

  ```bash
  npx supabase link --project-ref <ref-du-projet>
  npx supabase functions deploy create-user
  npx supabase functions deploy manage-user
  ```

- Réinitialisation : le superadmin envoie l'email via
  `resetPasswordForEmail` ; le lien ouvre `/reset-password`. Ajouter
  `http://localhost:5173/reset-password` (et l'URL de production) dans
  Authentication → URL Configuration → Redirect URLs.
- Un compte désactivé est déconnecté au prochain chargement de l'app ; le ban
  Auth empêche aussi le renouvellement de session.

### Audit d'exposition (ticket 64)

- RLS activée sur les cinq tables ; toutes les policies portent une expression
  métier (`is_active_staff`, `is_admin`, `is_superadmin`, `id = auth.uid()`),
  aucune n'est en `true`. `profiles` n'accorde que `SELECT` au rôle
  `authenticated` : les écritures passent obligatoirement par les Edge Functions
  en `service_role`.
- Supabase donne par défaut `TRUNCATE`, `TRIGGER`, `REFERENCES` aux rôles `anon`
  et `authenticated` sur chaque nouvelle table, et `TRUNCATE` **contourne la
  RLS**. Le schéma révoque tout `anon` et ces trois droits à `authenticated`.
  À rejouer si le projet reçoit un jour `alter default privileges`.
- La clé `service_role` n'est ni dans `dist/` ni dans le dépôt : seule la clé
  publishable est inlinée par Vite. Piège de grep : la chaîne `sb_secret_`
  apparaît dans `supabase-js` (détection de préfixe de clé), ce n'est pas un
  secret.
- Aucun bucket Storage n'est créé : rien à contrôler côté fichiers.
- Tests IDOR rejouables (session secrétaire temporaire) : facture envoyée,
  payée ou convertie non modifiable (0 ligne affectée), suppression physique sans effet
  (`204` mais facture intacte), profils limités à son propre enregistrement,
  auto-promotion et modification du superadmin refusées (`403`), journal
  illisible (0 ligne), appel anonyme `401`, jeton d'un compte désactivé sans
  effet.
- `reset_demo_database` est réservée par `is_superadmin()` dans son corps même
  (pas seulement par le bouton masqué) : ne jamais l'appeler en test avec un
  rôle non superadmin.

### Permissions métier (ticket 57)

- `src/lib/permissions.ts` centralise les règles : création ouverte à tous,
  édition d'une facture réservée aux admins (secrétaire : brouillon seulement),
  suppression/conversion/journal/administration réservés selon le rôle.
- UI : la secrétaire ne voit pas `Supprimer`, ne peut pas modifier une facture
  émise (lien grisé et formulaire bloqué) et reçoit le message « Facture émise
  — contactez un administrateur pour toute correction. ». Les liens
  `Utilisateurs`, `Journal d'activité` et le bouton de réinitialisation sont
  masqués selon le rôle.
- Toute action refusée affiche le toast « Action non autorisée » via
  `src/lib/toast.ts` ; `Layout` écoute les événements et les rend.
- RLS Supabase : `invoices_update_by_role` empêche la secrétaire de modifier
  une facture hors `draft` ou de la supprimer en douce (le `WITH CHECK` impose
  `deleted_at is null`). Les `DELETE` physiques sont réservés aux admins.
- La réinitialisation passe par la RPC `reset_demo_database` (`security
  definer`) qui vérifie `is_superadmin()` : le bouton masqué n'est pas la seule
  protection.

### Vérification serveur des permissions (ticket 65)

- `invoices_update_by_role` applique `status = 'draft'` dans son `USING` pour
  une secrétaire active. Une facture `sent` ou plus avancée n'est donc pas
  retournée par PostgREST et l'UPDATE affecte 0 ligne, même en appel direct.
  `is_admin()` et `is_active_staff()` sont `security definer` pour éviter la
  récursion RLS sur `profiles`.
- `invoices_delete_admin` réserve le DELETE physique à `is_admin()`.
  `reset_demo_database` vérifie `is_superadmin()` dans son corps et lève
  `42501` sinon.
- `create-user` et `manage-user` appellent `requireSuperadmin(req)` avant toute
  action : le JWT est validé par `auth.getUser()`, puis le profil est relu avec
  `service_role` et doit être superadmin actif. Un secrétaire reçoit `403`.
- Test de contournement console, connecté en secrétaire :

  ```js
  const { data, error } = await supabase
    .from('invoices')
    .update({ notes: 'bypass' })
    .eq('id', '<id-facture-sent>')
    .select('id, notes')
  // data === [] (0 ligne), error === null ; la facture distante reste intacte.
  ```

- `src/lib/accessControl.test.ts` rejoue ces contrôles sans session réelle :
  policies RLS, helpers `security definer`, Edge Functions, RPC reset et matrice
  des rôles.

### Authentification et MFA (ticket 66)

- `src/store/auth.ts` refuse toute session dont `email_confirmed_at` est vide
  (`isEmailConfirmed`) et traduit l'erreur Supabase `email_not_confirmed` en
  message français. Le contrôle s'applique aussi à `setSession()`, donc à une
  session restaurée, pas seulement au formulaire de login.
- `/forgot-password` envoie `resetPasswordForEmail` avec
  `redirectTo = <origine>/reset-password` et répond volontairement de façon
  neutre (« si un compte existe… ») pour ne pas révéler les emails connus.
- `/security` est réservé aux admins/superadmins : enrôlement TOTP Supabase,
  QR code, clé manuelle, vérification du premier code et désactivation.
  `/mfa` challenge les sessions AAL1 ; `MfaGate` redirige vers `/mfa` dès qu'un
  facteur TOTP vérifié existe et que le niveau courant n'est pas `aal2`.
- L'enrôlement n'est pas imposé à un admin qui n'a encore aucun facteur : il
  voit l'invitation dans `/security`. Dès qu'un facteur est vérifié, le
  challenge devient obligatoire à chaque login.
- `src/lib/testSession.ts` reste limité à `DEV` sans clés Supabase ; il ne doit
  jamais être activé en production.

Configuration Supabase (dry-run par défaut, `--apply` pour modifier) :

```bash
SUPABASE_ACCESS_TOKEN=...            # token avec auth:write
SUPABASE_PROJECT_REF=...
AUTH_SITE_URL=https://factura.example
AUTH_SMTP_HOST=smtp.resend.com       # option A ; omettre pour l'option B
AUTH_SMTP_PORT=465
AUTH_SMTP_USER=resend
AUTH_SMTP_PASS=re_...
AUTH_SMTP_ADMIN_EMAIL=no-reply@factura.example
AUTH_SMTP_SENDER_NAME=Factura GCFI-Telecom

npm run auth:configure               # affiche seulement le diff
npm run auth:configure -- --apply    # applique
```

- Le script force `mailer_autoconfirm=false`,
  `mailer_allow_unverified_email_sign_ins=false`, `mailer_otp_exp=3600`, active
  `mfa_totp_enroll_enabled`/`mfa_totp_verify_enabled` et fusionne l'URL
  `/reset-password` dans `uri_allow_list`. Il ne journalise jamais le mot de
  passe SMTP.
- Option A (Recommandée) : Resend, host `smtp.resend.com`, port `465`, user
  `resend`, mot de passe = clé API, expéditeur vérifié. Option B : SMTP Supabase
  par défaut, limité à 2 emails/heure et aux membres de l'organisation ; à
  éviter en production.
- Limites Supabase : les quotas sont comptés par tranches de 5 minutes et par
  IP. Le script met `rate_limit_token_refresh=25` (≈ 5/min, couvre aussi les
  refresh tokens) et `rate_limit_email_sent=3` (3 emails/heure au niveau du
  projet). Supabase ne permet pas nativement 3/heure **par email** sur
  `/auth/v1/recover` : il n'y a qu'un cooldown de 60 s par utilisateur. Une
  limite stricte par email exigerait un proxy auth/Edge Function ; un middleware
  Vercel ne voit pas les appels directs du navigateur à Supabase.
- `create-user` utilise `email_confirm: true` : les comptes créés par le
  superadmin sont confirmés d'office. Pour exiger un clic de confirmation pour
  chaque utilisateur, il faudra passer à un flux d'invitation
  (`inviteUserByEmail`) — non implémenté dans ce ticket.
- Ajouter aussi l'URL de production `https://<domaine>/reset-password` dans
  Authentication → URL Configuration → Redirect URLs (le script le fait si
  `AUTH_SITE_URL` est fourni).
- Recette manuelle : compte non confirmé ⇒ login refusé ; reset depuis
  `/forgot-password` ⇒ email reçu et lien invalide après 1 h ; admin ⇒ activer
  TOTP dans `/security`, se déconnecter, se reconnecter ⇒ `/mfa` demande le
  code.

### En-têtes de sécurité et CSP (ticket 67)

- `vercel.json` applique à toutes les réponses : HSTS
  `max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options:
  nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
  strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(),
  geolocation=()`, ainsi que COOP/CORP `same-origin`, `X-Permitted-Cross-Domain-Policies:
  none` et `X-XSS-Protection: 0`.
- CSP : `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'
  'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'
  https://*.supabase.co; font-src 'self' data:; frame-ancestors 'none';
  object-src 'none'; base-uri 'self'; form-action 'self'`. Inter est auto-hébergée
  via `@fontsource-variable/inter` : ne pas remettre Google Fonts, sinon CSP et
  vie privée se dégradent. Toute nouvelle API externe doit être ajoutée à
  `connect-src` (et `img-src` si des images distantes sont affichées).
- Le fallback SPA utilise `/((?!\\.env|\\.git).*)` : Vercel sert d'abord les
  fichiers du build, puis applique les rewrites. `/.env` et `/.git/HEAD` ne
  correspondent donc plus à `index.html` et retournent 404. Le service worker PWA
  exclut aussi ces chemins (`navigateFallbackDenylist`) pour ne pas servir
  `index.html` depuis le cache lors d'une navigation.
- `src/lib/securityHeaders.test.ts` verrouille les en-têtes, la CSP, l'absence de
  Google Fonts, le rewrite et la denylist du service worker.
- Vérification après déploiement (production : `https://factura-rca.vercel.app`,
  URL du projet Vercel historique — le renommage du domaine est traité
  séparément, voir « Nom de l'application (ticket 71) ») :

  ```bash
  curl -sS -I https://factura-rca.vercel.app | grep -Ei \
    'strict-transport|content-security|x-content-type|x-frame|referrer|permissions|cross-origin'
  curl -sS -o /dev/null -w '%{http_code}\n' https://factura-rca.vercel.app/.env
  curl -sS -o /dev/null -w '%{http_code}\n' https://factura-rca.vercel.app/.git/HEAD
  # Attendu : 404 pour les deux derniers.
  ```

  Puis relever le score sur
  `https://securityheaders.com/?q=https://factura-rca.vercel.app` et le noter
  ici. Avant le déploiement du ticket 67, la production renvoyait encore 200 pour
  `/.env` et `/.git/HEAD` (ancien rewrite `/(.*)`) et securityheaders.com donnait
  **D** : HSTS seul, CSP/X-Frame-Options/X-Content-Type-Options/Referrer-Policy/
  Permissions-Policy manquants (relevé le 09/12/2026). Après déploiement,
  viser A/A+ et vérifier qu'aucun avertissement critique ne subsiste.

## Pièges

- **`useLiveQuery` doit recevoir un querier `async`/`await`.** Passer
  `db.x.get(id).then(...)` fait inférer `PromiseExtended<T>` et casse le typage
  (27 erreurs déjà rencontrées). Écrire `useLiveQuery(async () => { ... })`.
- `verbatimModuleSyntax` : importer les types avec `import type` (sinon erreur de
  build). `noUnusedLocals` / `noUnusedParameters` sont actifs.
- Pour lister les éléments supprimés, utiliser `where('deletedAt').above('')`
  (index Dexie v2) plutôt que `.notEqual(undefined)`, non typable.
- Purge (Dashboard → Nettoyage) : refusée tant qu'il reste des suppressions
  `pending`, sinon la ligne distante survive et revient au pull. Elle ne cible
  que `syncStatus !== 'pending'`.
- Réinitialisation de démonstration (`resetDemoDatabase`, `src/lib/reset.ts`) :
  la RPC distante `reset_demo_database` (superadmin) est appelée **avant** le
  `clear()` Dexie — si elle échoue (session expirée, hors ligne, rôle refusé),
  rien n'est effacé localement, sinon le pull suivant ramènerait les anciennes
  lignes. Sans clés Supabase, seul le local est vidé.
- Impression PDF : `window.open('', '_blank')` **avant** tout `await`
  (après un `await`, Chrome bloque le popup ; l'option `noopener` renverrait
  `null`). On injecte ensuite l'URL du blob dans l'onglet.
- Icônes PWA : PNG générés par `npm run icons` ; ne pas remettre de SVG dans le
  manifest (404 DevTools). Le précache peut lister les PNG en double.
- Montant en lettres (`numberToFrenchWords`) : 90–99 se construisent sur la base
  80, le reste vaut donc 17, 18 ou 19, absents de `UNITS` (d'où un
  « quatre-vingt-undefined » corrigé) ; 71 = « soixante et onze », mais
  91 = « quatre-vingt-onze » (pas de « et »).
- Bundle : ~1,9 Mo (≈650 kB gzip) à cause de `@react-pdf/renderer`, avertissement
  Vite « chunk > 500 kB » attendu.
- Charte : `brand.red #C8102E`, `brand.black #0A0A0A`, `brand.white #FFFFFF`,
  `brand.gray #F5F5F5`, police Inter, fond de page `#F5F5F5`.
- Boutons d'action en icônes (colonne Actions de `Invoices`, barre du
  Dashboard) : **toujours visibles**, `text-gray-500` au repos, teinte
  `brand-red`/`red-50` pour les actions destructives. Ne jamais reprendre
  `md:opacity-0 group-hover:opacity-100` (hérité du bouton Dupliquer) : sur
  desktop l'icône devient invisible, ce qui a déjà été signalé comme un bug.
  Chaque bouton icône porte un `aria-label` et un `title`.
- Toute modale de formulaire doit être rendue **hors** du `<form>` qui
  l'ouvre. La modale « Nouveau client » de `InvoiceForm` vivait dans le
  formulaire de facture : un clic sur « Enregistrer » soumettait aussi la
  facture, qui pouvait être enregistrée et changer de page, démontant la
  modale avant l'écriture du client (client perdu). Voir `src/lib/clients.ts`.
- Colonnes « Actions » : liens et boutons en icônes (`Pencil`, `Trash2`,
  `Eye`, `UserCog`, `UserX`/`UserCheck`, `KeyRound`…), `title` + `aria-label`
  obligatoires, `h-7 w-7` et `hover:bg-brand-gray`.
- Suppressions et actions destructives : passer par `ConfirmModal`
  (`src/components/ConfirmModal.tsx`), pas par `window.confirm`. La modale
  reçoit `open`, `onClose`, `onConfirm`, `title`, `message`.
