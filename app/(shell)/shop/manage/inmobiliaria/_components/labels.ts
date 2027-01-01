import type { StatusToken } from '@/lib/status-badge'
import type { Stage, Status } from '@/lib/estate/catalog'

/** What she reads in the panel. Kept here, in the portal, so the English portal has them too. */
export const STATUS: Record<Status, { label: string; token: StatusToken }> = {
  draft: { label: 'Borrador', token: 'neutral' }, published: { label: 'Publicada', token: 'success' }, reserved: { label: 'Apartada', token: 'warning' },
  sold: { label: 'Vendida', token: 'info' }, archived: { label: 'Archivada', token: 'neutral' },
}
export const STAGE: Record<Stage, { label: string; token: StatusToken }> = {
  new: { label: 'Nuevo', token: 'warning' }, contacted: { label: 'Contactado', token: 'info' }, visit: { label: 'Visita', token: 'info' },
  negotiating: { label: 'En negociación', token: 'promo' }, won: { label: 'Compró', token: 'success' }, lost: { label: 'No siguió', token: 'neutral' },
}
export const SOURCE: Record<string, { label: string }> = { site: { label: 'Tu sitio' }, whatsapp: { label: 'WhatsApp' }, mercado_libre: { label: 'Mercado Libre' }, portal: { label: 'Otro portal' }, manual: { label: 'Lo agregaste tú' } }
