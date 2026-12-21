import { Buffer } from 'node:buffer'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { HttpError } from '../_shared/http.ts'

export async function readCompanyImages(admin: SupabaseClient) {
  const bucket = admin.storage.from('company-assets')
  async function readPng(path: string) {
    const { data, error } = await bucket.download(path)
    if (error || !data) throw new HttpError(503, 'Signature ou cachet indisponible.')
    const bytes = Buffer.from(await data.arrayBuffer())
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
      throw new HttpError(503, 'Image de signature ou de cachet invalide.')
    }
    return bytes
  }
  const [signature, cachet] = await Promise.all([readPng('signature.png'), readPng('cachet(1).png')])
  return { signature, cachet }
}
