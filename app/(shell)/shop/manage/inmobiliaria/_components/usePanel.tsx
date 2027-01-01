'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Toast, useToast } from '@/components/feedback/Toast'

export interface PanelReply { ok: boolean; message?: string; warning?: string; error?: string; data?: unknown }

/** One button, one operation, one answer she can read. `busy` names the action in flight, so only its button waits. */
export function usePanel() {
  const router = useRouter()
  const { toast, showToast, dismissToast } = useToast(6000)
  const [busy, setBusy] = useState<string | null>(null)
  async function run(action: string, body: Record<string, unknown> = {}, opts: { quiet?: boolean } = {}): Promise<PanelReply> {
    setBusy(action)
    let reply: PanelReply
    try {
      const res = await fetch('/api/estate/panel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, action }) })
      reply = (await res.json()) as PanelReply
    } catch { reply = { ok: false, error: 'No hay conexión. Intenta de nuevo.' } }
    setBusy(null)
    if (!reply.ok) showToast(reply.error ?? 'No se pudo guardar. Intenta de nuevo.', 'error')
    else if (reply.warning) showToast(reply.warning, 'error')
    else if (!opts.quiet) showToast(reply.message ?? 'Guardado.', 'success')
    if (reply.ok) router.refresh()
    return reply
  }
  return { run, busy, showToast, toast: <Toast toast={toast} onDismiss={dismissToast} /> }
}
