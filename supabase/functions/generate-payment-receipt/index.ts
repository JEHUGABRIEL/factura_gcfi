import { json, preflight } from '../_shared/http.ts'

Deno.serve((req) => req.method === 'OPTIONS'
  ? preflight()
  : json({ error: 'La génération de reçus de paiement a été retirée.' }, 410))
