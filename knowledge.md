# Factura RCA — notes projet

Application de facturation **hors ligne d'abord** (PWA) pour la République
centrafricaine : clients, produits, factures, PDF A4, synchronisation Supabase.
Interface et contenus en **français**, montants en **FCFA**, sans décimales en
pratique (`Math.round` pour les montants en lettres).

## Stack

React 19 + TypeScript + Vite 8, Tailwind 3, Dexie 4 (IndexedDB),
`dexie-react-hooks` (`useLiveQuery`), Zustand (auth), React Router 7,
`@react-pdf/renderer` 4 (PDF), Supabase (`@supabase/supabase-js`),
`vite-plugin-pwa` (manifest + service worker), `sharp` (génération d'icônes).

## Commandes

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # tsc -b && vite build  (échoue si le typage échoue)
npx tsc -b --pretty false   # vérification de types seule
npm run lint
npm test          # tests unitaires (node:test, TypeScript exécuté nativement)
npm run icons     # régénère public/pwa-192.png et pwa-512.png depuis logo.svg
npm run preview
```

Aucun framework de test n'est installé : `npm test` utilise le runner intégré
`node:test`, qui exécute directement les `.ts`. Les tests vivent à côté du code
(`src/config/company.test.ts`, `src/lib/totals.test.ts`, motif `src/**/*.test.ts`).
La vérification d'ensemble reste `npm run build` puis recette manuelle navigateur.

## Où est quoi

- `src/db/db.ts` — `FacturaDB` (Dexie, base `factura-rca`), types `Client`,
  `Product`, `Invoice`, `InvoiceLine`, helper `uuid()`.
- `src/pages/` — `Login`, `Dashboard`, `Clients`, `Products`, `Invoices`,
  `InvoiceDetail`, `InvoiceNew` / `InvoiceEdit` (tous deux via `InvoiceForm`).
- `src/components/` — `Layout` (nav + bouton « Synchroniser maintenant »),
  `InvoiceForm`, `ClientFormModal`, `Autocomplete`.
- `src/lib/sync.ts` — `syncPending()` (push des `pending` puis pull), mappers
  row ⇄ entité, colonnes `deleted_at`.
- `src/lib/backup.ts` — `createBackup` / `downloadBackup` / `restoreBackup`
  (JSON `{ app: 'factura-rca', version: 1, clients, products, invoices }`).
- `src/lib/totals.ts` — `computeTotals(lines, remise, tva)` (partagé avec les
  tests) : lignes, sous-total, remise bornée, TVA après remise, total.
- `src/lib/invoices.ts` — `nextInvoiceNumber()` → `FAC-AAAA-0001`.
- `src/lib/invoiceStatus.ts` — statuts et libellés/badges.
- `src/pdf/InvoicePDF.tsx` — document A4, logo, montant en toutes lettres.
- `src/config/company.ts` — infos entreprise + `numberToFrenchWords()`.
- `src/lib/testSession.ts` / `src/store/auth.ts` — session de test locale.
- `supabase-schema.sql` — tables, RLS `authenticated`, `deleted_at`.

## Modèle de données

Trois tables seulement : `clients`, `products`, `invoices`.

- Chaque enregistrement porte `syncStatus: 'pending' | 'synced'` ; toute
  écriture locale doit le remettre à `'pending'`.
- **Suppression douce** : `deletedAt?: string` (ISO). On ne `delete()` jamais :
  `update(id, { deletedAt, syncStatus: 'pending' })`. Toutes les `useLiveQuery`
  de listes/KPI filtrent `!deletedAt`.
- `invoices[].clientSnapshot` fige le client au moment de l'émission : supprimer
  un client ne modifie pas les factures déjà émises (exigence comptable).
  `InvoiceForm` retombe sur ce snapshot si le client n'est plus dans la liste et
  l'ajoute aux options d'autocomplétion pour que le champ reste renseigné.
- Le pull (`pullRemoteData`) ignore une ligne `deleted_at` non nul et conserve le
  `deletedAt` local s'il est plus récent : **la suppression ne se propage pas
  encore entre appareils** (limite connue).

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

TVA par défaut : 19 %. Statuts : `draft`, `sent`, `paid`, `partial`,
`cancelled` ; le CA du Dashboard ne compte que `paid` sur le mois courant, les
impayés que `sent` et `partial`.

## Supabase et mode test

- Clés attendues dans `.env.local` : `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`.
- `src/lib/supabase.ts` utilise des valeurs de repli (`https://placeholder...`)
  pour que l'app démarre sans clés ; un `console.warn` le signale.
- **Mode test** : `import.meta.env.DEV` + clés vides ⇒ connexion locale avec
  `test@factura-rca.local` / `test1234`, session en `sessionStorage`.
  Dès que les clés sont renseignées, l'auth Supabase reprend la main.
- Sans clés, `syncPending()` retourne `ok: false` avec
  « Supabase n’est pas configuré. » : le compteur de `pending` ne descend pas.
- Après toute modification du schéma, **réexécuter `supabase-schema.sql`** dans
  le SQL Editor, sinon le push échoue en `PGRST204` (colonne inconnue).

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
