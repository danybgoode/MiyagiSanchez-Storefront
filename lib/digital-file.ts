import 'server-only'
/** A time-limited link to the private file of a digital product. Null = no file, or the link could not be made. */
import { db } from '@/lib/supabase'
import { getR2DigitalSignedUrl, isR2DigitalConfigured } from '@/lib/r2'

export type StoredDigitalFile = { path: string; name?: string }

export function readDigitalFile(metadata: unknown): StoredDigitalFile | null {
  const file = (metadata as { digital_file?: { path?: unknown; name?: unknown } } | null)?.digital_file
  if (typeof file?.path !== 'string' || !file.path) return null
  return { path: file.path, ...(typeof file.name === 'string' ? { name: file.name } : {}) }
}

export async function signDigitalFile(file: StoredDigitalFile, seconds: number): Promise<string | null> {
  try {
    if (isR2DigitalConfigured()) return await getR2DigitalSignedUrl(file.path, seconds, file.name ?? 'download')
    const { data, error } = await db.storage.from('digital-files').createSignedUrl(file.path, seconds, { download: file.name ?? 'download' })
    if (error) throw error
    return data?.signedUrl ?? null
  } catch (e) {
    console.error('[digital-file] could not sign:', e)
    return null
  }
}
