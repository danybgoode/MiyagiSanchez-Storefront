import type { CardPreset } from '@/lib/puesto'

/**
 * The ad's cartulina, on the landing, so the tap feels like walking up to the sign (epic puesto-tier, screen 2).
 * Pure CSS on purpose: no web font to load before the first paint of a page that is paid for per visit. The fixed
 * fluorescent colours are the sign's own, in both themes, like a real piece of card.
 */

const FILL: Record<CardPreset['color'], { bg: string; aside: string; outline: string }> = {
  amarillo: { bg: 'var(--sign-amarillo)', aside: 'var(--sign-red)', outline: 'var(--sign-outline-red)' },
  verde: { bg: 'var(--sign-verde)', aside: 'var(--sign-red-deep)', outline: 'var(--sign-outline-red)' },
  rosa: { bg: 'var(--sign-rosa)', aside: 'var(--sign-ink)', outline: 'var(--sign-outline-yellow)' },
  naranja: { bg: 'var(--sign-naranja)', aside: 'var(--sign-ink)', outline: 'var(--sign-outline-yellow)' },
  rojo: { bg: 'var(--sign-rojo)', aside: 'var(--sign-ink)', outline: 'var(--sign-ink)' },
  blanco: { bg: 'var(--sign-blanco)', aside: 'var(--sign-red)', outline: 'var(--sign-outline-red)' },
}

export default function Cartulina({ preset, compact = false }: { preset: CardPreset; compact?: boolean }) {
  const c = FILL[preset.color]
  return (
    <figure
      aria-label={[preset.t1, preset.t2, [preset.big, preset.unit].filter(Boolean).join(' ')].filter(Boolean).join(' — ')}
      style={{
        margin: '0 auto',
        width: compact ? 'min(100%, 240px)' : 'min(100%, 340px)',
        background: c.bg,
        color: 'var(--sign-ink)',
        padding: compact ? '16px 16px 12px' : '22px 22px 16px',
        transform: 'rotate(-1.6deg)',
        boxShadow: '0 10px 22px rgba(0,0,0,.28), 0 2px 4px rgba(0,0,0,.2)',
        borderRadius: 3,
        display: 'grid',
        gap: 6,
        fontFamily: '"Arial Black", "Helvetica Neue", Arial, sans-serif',
      }}
    >
      <div aria-hidden="true" style={{ fontSize: compact ? 22 : 30, lineHeight: 1.02, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '-.01em' }}>{preset.t1}</div>
      {preset.t2 ? <div aria-hidden="true" style={{ fontSize: compact ? 14 : 18, lineHeight: 1.1, color: c.aside, fontStyle: 'italic', fontWeight: 700 }}>{preset.t2}</div> : null}
      {preset.big ? (
        <div aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
          <span style={{ fontSize: compact ? 54 : 78, lineHeight: 0.9, fontWeight: 900, WebkitTextStroke: `3px ${c.outline}`, paintOrder: 'stroke fill' }}>{preset.big}</span>
          {preset.unit ? <span style={{ fontSize: compact ? 13 : 16, fontWeight: 900, textTransform: 'uppercase', paddingBottom: 8 }}>{preset.unit}</span> : null}
        </div>
      ) : null}
      <div aria-hidden="true" style={{ height: 4, width: '60%', background: c.aside, borderRadius: 4, transform: 'rotate(-1deg)' }} />
      <div aria-hidden="true" style={{ fontSize: compact ? 12 : 14, fontWeight: 900, textTransform: 'uppercase' }}>miyagisanchez.com</div>
    </figure>
  )
}
