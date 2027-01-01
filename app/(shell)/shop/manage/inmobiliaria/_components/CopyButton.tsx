'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'

export default function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  return <Button type="button" size="sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setState('done') } catch { setState('failed') } setTimeout(() => setState('idle'), 2500) }}>{state === 'done' ? 'Copiado' : state === 'failed' ? 'Selecciona el texto y cópialo' : label}</Button>
}
