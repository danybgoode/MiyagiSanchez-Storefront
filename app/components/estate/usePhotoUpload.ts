'use client'
import { useState } from 'react'

/** A phone photo weighs 4–12 MB; on hotel wifi thirty of them never finish. Made smaller here, and the server cleans them anyway. */
async function smaller(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86))) ?? file
  } catch { return file } // a format this browser cannot open: the server may
}

export interface UploadState { total: number; done: number; busy: boolean; problems: string[] }
/** One at a time, in the order she chose them: that is the order the site shows them in. */
export function usePhotoUpload(endpoint: string, onDone?: () => void) {
  const [state, setState] = useState<UploadState>({ total: 0, done: 0, busy: false, problems: [] })
  async function upload(files: FileList | null, kind: 'photo' | 'plan' = 'photo'): Promise<number> {
    if (!files?.length || state.busy) return 0
    const list = [...files], problems: string[] = []
    setState({ total: list.length, done: 0, busy: true, problems })
    let done = 0
    for (const file of list) {
      let problem: string | null = null
      try {
        const res = await fetch(`${endpoint}?kind=${kind}`, { method: 'POST', body: await smaller(file) })
        if (!res.ok) problem = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'No se pudo guardar la foto.'
      } catch { problem = 'Se perdió la conexión.' }
      if (problem) problems.push(`${file.name}: ${problem}`); else done++
      setState({ total: list.length, done, busy: true, problems: [...problems] })
    }
    setState({ total: list.length, done, busy: false, problems })
    onDone?.()
    return done
  }
  return { state, upload }
}
