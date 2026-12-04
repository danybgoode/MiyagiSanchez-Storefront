'use client'

/**
 * The US board's one rule, confirmed once by the maker (us-board S2.5): everything they sell was made, designed or
 * found by a person. Nobody checks by hand. Their items always show in their own booth; `offUsBoard` (lib/us-board.ts)
 * keeps them off the shared board until this is confirmed, whichever way they were published.
 *
 * Two shapes of one sentence: a checkbox beside a publish button, and a card on the dashboard for anyone whose items
 * arrived another way (an import, an agent). Authored in Spanish like the rest of the portal; the English portal reads
 * it from the dictionary, which collects `label`/`title`/`body` object properties.
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import { saveBoardRule } from '@/lib/board-rule-client'

export const BOARD_RULE_COPY = {
  label: 'Todo lo que vendo aquí lo hizo, lo diseñó o lo encontró una persona. Nada de arte hecho con IA ni dropshipping.',
  title: 'Falta un paso para salir en el tablero de Estados Unidos',
  body: 'Tus productos ya se ven en tu Booth. Para que también salgan en el tablero, junto a los de otros creadores, confirma esto:',
  message: 'No se pudo guardar. Inténtalo de nuevo.',
}

export function BoardRuleCheckbox({ checked, onChange, label = BOARD_RULE_COPY.label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="flex items-start gap-3 text-sm" style={{ cursor: 'pointer' }} data-testid="board-rule">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0, accentColor: 'var(--accent)' }} />
      <span>{label}</span>
    </label>
  )
}

export function BoardRuleCard() {
  const router = useRouter()
  const [checked, setChecked] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'failed' | 'done'>('idle')
  if (state === 'done') return null
  return (
    <section className="card-panel grid gap-3 mb-6" style={{ padding: 'var(--s-4)' }} data-testid="board-rule-card">
      <h2 className="t-h4" style={{ margin: 0 }}>{BOARD_RULE_COPY.title}</h2>
      <p className="text-sm" style={{ margin: 0, color: 'var(--fg-muted)' }}>{BOARD_RULE_COPY.body}</p>
      <BoardRuleCheckbox checked={checked} onChange={setChecked} />
      {state === 'failed' ? <Banner variant="warning">{BOARD_RULE_COPY.message}</Banner> : null}
      <div>
        <Button
          type="button"
          variant="primary"
          disabled={!checked}
          loading={state === 'busy'}
          onClick={async () => {
            setState('busy')
            if (!(await saveBoardRule())) { setState('failed'); return }
            setState('done')
            router.refresh()
          }}
        >
          Confirmar
        </Button>
      </div>
    </section>
  )
}
