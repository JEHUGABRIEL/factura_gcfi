import { dispatch } from './dispatch.ts'
Deno.serve(async req => {
  try { return await dispatch(req) }
  catch { return Response.json({error:'Traitement des rappels indisponible.'},{status:500}) }
})
