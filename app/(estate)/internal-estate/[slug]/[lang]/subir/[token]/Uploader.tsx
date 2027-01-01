'use client'
import { usePhotoUpload } from '@/app/components/estate/usePhotoUpload'
import { useState } from 'react'

export default function Uploader({ token, have, max }: { token: string; have: number; max: number }) {
  const [sent, setSent] = useState(0)
  const { state, upload } = usePhotoUpload(`/api/estate/upload/${token}`)
  return (
    <>
      <p>Elige las fotos en el orden en que quieres que se vean. Ya tiene {have + sent} de {max}.</p>
      <label className="es-btn" aria-disabled={state.busy}>{state.busy ? `Subiendo ${state.done + 1} de ${state.total}` : sent ? 'Subir más fotos' : 'Elegir fotos'}
        <input type="file" accept="image/*" multiple disabled={state.busy} onChange={async (e) => { const input = e.target, stored = await upload(input.files); setSent((n) => n + stored); input.value = '' }} />
      </label>
      <div role="status">
        {!state.busy && state.total > 0 && state.done > 0 && <p><strong>{state.done === 1 ? 'Se guardó 1 foto.' : `Se guardaron ${state.done} fotos.`}</strong> Ya puedes cerrar esta página.</p>}
        {state.problems.length > 0 && <ul>{state.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      </div>
    </>
  )
}
