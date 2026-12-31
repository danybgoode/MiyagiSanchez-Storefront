'use client'

import { useEffect, useMemo, useState } from 'react'
import { thumbSrc } from '@/lib/photo'
import { checkoutHopHref, currentCustomDomain } from '@/lib/checkout-hop'
import {
  fillPack, groupSizes, keepBuyable, linesTotal, nextStep, packCheckoutPath, packSteps, priceLines, readPicks, roomFor, sizeLabel, totalPieces, writePicks,
  type PackGroup, type Picks,
} from '@/lib/mixed-packs'
import styles from './packs.module.css'

/**
 * «Arma tu paquete»: every print and size with its own − and +, and one total that knows how many pieces are in it.
 * The choice lives in the address (#grupo=…&piezas=…), which never reaches the server, so the page stays one saved copy
 * and a pack can be shared or found again with the back button.
 */
export default function PackBuilder({ shopSlug, groups, currency, htmlLang, copy, drawings = {} }: {
  shopSlug: string
  groups: PackGroup[]
  currency: string
  htmlLang: string
  copy: Record<string, string>
  /** Product id → a ready drawing, for a shop that draws its own garments. */
  drawings?: Record<string, string>
}) {
  const [key, setKey] = useState(groups[0].key)
  const [picks, setPicks] = useState<Picks>({})
  const [size, setSize] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const group = groups.find((g) => g.key === key) ?? groups[0]
  const t = (name: string, ...values: Array<string | number>) => values.reduce<string>((s, v, i) => s.replaceAll(`{${i}}`, String(v)), copy[`packs.${name}`])
  const money = useMemo(() => {
    const format = new Intl.NumberFormat(htmlLang, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 })
    return (cents: number) => format.format(cents / 100)
  }, [htmlLang, currency])

  useEffect(() => {
    const saved = new URLSearchParams(window.location.hash.slice(1))
    const wanted = groups.find((g) => g.key === saved.get('grupo')) ?? groups[0]
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    setKey(wanted.key)
    setPicks(keepBuyable(wanted, readPicks(saved.get('piezas'))))
    // Coming back from checkout can restore this page as it was left, with the button still busy.
    const back = () => setLeaving(false)
    window.addEventListener('pageshow', back)
    return () => window.removeEventListener('pageshow', back)
  }, [groups])

  function choose(next: Picks, nextKey = key) {
    setPicks(next)
    history.replaceState(history.state, '', `#${new URLSearchParams({ grupo: nextKey, piezas: writePicks(next) })}`)
  }
  const set = (id: string, n: number) => choose(keepBuyable(group, { ...picks, [id]: Math.max(0, n) }))

  const lines = priceLines(group, picks)
  const pieces = totalPieces(picks)
  const next = nextStep(group, picks)
  const steps = packSteps(group.products)
  const sizes = groupSizes(group)
  const chosenSize = size !== null && sizes.includes(size) ? size : sizes[0] ?? null
  const targets = steps.filter((s) => s.from > 1 && s.from > pieces).slice(0, 3)

  function buy() {
    setLeaving(true)
    window.location.href = checkoutHopHref(packCheckoutPath(shopSlug, picks), currentCustomDomain(window.location.hostname))
  }

  return (
    <div className={styles.builder} data-pack-builder="">
      {groups.length > 1 && (
        <div className={styles.groups} role="group" aria-label={t('group')}>
          {groups.map((g) => <button key={g.key} type="button" aria-pressed={g.key === group.key} onClick={() => { setKey(g.key); choose({}, g.key) }}>{g.name}</button>)}
        </div>
      )}

      <ol className={styles.steps} aria-label={t('priceList')}>
        {steps.map((step, i) => {
          const until = steps[i + 1]?.from
          return (
            <li key={step.from} data-on={pieces >= step.from && (until === undefined || pieces < until) ? '' : undefined}>
              <span>{step.from === 1 ? t('one') : t('from', step.from)}</span>
              <b>{step.exact ? money(step.cents) : t('low', money(step.cents))}</b>
              <small>{t('each')}</small>
            </li>
          )
        })}
      </ol>

      {targets.length > 0 && (
        <div className={styles.fill}>
          <p>{t('fillLead')}</p>
          {sizes.length > 1 && (
            <label>{t('size')}
              <select value={chosenSize ?? ''} onChange={(e) => setSize(e.target.value)}>{sizes.map((s) => <option key={s}>{s}</option>)}</select>
            </label>
          )}
          {targets.map((step) => <button key={step.from} type="button" onClick={() => choose(fillPack(group, picks, step.from, chosenSize))}>{t('fill', step.from)}</button>)}
        </div>
      )}

      <ul className={styles.products}>
        {group.products.map((product) => {
          const picture = drawings[product.id] ?? (product.image ? thumbSrc(product.image) : null)
          return (
            <li key={product.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a seller's own picture, already sized by thumbSrc */}
              <div className={styles.picture}>{picture && <img src={picture} alt="" loading="lazy" decoding="async" data-drawn={drawings[product.id] ? '' : undefined} />}</div>
              <h2>{product.title}</h2>
              {product.variants.map((variant) => {
                const n = picks[variant.id] ?? 0, label = sizeLabel(variant), room = roomFor(variant)
                const what = [product.title, label].filter(Boolean).join(', ')
                return (
                  <div key={variant.id} className={styles.row} data-picked={n > 0 ? '' : undefined}>
                    <span>{label || t('oneSize')}{room > 0 && room <= 5 && <small>{t('left', room)}</small>}</span>
                    {room > 0 ? (
                      <div role="group" aria-label={what}>
                        <button type="button" onClick={() => set(variant.id, n - 1)} disabled={n === 0} aria-label={`${t('remove')}: ${what}`}>−</button>
                        <output>{n}</output>
                        <button type="button" onClick={() => set(variant.id, n + 1)} disabled={n >= room} aria-label={`${t('add')}: ${what}`}>+</button>
                      </div>
                    ) : <em>{t('soldOut')}</em>}
                  </div>
                )
              })}
            </li>
          )
        })}
      </ul>

      <div className={styles.bar}>
        <p aria-live="polite">
          <b>{pieces === 0 ? t('empty') : `${pieces === 1 ? t('piece') : t('pieces', pieces)} · ${money(linesTotal(lines))}`}</b>
          <span>{pieces === 0 ? t('emptyHint') : next ? t(next.exact ? 'next' : 'nextLow', next.missing, money(next.cents)) : t('best')}</span>
        </p>
        <button type="button" onClick={buy} disabled={pieces === 0 || leaving}>{leaving ? t('leaving') : t('buy')}</button>
      </div>
    </div>
  )
}
