'use client'

import { useEffect, useState } from 'react'
import type { OwnedShop } from '@/lib/active-shop-core'

const CHANNEL = 'ms-active-shop'

/**
 * The panel's shop picker; only rendered for somebody with more than one shop. The choice is per device, so every
 * other open panel tab here reloads: a stale tab would show one brand and save into the other.
 */
export default function ShopSwitcher({ shops, current, label, failed }: {
  shops: OwnedShop[]; current: string; label: string; failed: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = () => window.location.assign('/shop/manage')
    return () => channel.close()
  }, [])

  async function choose(id: string) {
    setBusy(true)
    setError(false)
    const res = await fetch('/api/shop/active', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    }).catch(() => null)
    if (!res?.ok) {
      setBusy(false)
      setError(true)
      return
    }
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL)
      channel.postMessage(id)
      channel.close()
    }
    window.location.assign('/shop/manage')
  }

  return (
    <span className="min-w-0" style={{ display: 'grid' }}>
      <select
        aria-label={label}
        value={current}
        disabled={busy}
        onChange={(e) => void choose(e.target.value)}
        data-testid="shop-switcher"
        className="truncate"
        style={{
          minHeight: 44, maxWidth: '100%', background: 'transparent', color: 'inherit', border: 0,
          font: 'inherit', fontSize: 16, cursor: 'pointer',
        }}
      >
        {shops.map((shop) => (
          <option key={shop.id} value={shop.id} style={{ color: 'var(--fg)', background: 'var(--bg)' }}>{shop.name}</option>
        ))}
      </select>
      {error ? <span role="alert" style={{ fontSize: 12 }}>{failed}</span> : null}
    </span>
  )
}
