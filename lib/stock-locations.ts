/**
 * A shop's own stock locations and the count of a product in each: the backend's shapes, and the few decisions the
 * screens and the agent tools share. Pure, no imports.
 */
export interface StockLocation {
  id: string
  name: string
  address: string | null
  city: string | null
  province: string | null
  postal_code: string | null
  /** New stock goes here unless another place is named. */
  main: boolean
}

export interface StockPlace {
  location_id: string
  name: string
  /** Units for sale here. */
  available: number
  /** Units already sold here and not shipped yet. */
  reserved: number
}

export interface VariantStock {
  variant_id: string
  title: string | null
  sku: string | null
  tracked: boolean
  total: number | null
  locations: StockPlace[]
}

export interface LocationInput {
  name?: string
  address?: string
  city?: string
  province?: string
  postal_code?: string
}

export const LOCATION_FIELDS = ['name', 'address', 'city', 'province', 'postal_code'] as const

/** Only the known fields, trimmed; the backend decides whether they are enough. */
export function readLocationFields(args: Record<string, unknown>): LocationInput {
  const out: LocationInput = {}
  for (const key of LOCATION_FIELDS) if (typeof args[key] === 'string') out[key] = (args[key] as string).trim()
  return out
}

/**
 * The places to count one by one, or null when a single total says it all. With one place the total IS that place's
 * count, so the ordinary "available quantity" field stays.
 */
export function placesToCount(variants: VariantStock[] | null | undefined, variantId?: string): VariantStock | null {
  const list = variants ?? []
  const variant = variantId ? list.find((v) => v.variant_id === variantId) : list.length === 1 ? list[0] : undefined
  return variant?.tracked && variant.locations.length > 1 ? variant : null
}

export function locationAddress(l: Pick<StockLocation, 'address' | 'city' | 'province' | 'postal_code'>): string {
  return [l.address, l.city, l.province, l.postal_code].filter(Boolean).join(', ')
}

/** One line per variant and place, for an agent to read. */
export function describeStock(variants: VariantStock[]): string {
  return variants.map((v) => {
    const head = `**${v.title ?? 'Producto'}** (variant_id: \`${v.variant_id}\`)`
    if (!v.tracked) return `${head}: no lleva inventario.`
    const places = v.locations.map((p) =>
      `  • ${p.name} (location_id: \`${p.location_id}\`): ${p.available} a la venta${p.reserved ? `, ${p.reserved} por entregar` : ''}`)
    return [`${head}: ${v.total ?? 0} a la venta en total`, ...places].join('\n')
  }).join('\n')
}
