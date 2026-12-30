'use client'

import Link from 'next/link'
import { useSellerFormat } from '@/app/components/SellerFormatProvider'
import { SALES_PERIODS, saleChannelLabel, sumShops, type SalesRow, type ShopSales } from '@/lib/sale-channel'

const PERIOD_LABEL: Record<number, string> = { 7: '7 días', 30: '30 días', 90: '90 días', 365: '1 año' }

function Rows({ rows }: { rows: SalesRow[] }) {
  const format = useSellerFormat()
  if (!rows.length) return <p className="text-sm text-[var(--color-muted)]">Sin ventas pagadas en estos días.</p>
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-[var(--color-muted)]">
        <tr>
          <th scope="col" className="text-left font-medium py-1">Canal</th>
          <th scope="col" className="text-right font-medium py-1">Pedidos</th>
          <th scope="col" className="text-right font-medium py-1">Ventas</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[var(--color-border)]">
        {rows.map((r) => (
          <tr key={`${r.channel}|${r.currency}`}>
            <td className="py-2">{saleChannelLabel(r.channel)}</td>
            <td className="py-2 text-right tabular-nums">{r.orders}</td>
            <td className="py-2 text-right tabular-nums">{format.money(r.amount_cents, r.currency, { minimumFractionDigits: 0 })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Paid sales per channel, for every shop this person owns. `shops` null = could not be read. */
export default function SalesByChannel({ shops, days }: { shops: ShopSales[] | null; days: number }) {
  const readable = (shops ?? []).filter((s) => !s.unavailable)
  const several = (shops?.length ?? 0) > 1
  const awaiting = readable.reduce((n, s) => n + (s.awaiting_payment ?? 0), 0)
  const unrecorded = readable.some((s) => s.rows?.some((r) => r.channel === null))
  const CARD = 'border border-[var(--color-border)] rounded-[var(--r-md)] p-4'

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Ventas por canal</h2>
        <nav aria-label="Periodo" className="flex gap-1">
          {SALES_PERIODS.map((d) => (
            <Link
              key={d}
              href={`/shop/manage/analytics?dias=${d}`}
              aria-current={d === days ? 'true' : undefined}
              className={`text-xs px-2.5 py-2 rounded-[var(--r-pill)] ${d === days ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--bg-sunk)] text-[var(--color-muted)]'}`}
            >
              {PERIOD_LABEL[d]}
            </Link>
          ))}
        </nav>
      </div>

      {shops === null ? (
        <p role="alert" className="text-sm text-red-600">No pudimos cargar tus ventas. Recarga la página en un momento.</p>
      ) : (
        <>
          {several && (
            <div className={CARD}>
              <h3 className="font-semibold mb-1">Todas tus tiendas</h3>
              {readable.length < shops.length && <p className="text-xs text-red-600 mb-1">Falta sumar las tiendas que no pudimos leer.</p>}
              <Rows rows={sumShops(readable)} />
            </div>
          )}
          {shops.map((s) => (
            <div key={s.id} className={CARD}>
              {several && <h3 className="font-semibold mb-1 break-words">{s.name}</h3>}
              {s.unavailable
                ? <p role="alert" className="text-sm text-red-600">No pudimos leer los pedidos de esta tienda.</p>
                : <Rows rows={s.rows ?? []} />}
            </div>
          ))}
          <p className="text-xs text-[var(--color-muted)]">
            {awaiting > 0 && <><span>Pedidos que esperan su pago, sin contar aquí:</span> <span>{awaiting}</span>. </>}
            {unrecorded && <span>«Sin registrar» son pedidos de antes de que guardáramos el canal.</span>}
          </p>
        </>
      )}
    </section>
  )
}
