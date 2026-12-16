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
npm run detect-duplicates   # audit des doublons clients → duplicates-report.json
npm run cleanup-duplicates -- --confirm   # purge guidée par ce rapport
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
- Polices : le corps des factures est composé en Montserrat ; l'en-tête
  (nom, sous-titre, mention ISO) et le filigrane gardent DM Serif Display.
  Les TTF des deux familles sont dans `public/fonts`.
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
  le …`, cadre `LE DIRECTEUR`, `company.directorName`). Le repli
  `company.defaultPaymentDetails` ne s'applique qu'à une facture **sans** moyen
  de paiement (ticket 75).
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

## Formulaire de facture (tickets 74 et 75)

### Brouillon automatique (ticket 74)

- `src/lib/invoiceDraft.ts` (testé) porte tout le contrat : clé
  `invoice-draft-new` pour une création, `invoice-draft-{id}` pour une édition,
  payload versionné (`DRAFT_VERSION`), lecture stricte (`parseInvoiceDraft`
  refuse un JSON invalide, une version inconnue ou une ligne sans clé) et
  écriture tolérante (quota dépassé ou navigation privée ⇒ `false`, le
  formulaire continue de fonctionner).
- `InvoiceForm` lit le brouillon **dans l'initialiseur `useState`** : l'état
  démarre directement restauré, sans formulaire vide intermédiaire et sans
  risque d'écraser le brouillon au premier rendu. Un `useEffect` le réécrit à
  chaque modification ; `savedAt` est calculé **dans l'effet**, jamais dans le
  `useMemo` (sinon l'effet se relancerait à chaque rendu).
- Bandeau « Un brouillon non enregistré a été restauré. » avec le bouton
  « Ignorer et repartir de zéro », qui purge la clé et remet les valeurs de
  `initialFormValues(invoice)` : valeurs de la facture en édition, formulaire
  vierge en création.
- `clearInvoiceDraft` après **chaque** `db.invoices.put` réussi (création et
  édition) ; `beforeunload` avec `preventDefault()` tant que le brouillon n'est
  pas enregistré (les navigateurs imposent leur propre message).
- Un formulaire vierge n'est **pas** stocké (`isDraftWorthSaving`) : sinon le
  bandeau apparaîtrait à chaque visite de « Nouvelle facture ».
- Seules les données métier sont sérialisées — jamais de signature, cachet,
  jeton ou mot de passe (vérifié par un test).
- Le brouillon est **local au navigateur** (aucune synchronisation) et survit à
  « Annuler » (navigation SPA) : c'est voulu, on peut revenir sur une saisie
  abandonnée.
- Garde `mountedKeyRef` : si le composant était réutilisé pour une autre
  facture, l'état courant n'est jamais écrit sous la nouvelle clé.

### Moyens de paiement (ticket 75)

- `paymentMethodOptions` (`supabase/functions/_shared/company.ts`, réexporté par
  `src/config/company.ts`) : `{ id, label, details }` — orange money
  (`72727208`), virement BGFI (`37151239101-82`), virement CBCA
  (`37325308301-33`), espèce (détail vide), chèque (« À l'ordre de GCFI
  Telecom »), `custom`. `company.defaultPaymentMethod` et
  `company.defaultPaymentDetails` sont **dérivés** de la première option (repli
  des factures sans paiement) ; `company.paymentMethods` est la liste des
  libellés.
- `src/lib/paymentMethods.ts` (testé) : `paymentMethodOptionId(label)` fait le
  mapping rétroactif — un ancien libellé libre (`Par mobile money`,
  `En espèces`) tombe sur `custom` et **son texte est conservé** dans le champ
  « Libellé » ; `isPaymentDetailsLocked(id)` ne verrouille le numéro que
  lorsque l'option le fournit.
- Formulaire : le `<select>` remplit `paymentDetails` dès la sélection, le champ
  passe en `readOnly` (fond gris) avec un bouton crayon « Modifier le numéro »
  (`title` + `aria-label`) pour le déverrouiller ; « En espèce » et « Autre »
  laissent la saisie libre ; texte d'aide sous le sélecteur.
- PDF : `paymentDetails` ne retombe sur le numéro par défaut **que** si la
  facture n'a aucun moyen de paiement — sinon « En espèce » imprimerait le
  numéro Orange Money. Même règle dans `generate-signed-pdf/render.ts`.
- Aucune migration : le libellé enregistré reste la source de vérité imprimée.

## Doublons de clients (ticket 76)

Règles (`src/lib/clientDuplicates.ts`) : un téléphone normalisé (chiffres
uniquement) n'appartient qu'à un seul client — règle prioritaire pour le motif
affiché — et deux fiches ne peuvent pas porter le même nom normalisé
(`trim`, minuscules, accents retirés, ponctuation retirée). Les fiches
`deletedAt` ne comptent jamais. Conséquence assumée : deux « Michel » sans
lien sont refusés ; un administrateur peut forcer, une secrétaire jamais.

- Création : `createClient(input, store, { role, force })` lève
  `DuplicateClientError` (qui porte la fiche existante). La dérogation est
  revérifiée dans la fonction, pas seulement dans l'interface.
- Édition : `checkClientDuplicate(..., excludeId)` ignore la fiche modifiée.
- Modale (`ClientFormModal`) : « Utiliser ce client » (sélection) et, pour un
  administrateur seulement, « Créer quand même » / « Enregistrer quand même ».
- Fusion (`src/lib/clientMerge.ts`, page `/clients/merge`, admin) : le maître
  garde son identité, les factures des autres fiches passent sur son `clientId`,
  les fiches sont marquées supprimées, et chaque facture reçoit une entrée
  `client_merged` (`mergedFrom` / `mergedTo`) dans `invoice_history`. Le
  `clientSnapshot` n'est jamais réécrit.
- Secrétaire : « Signaler un doublon » sur `/clients` liste les groupes
détectés localement et ouvre un email prérempli vers `company.email`.
- Scripts : `detect-duplicates` lit Supabase (clients non supprimés) et écrit
  `duplicates-report.json` (gitignoré) ; `cleanup-duplicates` exige `--confirm`,
  garde la fiche la plus ancienne de chaque groupe, réaffecte les factures et
  marque les autres `deleted_at`. Identifiants : `SUPABASE_SERVICE_ROLE_KEY`,
  ou `SUPABASE_ANON_KEY` + `ADMIN_EMAIL` + `ADMIN_PASSWORD` (session admin,
  soumise aux RLS). Node n'a pas d'IndexedDB : l'audit porte sur la base
  partagée, pas sur les données locales d'un appareil.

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
(journal), `security_events` (journal de sécurité) et `profiles` (rôles et
comptes).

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
- **Journal (`invoice_history`, tickets 62 et 70)** : poussé *et* tiré. La clé
  locale reste un `++id` Dexie, mais chaque entrée porte un `remoteId` (uuid
  généré hors ligne) envoyé dans `entry_id` : c'est la cible de l'upsert
  (`{ onConflict: 'entry_id', ignoreDuplicates: true }`) et la clé de
  déduplication du pull (`historyPullCandidates` dans `syncMerge.ts`, testé).
  Un renvoi du même journal ne crée pas de doublon et n'écrase jamais la ligne
  existante. Le pull lit toute la table (elle n'a ni `updated_at` ni suppression
  douce) et insère par `bulkAdd`, jamais `bulkPut` : la clé primaire entière est
  locale. Une entrée locale `pending` n'est jamais écrasée par sa jumelle
  distante ; les journaux poussés avant l'introduction d'`entry_id` sont
  reconnus par leur clé naturelle (facture + action + horodatage normalisé) et
  ne sont pas dupliqués. La table est **append-only** : `update`/`delete` sont
  révoqués pour `authenticated` et un trigger les refuse même pour
  `service_role`. Seul `reset_demo_database` (superadmin) ouvre l'exception
  locale `factura.allow_history_reset`. La policy de lecture réserve le journal
  aux administrateurs : un compte secrétaire reçoit zéro ligne au pull.
- **Circuit de validation (ticket 73, modèle local v6)** : `Invoice.status`
  accepte en plus `'pending_approval'`, `'approved'` et `'rejected'`
  (`InvoiceStatus` dans `src/db/db.ts`), et la facture porte huit champs
  facultatifs — `approvalRequestedAt`, `approvalRequestedBy`, `approvedAt`,
  `approvedBy`, `rejectionReason`, `sentAt`, `sentBy`, `sentChannel`. Tous
  valent `undefined` tant que l'étape n'est pas franchie : une facture créée
  avant le circuit reste donc hors circuit sans réécriture (l'`upgrade` n'est
  qu'un bump de schéma). Côté Supabase, les colonnes sont nullables et la
  contrainte `invoices_status_check` liste les neuf statuts. Les trois statuts
  du circuit sont dans `WORKFLOW_STATUSES` (`src/lib/invoiceStatus.ts`) et
  **pas** dans `INVOICE_STATUSES` : ils ne doivent jamais être proposés dans le
  menu manuel de statut, qui contournerait l'approbation. Si la fiche affiche
  un statut du circuit, son menu de statut l'ajoute en option **désactivée** :
  sans elle, le `<select>` retomberait sur « Brouillon » et afficherait un
  statut faux.
- **Boutons du circuit (fiche facture)** : « Soumettre à l’approbation »
  (`draft` → `pending_approval`, secrétaire et administrateurs),
  « Approuver » et « Rejeter » (`pending_approval` → `approved` / `rejected`,
  administrateurs seulement). Les règles sont dans `canSubmitForApproval` et
  `canDecideApproval` (`src/lib/permissions.ts`, testées) ; les écritures et
  l'horodatage dans `src/lib/invoiceWorkflow.ts`. Chaque transition met à jour
  le statut, `updatedAt`, `syncStatus: 'pending'` et les champs du circuit,
  puis PostgreSQL journalise `status_changed` à la synchronisation. Le rejet exige
  un motif (`rejectionReason`), affiché sur la fiche ; soumettre ou approuver
  efface la décision précédente (`approved*`, `rejectionReason` remis à
  `undefined`, ce que Dexie traduit par une suppression de clé).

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

`src/config/company.ts` réexporte la configuration partagée
(`supabase/functions/_shared/company.ts`), qui centralise tout ce qui
s'imprime : `name`, `subtitle`,
`isoMention`, `legalMentions`, `address`, `phone`, `email`, `nif`, `rccm`,
`bankName`, `bankAccount`, `bankCode`, `directorName`, `paymentMethodOptions`,
`defaultPaymentMethod`, `defaultPaymentDetails`, `paymentTerms`, `latePenalty`,
`thanks`. Les deux valeurs par défaut de paiement sont dérivées de
`paymentMethodOptions[0]` (ticket 75), pas écrites en dur. Les données
réelles de GCFI sont en place depuis le ticket 38. `nif` et `rccm` sont stockés
**sans préfixe** (`P369485 D 001`) : c'est le rendu qui ajoute `NIF :` /
`RCCM :`. `address` est la dernière ligne de `legalMentions` (constante
partagée, pas de copie à maintenir). `public/logo.svg` est le monogramme
vectorisé à partir des factures fournies (rouge `#C8102E` + noir `#0A0A0A`).
Calculs financiers (montants, taux) : ne jamais modifier sans accord explicite.

## Supabase et mode test

- Clés attendues (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) dans
  `.env.development.local` en développement, `.env.production.local` pour un
  build local de production, ou l'environnement Vercel (ticket 69). `.env.local`
  reste un repli historique chargé dans les deux modes.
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
- Connexion par mot de passe : la fonction `password-login` réserve une vérification
  par email normalisé dans PostgreSQL. Cinq échecs en quinze minutes bloquent les
  nouvelles connexions pour quinze minutes. Le compteur est partagé entre appareils.
  Les erreurs réseau et les refus temporaires de Supabase ne comptent pas comme
  mots de passe incorrects. La réinitialisation du mot de passe et le renouvellement
  des sessions passent par leurs flux existants.
- Pour publier ce changement, appliquer la migration `20261216009700`, déployer
  `password-login` avec `--no-verify-jwt`, puis sélectionner la fonction Postgres
  `public.check_password_login_lock` pour le hook **Custom Access Token** dans
  **Authentication → Hooks** avant de publier le frontend. Ce hook, disponible
  sur Free, bloque aussi une nouvelle session par mot de passe pendant un verrou
  actif. Les échecs envoyés directement à Supabase restent soumis à sa limite par IP.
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
  object-src 'none'; base-uri 'self'; form-action 'self'`. Montserrat est
  auto-hébergée via `@fontsource-variable/montserrat` (Inter reste pour
  l'en-tête de la sidebar) : ne pas remettre Google Fonts, sinon CSP et vie
  privée se dégradent. Toute nouvelle API externe doit être ajoutée à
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
- Relevé du 11/12/2026 : la production sert toujours l'ancien `vercel.json`
  (commit `94b4529`, catch-all `/(.*)`, aucun en-tête). `/.env`, `/.env.local`
  et `/.git/HEAD` répondent **200** avec le contenu de `index.html`, et seul
  `Strict-Transport-Security` est présent. Le `vercel.json` corrigé est dans le
  dépôt de travail mais **non commité** : il doit être commité puis déployé
  pour que le ticket 67 prenne effet. Le rewrite retenu est `/((?!\.).*)` :
  tout chemin commençant par un point (fichiers `.env*`, `.git`) échappe au
  repli SPA et retourne 404, les fichiers du build étant servis avant les
  rewrites.

### Signature et cachet (tickets 73 et 81)

- Bucket Supabase **privé** `company-assets` (créé par `supabase-schema.sql`,
  section finale) : `signature.png` et `cachet.png`, PNG de 1 Mo maximum,
  aucune URL publique.
- **Ticket 81 — verrouillage total :** `supabase-schema.sql` supprime (et ne
  recrée pas) toutes les policies `company_assets_*` sur `storage.objects`.
  Les fichiers `signature.png` et `cachet.png` ne sont accessibles que par
  l'Edge Function `generate-signed-pdf` via `service_role`. Aucun utilisateur,
  y compris superadmin, ne peut les télécharger directement. Le module
  `readCompanyImages(admin)` est réutilisé par `send-invoice-email` : les deux
  fonctions lisent avec le client `service_role`, jamais avec le JWT de
  l'appelant ; un secrétaire qui appelle l'une ou l'autre reçoit `403` avant
  toute lecture du bucket.
- Aucun téléchargement côté client : `src/lib/assets.ts` et
  `canReadCompanyAssets()` ont été supprimés. Un
  `supabase.storage.from('company-assets').download('signature.png')` répond
  `403` (RLS : aucune ligne visible) pour tous les rôles, admins et
  superadmins compris. Pour contrôler dans la console navigateur :
  `const { data, error } = await supabase.storage.from('company-assets').download('signature.png')`
  puis vérifier `error.status === 403` dans les deux cas.
- Le PDF signé place la signature au-dessus de la ligne « LE DIRECTEUR » et
  superpose le cachet avec une rotation de 5° (SVG dans
  `generate-signed-pdf/render.ts` : pdfmake ignore `rotation` sur une image).
- Seule la fonction serveur signe une facture approuvée, envoyée ou payée ;
  les brouillons restent sans signature.
- Après application de `supabase-schema.sql`, déployer avec
  `supabase functions deploy generate-signed-pdf`. Un appel authentifié
  transmet `{ invoiceId }` et reçoit `{ pdfBase64 }`. Le téléchargement est réservé aux administrateurs actifs.
- Envoi des images : `npm run assets:upload` (dry-run) puis
  `npm run assets:upload -- --apply`, avec `SUPABASE_URL` et
  `SUPABASE_SERVICE_ROLE_KEY` (aucun rôle authentifié n'a accès au bucket
  depuis le ticket 81 ; la clé reste locale, jamais dans le bundle). Les
  fichiers se placent dans `supabase/company-assets/` (non versionné : le
  bucket est la source de vérité).

### Vérification du verrouillage (ticket 81)

1. Rejouer `supabase-schema.sql` sur le projet (ou uniquement
   `supabase/migrations/20261212008100_lock_company_assets.sql`), puis dans le
   SQL Editor :

   ```sql
   select * from pg_policies
   where schemaname = 'storage' and tablename = 'objects';
   ```

   Aucune ligne `company_assets_*` ne doit subsister. Le seul accès au bucket
   est celui de `service_role`, qui contourne la RLS.
2. Connecté en admin **et** en superadmin, dans la console navigateur, exécuter
   `const { data, error } = await supabase.storage.from('company-assets').download('signature.png')` :
   `data` doit être `null` et `error.status` valoir `403` dans les deux cas.
3. Générer un PDF signé via l'Edge Function `generate-signed-pdf` (facture
   `approved`, `sent` ou `paid`) : `200` avec `{ pdfBase64 }`.
4. Appeler la même fonction avec une session secrétaire : `403`
   (`requireAdmin`), sans aucune requête vers `/storage/`.

### Notifications d'approbation (tickets 73.E)

- Cloche et page réservées aux admins/superadmins
  (`canViewApprovals`) : la cloche du menu latéral compte les factures
  `pending_approval` **locales** (`useLiveQuery` sur `db.invoices`), donc elle
  fonctionne hors ligne et se met à jour dès une soumission ou une décision.
  `/approvals` est derrière `AdminOnly check={canViewApprovals}`.
- La page liste les demandes avec numéro, client, montant, date de demande et
  auteur. Ce dernier est lu dans le journal local (`requesterEmail`,
  `src/lib/approvals.ts`) : `approvalRequestedBy` est un uuid de profil et le
  nom n'est pas accessible hors ligne autrement.
- Approuver/rejeter depuis la page ou la fiche passe par
  `src/lib/invoiceWorkflow.ts` (mêmes droits, mêmes champs). La modale de motif
  est partagée (`RejectInvoiceModal`).
- Edge Function `notify-approval` (`supabase/functions/notify-approval/`) :
  `POST { invoiceId, event: 'submitted' | 'approved' | 'rejected' }`.
  `submitted` accepte tout compte actif ; `approved`/`rejected` exigent un
  admin. La ligne est relue avec la clé `service_role` : le contenu de l'email
  ne vient jamais du client. Les statuts acceptés tolèrent l'avance locale
  (par ex. `draft` pour `submitted`) car le push peut suivre l'appel ; les
  événements incohérents reçoivent 409.
- Destinataires : tous les profils actifs admin/superadmin pour une
  soumission ; le profil de `approval_requested_by` pour une décision (aucun
  email s'il est désactivé ou absent).
- Envoi via **Resend** (HTTP `POST https://api.resend.com/emails`, déjà le
  prestataire SMTP d'auth du projet). Sans `RESEND_API_KEY` ni
  `NOTIFY_FROM_EMAIL`, la fonction répond `200 { sent: false, reason:
  'email_not_configured' }` : rien ne casse. L'appel client
  (`src/lib/approvalNotify.ts`) est silencieux et n'attend pas la réponse : la
  décision est déjà enregistrée en local.
- Déploiement et secrets :

  ```bash
  supabase functions deploy notify-approval
  supabase secrets set \
    RESEND_API_KEY=re_... \
    NOTIFY_FROM_EMAIL="Factura GCFI-Telecom <no-reply@votre-domaine.tld>" \
    APP_URL=https://votre-domaine.tld
  # NOTIFY_REPLY_TO est facultatif.
  ```

  L'expéditeur doit être un domaine vérifié dans Resend. `APP_URL` sert aux
  liens des emails (`/approvals`, `/invoices/:id`).
- Limite connue : les emails partent seulement si l'appareil est en ligne au
  moment de l'action et si la facture existe déjà côté Supabase pour les
  décisions (`approval_requested_by` renseigné). Une soumission faite hors
  ligne n'envoie pas d'email au retour du réseau ; seule la cloche est fiable.
- Recette : secrétaire ⇒ soumettre une facture ⇒ la cloche de l'admin
  s'incrémente et un email part vers les admins ; PDG ⇒ `/approvals` ⇒
  Approuver ⇒ toast « Facture approuvée et signée » et email à la secrétaire
  (si Resend configuré).

### Rappels d'échéance et Web Push (tickets 79, 80 et 83)

- Planification : le job pg_cron `send-push-reminders-daily` appelle l'Edge
  Function `send-push-reminders` à **9h00 et 18h00** (Africa/Bangui, UTC+1),
  soit `0 8,17 * * *` en UTC. `supabase/push-cron.sql` contient la définition
  complète ; la migration `20261212008200_push_reminders_hours.sql` replanifie
  une base existante (suppression du job puis `cron.schedule`). Application :
  `npx supabase db push` ou coller la migration dans le SQL Editor.
- Idempotence : `push_deliveries` a une clé primaire
  `(invoice_id, due_date, offset_days, subscription_id)` ; un second passage le
  même jour ne réclame plus rien (`claim_push_reminders`) et
  `reminders_sent` n'accepte qu'une entrée par canal/offset/échéance. Un rappel
  déjà envoyé ne repart donc jamais, même si le cron tourne deux fois.
- Abonnement : `push_subscriptions` est personnel (policy `push_personnel`,
  `user_id = auth.uid()`). « Désactiver les notifications » supprime la ligne
  de l'utilisateur ; le prochain passage ne trouve plus d'abonnement.
- VAPID : clé publique côté client (`VITE_VAPID_PUBLIC_KEY`, Vercel
  **Production et Preview**) et paire `VAPID_PUBLIC_KEY` /
  `VAPID_PRIVATE_KEY` dans les secrets Supabase des Edge Functions. Toute
  modification impose un redéploiement (`vercel --prod`, `npx supabase
  functions deploy send-push-reminders`).

#### Rapport de recette (ticket 83, 12 décembre 2026, v0.2.0)

Vérifications automatisées ou en ligne de commande :

- `VITE_VAPID_PUBLIC_KEY` : présente dans Vercel **Production** et
  **Preview** (`vercel env ls --environment production|preview`). La valeur
  Preview a été ajoutée le 12 décembre 2026 pour toutes les branches, à partir
  de la clé publique de Production.
- Secrets Supabase (`npx supabase secrets list`) : `VAPID_PUBLIC_KEY` et
  `VAPID_PRIVATE_KEY` présents.
- `npm test` (166 tests) : schéma PGlite (RLS, `push_subscriptions`,
  `push_deliveries`, workflow) et planification `0 8,17 * * *` verrouillée par
  `src/lib/reminders.test.ts`.

Recette navigateur exécutée le 12 décembre 2026 (Chrome piloté, production,
compte admin `jehubing@gmail.com`, facture `N°10/1212/26-GCFI` « Recette
rappel Web Push 83 », échéance 13/12/2026, rappels `[-1]` seuls, référence
`N°0001/D-GCFI/26`) :

- [x] Facture à échéance demain, rappels activés avec l'offset `[-1]` seul.
- [x] « Activer les notifications » ⇒ une ligne dans `push_subscriptions`
  (endpoint `fcm.googleapis.com`) et message « 9h00 et 18h00 ».
- [x] Notification affichée par le service worker avec le titre, le corps
  (`85 000 FCFA, échéance dans 1 jour`) et l'URL `/invoices/{id}` attendus.
  Livraison simulée par CDP (`ServiceWorker.deliverPushMessage`) : la
  livraison FCM réelle reste à confirmer au prochain passage planifié.
- [x] Idempotence des rappels : `prepare_push_reminders` puis
  `claim_push_reminders` ⇒ un job par abonnement ; second `claim` immédiat
  ⇒ 0 ; `finish_push_reminder` ⇒ un seul offset `-1` dans `reminders_sent` ;
  nouvelle préparation ⇒ 0. La fonction Edge n'a pas été appelée
  manuellement (`PUSH_CRON_TOKEN` lisible seulement dans Vault).
- [x] Désactivation ⇒ ligne supprimée ; les abonnements de recette ont été
  purgés et `prepare`/`claim` ne renvoient plus rien.
- [x] Approbation : `draft` → `pending_approval` → `approved` par l'admin.
- [x] `invoice_history` contient `created` et deux `status_changed` avec
  `user_id`, `user_email` et horodatage.
- [ ] Secrétaire : bouton « Approuver » absent, `update({status:'approved'})`
  refusé par la RLS, PDF signé refusé (403) — **non exécuté** : le compte
  `jehushogun@gmail.com` est refusé par l'API Auth
  (`invalid_credentials`, testé en production et en développement).
- [x] Admin : PDF signé téléchargeable — **corrigé le 12 décembre 2026**.
  `generate-signed-pdf` répondait 500 « Lecture de la facture impossible » :
  `service_role` n'avait pas `SELECT` sur `public.invoices` (erreur 42501).
  Le GRANT `select, update` est ajouté au schéma et appliqué par la migration
  `20261212008300_service_role_invoices.sql`. Après application, le PDF
  signé revient en 200 (256 ko) : DESIGNATION, référence et numéro présents,
  aucun filigrane BROUILLON. `notify-approval`, qui échouait au moment de
  l'approbation, n'a pas été retestée après le correctif.
- [x] Migration `20261212008200_push_reminders_hours.sql` appliquée en
  production le 12 décembre 2026 (`npx supabase db push --remote <ref>`),
  historique distant aligné sur les trois migrations.
- [x] Migration `20261212008300_service_role_invoices.sql` appliquée en
  production le 12 décembre 2026 (droits `select, update` de `service_role`
  sur `public.invoices`, testés dans `workflowDatabase.test.ts`).
- [ ] Après le premier passage planifié : `cron.job` affiche `0 8,17 * * *`
  et `cron.job_run_details` ne remonte aucune erreur — non consultables
  sans accès SQL direct.

La facture de recette reste en base (statut `approved`) pour inspection ;
les abonnements push créés pendant la recette ont été supprimés.

### Envoi de la facture au client (ticket 73.F)

- Sur la fiche, une facture `approved` (ou `sent` pour un renvoi) affiche
  « Envoyer au client » / « Renvoyer » et un menu : télécharger le PDF, envoyer
  par email, envoyer par WhatsApp. Les administrateurs actifs peuvent envoyer la facture. La transition utilise leur JWT.
- Chaque canal enregistre `sentAt`, `sentBy` et `sentChannel` (`download`,
  `email`, `whatsapp`) côté serveur, puis l'interface recopie la ligne en local
  (`applyInvoiceSentLocally`, `src/lib/invoiceSending.ts`) avec
  `syncStatus: 'synced'`. PostgreSQL journalise le premier envoi. Le renvoi
  produit une entrée locale `updated` avec `resent: true`. La fiche affiche « Envoyée le … via
  … ».
- **Email** : Edge Function `send-invoice-email`, appelée par
  `src/lib/invoiceEmail.ts` avec `{ invoiceId, to }`. Un administrateur actif peut
  l’appeler ; la facture doit être `approved` ou `sent`. Le PDF signé est
  fabriqué côté serveur (`renderSignedPdf` + `readCompanyImages`, réutilisés de
  `generate-signed-pdf`) et joint à l'email. Sans `RESEND_API_KEY` ou
  `NOTIFY_FROM_EMAIL`, la fonction répond `sent: false` et l'interface affiche
  que l'email n'est pas configuré — la facture ne passe pas en `sent`.
- **WhatsApp** : `https://wa.me/<numéro>?text=…` (`src/lib/whatsapp.ts`). Les
  numéros locaux de 9 chiffres ou moins reçoivent l'indicatif RCA `236` ; `+`
  et `00` sont normalisés. Aucun PDF n'est stocké dans un bucket : le message
  d'accompagnement (client, numéro, montant) remplace le lien, comme autorisé
  par le ticket. Un renvoi WhatsApp exige que la facture soit déjà en `sent`.
- Déploiement des deux fonctions d'email :

  ```bash
  supabase functions deploy notify-approval
  supabase functions deploy send-invoice-email
  supabase functions deploy generate-signed-pdf
  ```

  Le mailer Resend est partagé (`supabase/functions/_shared/email.ts`) et
  supporte les pièces jointes base64. `send-invoice-email` importe le rendu PDF
  de `generate-signed-pdf/` : vérifier après déploiement que le bundle inclut
  bien ces modules (un appel de recette suffit).
- Limites : l'email exige que la facture soit déjà synchronisée (sinon 404
  explicite) ; le PDF n'est pas stocké, donc pas de lien WhatsApp vers le
  document ; « Télécharger le PDF » depuis le menu marque aussi la facture
  comme envoyée.
- Recette : approuver une facture, ouvrir la fiche ⇒ menu « Envoyer au client »
  ⇒ téléchargement (statut `sent`, canal `download`) ; email vers l'adresse du
  client (PDF signé joint) ; WhatsApp avec le message prérempli. Vérifier
  « Envoyée le … via … » puis « Renvoyer ».

### Sécurité du workflow (ticket 73.G)

- RLS `invoices_update_by_role` : un non-admin ne peut modifier qu'une ligne
  `status = 'draft'` et le `WITH CHECK` n'accepte que `draft` ou
  `pending_approval`. Écrire `approved`, `rejected`, `sent` ou `paid` par
  PostgREST est donc refusé (« new row violates row-level security policy »).
- `invoices_insert_active` est également limitée : hors admin, un insert ne
  peut créer qu'un `draft` ou une soumission, sinon une secrétaire
  contournerait tout le circuit en créant une facture déjà approuvée.
- La policy `invoices_send_approved` du ticket 73.A est supprimée par le
  `drop policy if exists` du schéma : aucune policy d'update ne laisse un
  non-admin écrire `sent`.
- Les deux fonctions d’envoi exigent un administrateur actif. Elles mettent à jour
  une facture approuvée ou déjà envoyée avec le JWT de cet administrateur.
- La fonction PDF renvoie 403 aux secrétaires avant toute lecture de la facture
  et du bucket.
- Menu de statut : `src/lib/invoiceTransitions.ts` (`canTransitionStatus`,
  testé) interdit toute transition vers `sent`. Une secrétaire ne peut que
  `draft → pending_approval` ; un brouillon ne peut donc jamais devenir
  « Envoyée » sans passer par l'approbation puis l'envoi serveur.
- Le trigger PostgreSQL compare les statuts et écrit la transition dans
  `invoice_history` avec l’identité Auth et l’email de l’auteur dans la même
  transaction. Les clients ne peuvent pas écrire ou modifier ces entrées.
- Les étapes locales en attente sont synchronisées dans l’ordre. Les tests
  PostgreSQL en mémoire s’exécutent avec `npm test`.
- Application : le schéma doit être rejoué sur le projet Supabase (le
  `drop policy` de `invoices_send_approved` est indispensable), puis :

  ```bash
  supabase functions deploy send-invoice-email
  supabase functions deploy mark-invoice-sent
  supabase functions deploy generate-signed-pdf
  ```

- Recette de contournement (console, compte secrétaire) :

  ```js
  // 1. Décision interdite
  await supabase.from('invoices').update({ status: 'approved' }).eq('id', ID)
  // 2. Envoi forgé
  await supabase.from('invoices').update({ status: 'sent' }).eq('id', ID)
  // 3. Insert déjà approuvé
  await supabase.from('invoices').insert({ ...facture, status: 'approved' })
  // Attendu : les trois échouent (RLS), aucune ligne modifiée.
  ```

  Puis `supabase.functions.invoke('generate-signed-pdf', { body: { invoiceId } })`
  sur une facture `draft` ⇒ 403.
- Recette automatisée : le client Supabase n'étant pas exposé sur `window`,
  `scripts/verify-workflow-security.mjs` rejoue les mêmes appels PostgREST et
  Edge Function avec un compte secrétaire réel, **sans** clé `service_role` :

  ```bash
  SUPABASE_URL=https://xxx.supabase.co \
  SUPABASE_ANON_KEY=... \
  SECRETARY_EMAIL=secretaire@example.com \
  SECRETARY_PASSWORD=... \
  node scripts/verify-workflow-security.mjs
  ```

  `TEST_INVOICE_ID` est facultatif : sans lui, le script crée un brouillon
  `TEST-RLS-…` (autorisé par la RLS) et affiche à la fin son identifiant à
  supprimer par un administrateur. S'il est fourni, ce doit être un brouillon
  jetable, jamais une vraie facture. Le script attend 42501 sur les deux
  updates et l'insert, 403 sur le PDF, et vérifie que le brouillon n'a pas
  changé. Si une protection manque, il remet le statut à `draft` et signale la
  facture insérée.

## Audit d'exposition des données (ticket 64)

Audit statique de `supabase-schema.sql` et sondes PostgREST avec la clé anon.
Les deux requêtes SQL de contrôle restent à rejouer dans le SQL Editor : elles
demandent un accès direct à la base, absent de l'environnement du dépôt.

### RLS et policies (schéma)

| Table | RLS | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- | --- |
| `clients` | oui | compte actif | compte actif | compte actif | admin |
| `products` | oui | compte actif | compte actif | compte actif | admin |
| `invoices` | oui | compte actif | compte actif ; `draft` ou `pending_approval` seulement si non admin | admin, ou compte actif sur un brouillon non supprimé (écriture limitée à `draft`/`pending_approval`) | admin |
| `invoice_history` | oui | admin | compte actif (jamais `status_changed`) | compte actif (jamais `status_changed`) | admin |
| `profiles` | oui | soi-même + superadmin | aucun (service_role) | aucun (service_role) | aucun (service_role) |

- Aucune policy `using (true)` ni `with check (true)` sur les tables sensibles.
- `anon` n'a aucun privilège : `revoke all ... from anon` sur les cinq tables et
  sur les fonctions `is_admin()` / `is_active_staff()`.
- Helpers `is_admin()`, `is_active_staff()`, `is_superadmin()` : `security
definer` + `set search_path = ''` (ni récursion RLS, ni détournement de
  `search_path`).
- La RLS est doublée par les triggers `check_secretary_invoice` (transitions de
  statut) et `audit_invoice_transition`.
- Bucket `company-assets` privé : **aucune policy** sur `storage.objects`
  (ticket 81) ; seuls `service_role` et les Edge Functions y accèdent depuis
  le serveur. L'URL publique répond `404 Bucket not found`.
- Edge Functions : `create-user` / `manage-user` (superadmin),
  `generate-signed-pdf` / `mark-invoice-sent` / `send-invoice-email` (admin),
  `notify-approval` (compte actif pour une soumission, admin pour une décision).

### Sondes runtime (clé anon, sans session)

| Appel | Résultat |
| --- | --- |
| `GET /rest/v1/clients?select=*` | 401 `42501 permission denied` |
| `GET /rest/v1/invoices?select=*` | 401 |
| `GET /rest/v1/invoice_history?select=*` | 401 |
| `GET /rest/v1/profiles?select=*` | 401 |
| `POST /rest/v1/clients` | 401 |
| `POST /rest/v1/rpc/is_active_staff` | 401 |
| `POST /storage/v1/object/list/company-assets` | 401/403 (aucune policy, aucun objet visible) |

### Bundle

`grep -rl "service_role" dist/` et `grep -rl "SUPABASE_SERVICE_ROLE_KEY" dist/`
ne renvoient rien ; un balayage des JWT du bundle (décodage du `role` de
chaque payload) n'en trouve aucun. La clé `service_role` n'existe que dans les
Edge Functions (`Deno.env`) et les scripts locaux (`scripts/`, `.verify/`).
Le bundle ne contient que l'URL du projet et la clé publishable
(`sb_publishable_…`, soumise à la RLS), ce qui est attendu.

### Test IDOR (console navigateur, connecté en secrétaire)

```js
const { data, error } = await supabase.from('invoices').select('*')
// attendu : toutes les factures (modèle entreprise), error = null

await supabase.from('invoices').update({ total: 1 }).eq('id', ID_APPROUVEE)
// attendu : 0 ligne modifiée (RLS : un non-admin n'écrit que draft/pending_approval)

await supabase.from('invoice_history').select('*')
// attendu : [] (lecture réservée aux admins)

await supabase.from('profiles').update({ role: 'superadmin' }).eq('id', MON_ID)
// attendu : refus (aucun privilège update sur profiles)
```

`scripts/verify-workflow-security.mjs` rejoue ces contournements avec un vrai
compte secrétaire (`SECRETARY_EMAIL` / `SECRETARY_PASSWORD`).

### Requêtes de contrôle (SQL Editor)

```sql
select schemaname, tablename, policyname, permissive, roles, cmd, qual
from pg_policies
where schemaname = 'public'
order by tablename, cmd;

select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

### Ticket 65 — policies conservées (décision)

Le SQL proposé par le ticket 65 (`invoices_select_all_authenticated`,
réécriture de `invoices_update_by_role` et de la policy DELETE) n'a **pas** été
appliqué : il remplaçait des protections plus strictes déjà en place.

| Point | En place | SQL du ticket 65 |
| --- | --- | --- |
| SELECT `invoices` | `is_active_staff()` : tout compte **actif** voit tout | `auth.role() = 'authenticated'` : compte désactivé et utilisateur sans profil compris |
| UPDATE secrétaire | `status = 'draft' and deleted_at is null`, `with check (status in ('draft','pending_approval'))` | `status = 'draft'` seul |
| UPDATE / DELETE admin | `is_admin()` : rôle **et** `disabled = false` | `exists (… role in (…))` sans `disabled` |
| Traçabilité | triggers `check_secretary_invoice` (42501 avant la RLS) et `audit_invoice_transition` (`status_changed` journalisé) | aucun |

Les critères du ticket sont remplis par le schéma actuel : `invoices_select_active`
(toutes les factures pour un compte actif), `invoices_update_by_role` (admin
libre, non-admin limité à un brouillon et à `draft`/`pending_approval`),
`invoices_delete_admin` (admin seulement), doublés par les deux triggers. Côté
serveur, toutes les Edge Functions exigent un JWT valide et un rôle
(`requireAdmin`, `requireActiveStaff`, `requireSuperadmin`).

Pour le prouver à l'exécution :

```bash
node --env-file-if-exists=.env.local scripts/verify-workflow-security.mjs
# SECRETARY_EMAIL=… SECRETARY_PASSWORD=… (ou dans .env.local)
# TEST_INVOICE_ID facultatif : sans lui, un brouillon TEST-RLS-… est créé
# puis signalé pour suppression par un administrateur.
```

Le script rejoue l'update vers `approved`, vers `sent`, l'insert d'une facture
déjà approuvée et l'accès au PDF signé d'un brouillon (403 attendu). Sans
identifiants, il s'arrête sur `✗ variables manquantes`. L'inscription libre ne
permet pas de fabriquer un compte de recette : `mailer_autoconfirm = false`,
la session reste indisponible tant que l'email n'est pas confirmé — le compte
doit être créé par un superadmin dans `/users`, puis supprimé après la recette.

## Authentification et SMTP (ticket 66)

### État vérifié du projet (`GET /auth/v1/settings`)

- Provider email actif, `mailer_autoconfirm: false` : la **confirmation
d'email est déjà obligatoire** (aucune session sans lien cliqué).
- `disable_signup: false` : l'inscription libre reste ouverte. Depuis le ticket
  66, `handle_new_user` crée le profil avec `disabled = true` ; seule l'Edge
  Function `create-user` (superadmin) le réactive. Sans cela, une
auto-inscription confirmée devenait une secrétaire active avec accès à toutes
  les factures.

### Dans le code

- `signInErrorMessage` (`src/lib/authSecurity.ts`) : email non confirmé,
  limite de débit, sinon message neutre (« Vérifiez vos identifiants »).
- Connexion (`src/pages/Login.tsx`) : message explicite pour un email non
  confirmé et bouton **« Renvoyer l'email de confirmation »**
  (`supabase.auth.resend`, redirection vers `/login`).
- Mot de passe oublié : `resetPasswordForEmail` avec `redirectTo` sur
  `/reset-password`, réponse neutre (ne révèle pas si le compte existe).
- MFA : `MfaGate` redirige vers `/mfa` dès qu'un facteur TOTP vérifié élève
  l'AAL à 2 ; l'enrôlement se fait dans `/security`.

### À régler dans le tableau de bord (rien à versionner)

| Réglage | Où | Valeur |
| --- | --- | --- |
| Confirm email | Authentication → Providers → Email | activé (déjà le cas) |
| Expiration OTP / lien | Authentication → Sessions | 3600 s maximum |
| SMTP personnalisé | Authentication → Emails → SMTP Settings | hôte `smtp.resend.com`, port `465` (SSL) ou `587` (STARTTLS), utilisateur `resend`, mot de passe = clé API `re_…` |
| Expéditeur | idem | adresse sur un **domaine vérifié** dans Resend (pas `gcfitelecom@gmail.com`) |
| Limites de débit | Authentication → Rate Limits | valeurs par défaut de Supabase Auth (≈ 30 envois/h et 30 connexions/h par IP) ; les augmenter seulement après recette |
| MFA TOTP | Authentication → Multi-Factor Authentication | TOTP activé |

Resend exige un domaine vérifié (DNS DKIM/SPF) : l'expéditeur doit être sur ce
domaine. `onboarding@resend.dev` ne livre qu'à l'adresse du titulaire du compte
Resend. Le schéma doit être rejoué pour que le profil créé par le trigger soit
désactivé.

## Dépendances et CI (ticket 68)

- CI : `npm ci` puis `npm audit --audit-level=high` avant `tsc -b`, `npm test`,
  `verify:pdf` et `build` (`.github/workflows/ci.yml`). Le lockfile
  `package-lock.json` est versionné et doit rester synchronisé avec
  `package.json` (`npm ci` échoue sinon, vérifiable avec `npm ci --dry-run`).
- État de l'audit : aucune vulnérabilité **haute** ou **critique**. Quatre
  alertes **modérées** subsistent dans la chaîne de build PWA
  `vite-plugin-pwa@2.0.0 → workbox-build@7.4.1 → glob@11 → minimatch@10`
  (DoS et contournement de motifs `ignore`). `npm audit fix --force` ne les
  corrige qu'en rétrogradant `vite-plugin-pwa` vers 1.1.0 (changement cassant) :
  ne pas l'appliquer, attendre une version corrigée de workbox/vite-plugin-pwa.
- `recharts` (3.11.3) et `lucide-react` (1.89.0) sont à jour, maintenus et
  sans avis de sécurité dans `npm audit`.
- Dependabot : `.github/dependabot.yml` regroupe les mises à jour npm
  mineures/correctives le lundi, plus les GitHub Actions. Les alertes de
  vulnérabilités et les mises à jour de sécurité automatiques s'activent dans
  Settings → Code security du dépôt GitHub (réglage hors fichiers versionnés).

## Environnements dev/prod (ticket 69)

- Production : projet `factura-rca` (ref `xrapbhqfnmssnjxlntbw`,
  `https://xrapbhqfnmssnjxlntbw.supabase.co`). Développement : projet
  `factura-rca-dev` dans la même organisation Supabase, utilisé par le poste
  local et par les déploiements Vercel **Preview**.
- Fichiers locaux, jamais versionnés (`*.local`) :
  - `.env.development.local` : URL + clé publishable du projet **dev** ;
  - `.env.production.local` : clés **prod**, pour un build local uniquement.
  Vercel ne lit aucun des deux : il injecte ses variables par environnement.
  Vite charge `.env`, `.env.local`, `.env.[mode]` puis `.env.[mode].local` :
  le fichier du mode courant a la priorité, y compris avec une valeur vide.
- Tant que le projet dev n’est pas créé, `.env.development.local` garde les deux
  variables vides : `npm run dev` utilise la session de test locale et n’envoie
  aucune requête vers Supabase.
- Garde-fou code : `src/lib/supabase.ts` refuse de démarrer en développement si
  `VITE_SUPABASE_URL` pointe vers le ref de production
  (`src/lib/supabaseEnvironment.ts`, testé), sauf override explicite
  `VITE_ALLOW_PRODUCTION_DB_IN_DEV=true` réservé au diagnostic.
- Création du projet dev :
  1. Dashboard Supabase → New project `factura-rca-dev` (même organisation,
     région proche), puis récupérer l’URL et la clé publishable dans
     Settings → API keys.
  2. Exécuter **tout** `supabase-schema.sql` sur le projet dev (SQL Editor, ou
     `psql "$DATABASE_URL" -f supabase-schema.sql`). Le script est idempotent :
     `npm test` l’applique deux fois via PGlite.
  3. Auth : confirmation email, TOTP et Redirect URLs
     (`http://localhost:5173/**` + URLs de Preview), puis
     `SUPABASE_ACCESS_TOKEN=… SUPABASE_PROJECT_REF=<ref-dev> npm run
     auth:configure -- --apply`.
  4. Créer le premier superadmin dans Auth puis
     `update public.profiles set role = 'superadmin' where email = '...';`.
  5. Signature/cachet : `npm run assets:upload -- --apply` avec
     `SUPABASE_SERVICE_ROLE_KEY` du projet dev (aucun rôle utilisateur n'a
     accès au bucket).
  6. Edge Functions (email/PDF) : `npx supabase functions deploy <nom>
     --project-ref <ref-dev>` et secrets dev.
- Vercel : Settings → Environment Variables, deux valeurs pour
  `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` — **Production** = projet
  prod, **Preview** (et Development) = projet dev. Vérifier avec
  `vercel env pull .env.vercel.preview.local --environment preview` (et
  `--environment production`), ou le dashboard, puis contrôler l’onglet Network
  d’un déploiement Preview : les appels doivent viser le ref dev. Les variables
  Vite sont figées au build : toute modification impose un redéploiement.
- Rotation des clés :
  1. Inventaire : clé publishable/anon (`VITE_SUPABASE_ANON_KEY`), secret
     `service_role` (`SUPABASE_SERVICE_ROLE_KEY`, jamais côté client), secret
     JWT Supabase, `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `SECURITY_ALERT_EMAIL`,
     `APP_URL`, variables Vercel et fichiers `.env.*.local`.
  2. Créer la nouvelle clé chez le fournisseur (Supabase → Settings → API keys ;
     Resend → API Keys). La rotation du secret JWT invalide toutes les
     sessions : prévoir une fenêtre.
  3. Mettre à jour `.env.production.local` et les variables Vercel
     **Production**, puis redéployer ; mettre à jour les secrets des Edge
     Functions (`npx supabase secrets set …`) et, séparément, le projet dev.
  4. Vérifier connexion, synchronisation (le compteur `pending` descend), PDF
     signé, envoi d’email et notifications d’approbation.
  5. Révoquer/supprimer l’ancienne clé une fois la vérification passée.
  - Fuite avérée : révoquer d’abord, puis tourner le secret JWT (déconnecte
    tout le monde), `service_role` et Resend ; consulter les logs Supabase/Auth
    et mettre à jour tous les consommateurs (Vercel, scripts, Edge Functions).
  - La clé publishable est publique : sa rotation ne protège pas les données,
    seules les policies RLS le font.

## Journalisation et alertes de sécurité (ticket 70)

- `invoice_history` est append-only : aucune policy `UPDATE`/`DELETE`, privilèges
  retirés et trigger `invoice_history_immutable` (`42501`). Le push du journal
  utilise `ignoreDuplicates`, donc un renvoi réseau ne modifie rien. La seule
  purge est `reset_demo_database` (superadmin), qui pose
  `factura.allow_history_reset=on` localement à sa transaction.
- `security_events` (`event_type`, `severity`, `actor_id`, `actor_email`,
  `subject`, `details`, `created_at`) centralise les événements sensibles :
  connexions échouées, accès refusé à une Edge Function admin, suppression de
  facture, génération de PDF signé, création/modification de compte. Lecture
  réservée à `is_admin()` ; aucune écriture client. Les Edge Functions écrivent
  avec `service_role` et un trigger rend la table immuable.
- Chaque événement produit une ligne JSON `scope: "security"` dans les logs de
  l'Edge Function. Dashboard Supabase → Edge Functions → `<nom>` → Logs ; ces
  logs sont aussi consultables via l'API Management si un jeton est disponible.
- Alertes email (Resend) :
  - plus de 10 connexions échouées pour le même email en 5 minutes : l'alerte
    part à la 11e tentative (événement `login_failed`, puis
    `login_alert_sent`) ;
  - accès refusé à une Edge Function admin (ex. secrétaire sur
    `generate-signed-pdf`) ;
  - suppression d'une facture ;
  - génération d'un PDF signé.
  Les destinataires sont `SECURITY_ALERT_EMAIL` (liste séparée par des
  virgules) s'il est défini, sinon les administrateurs/superadmins actifs de
  `profiles`. Sans `RESEND_API_KEY`/`NOTIFY_FROM_EMAIL`, l'événement reste
  journalisé et enregistré mais aucun email ne part.
- La fonction `security-alert` reçoit aussi les échecs de connexion non
  authentifiés : la déployer avec `--no-verify-jwt`. Elle vérifie elle-même le
  JWT et le rôle admin pour `invoice_deleted` ; un appel anonyme à cet événement
  est donc refusé.
- Le formulaire de connexion (`Login.tsx` → `src/lib/securityAlerts.ts`) est un
  signal best-effort : un attaquant peut appeler l'API Auth directement. La
  source de vérité reste **Supabase → Logs → Auth** (événements d'échec de
  login). La rétention dépend de l'offre : viser au moins 30 jours, relever la
  durée affichée dans le dashboard et, si elle est insuffisante, configurer un
  Log Drain/export ou un monitoring externe. Vérifier aussi les alertes de
  quota/erreurs du projet.
- Déploiement :
  ```bash
  npx supabase functions deploy security-alert --no-verify-jwt --project-ref <ref>
  for fn in create-user manage-user generate-signed-pdf send-invoice-email \
    mark-invoice-sent notify-approval; do
    npx supabase functions deploy "$fn" --project-ref <ref>
  done
  npx supabase secrets set SECURITY_ALERT_EMAIL=securite@example.com --project-ref <ref>
  ```
  Réexécuter `supabase-schema.sql` avant ces appels : sans la table
  `security_events`, ni les insertions ni les alertes ne fonctionnent.
- Recette : 11 mauvais mots de passe → un email et 11 lignes
  `login_failed` ; appel de `generate-signed-pdf` avec une secrétaire → 403 et
  alerte ; suppression d'une facture puis téléchargement du PDF signé par un
  admin → deux alertes ; `update`/`delete` directs sur `invoice_history` →
  `42501` ; reset superadmin → journal vidé.
- Déploiement : un ancien bundle PWA encore en cache peut tenter l'upsert du
  journal sans `ignoreDuplicates` et recevoir `42501` jusqu'au rechargement de
  l'application. Les entrées locales restent `pending` et repartent avec la
  nouvelle version ; ne pas rétablir les droits update/delete pour autant.

## Pièges

- **Versions Dexie** : le ticket 73 demande « la v5 » mais la v5 locale est
  déjà prise par `invoice_history.remoteId` (ticket 62) ; le circuit de
  validation est donc la **v6**. Toujours ajouter une version, jamais modifier
  une version publiée : Dexie ignore une définition changée et les appareils
  déjà à jour ne migrent plus.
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
  `brand.gray #F5F5F5`, police Montserrat (Inter pour l'en-tête de la sidebar),
  fond de page `#F5F5F5`.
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

## Aide Factura (assistant)

- Interface : `src/components/FacturaHelp.tsx` (bouton flottant + `dialog`,
  panneau mémorisé en `sessionStorage` avec les rappels). Guide commun :
  `supabase/functions/_shared/factura-help.ts` (`helpGuide`, `helpTopicIds`,
  `sanitizeHelpQuestion`, `HelpDataQuery`).
- Reconnaissance locale : `src/lib/facturaHelp.ts` (`recognizeHelpTopic`,
  `recognizeDataQuery`, `helpDestination`). Si un sujet est reconnu, le client
  envoie `{ topic, question nettoyée }` ; sinon il envoie `{ question
  nettoyée }` et le serveur laisse Gemini choisir la procédure dans le guide.
  Hors ligne ou en session de test, le guide local répond sans réseau.
- Questions sur les données : `recognizeDataQuery` envoie uniquement une
  requête structurée (`summary`, `unpaid`, `invoice`, `pending-approvals`).
  L'Edge Function `factura-help` (`handler.ts`, `data.ts`) lit Supabase avec le
  client de l'utilisateur (RLS), sans écriture et sans transmettre les
  résultats à Gemini. `pending-approvals` exige `requireAdmin` (rôle admin +
  AAL2).
- Confidentialité : `sanitizeHelpQuestion` retire emails, liens, numéros GCFI,
  téléphones, montants et noms après un déclencheur (`pour`, `client`…), et
  limite la question à 300 caractères. Gemini ne reçoit que la question
  nettoyée et le guide complet ; la mention sous le chat le précise.
- Journalisation : chaque appel réussi est enregistré dans `security_events`
  (`event_type: 'help_requested'`, `details.mode`, `provider`, sans texte de
  question) par `factura-help`.
- Sécurité : validation stricte du corps (`topic`, `question` ou `data`
  uniquement), test Deno `supabase/functions/factura-help/index_test.ts` et
  tests Node `src/lib/facturaHelp.test.ts` (questions réelles, données,
  nettoyage, rôles).
- Déploiement après modification : `npx supabase functions deploy
  factura-help` ; secret requis `GEMINI_API_KEY`. Aucune migration SQL ni
  nouvelle entrée CSP (le navigateur n'appelle que Supabase).
