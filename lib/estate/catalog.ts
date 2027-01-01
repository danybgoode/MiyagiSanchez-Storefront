/**
 * The fixed lists of a real estate site: kinds of property, amenities and lead stages, each in
 * both languages and with the name every portal knows it by. One table per fact, so a portal can never receive a word
 * the site does not know (Proppit discards the whole ad over one unknown amenity, D12).
 */
export type Lang = 'es' | 'en'
export type Words = Record<Lang, string>

type KindRow = { one: Words; many: Words; rooms: boolean; built: boolean; land: boolean; proppit: string; meta: string; ml: string }
export const KINDS = {
  house: { one: { es: 'Casa', en: 'House' }, many: { es: 'Casas', en: 'Houses' }, rooms: true, built: true, land: true, proppit: 'house', meta: 'house', ml: 'MLM170527' },
  villa: { one: { es: 'Villa', en: 'Villa' }, many: { es: 'Villas', en: 'Villas' }, rooms: true, built: true, land: true, proppit: 'house', meta: 'house', ml: 'MLM170527' },
  townhouse: { one: { es: 'Casa en privada', en: 'Townhouse' }, many: { es: 'Casas en privada', en: 'Townhouses' }, rooms: true, built: true, land: true, proppit: 'house in gated community', meta: 'townhouse', ml: 'MLM170527' },
  apartment: { one: { es: 'Departamento', en: 'Condo' }, many: { es: 'Departamentos', en: 'Condos' }, rooms: true, built: true, land: false, proppit: 'apartment', meta: 'condo', ml: 'MLM170375' },
  penthouse: { one: { es: 'Penthouse', en: 'Penthouse' }, many: { es: 'Penthouses', en: 'Penthouses' }, rooms: true, built: true, land: false, proppit: 'penthouse', meta: 'condo', ml: 'MLM170375' },
  studio: { one: { es: 'Estudio', en: 'Studio' }, many: { es: 'Estudios', en: 'Studios' }, rooms: true, built: true, land: false, proppit: 'studio', meta: 'condo', ml: 'MLM170375' },
  land: { one: { es: 'Terreno', en: 'Land' }, many: { es: 'Terrenos', en: 'Land' }, rooms: false, built: false, land: true, proppit: 'land', meta: 'land', ml: 'MLM170363' },
  commercial: { one: { es: 'Local comercial', en: 'Commercial space' }, many: { es: 'Locales comerciales', en: 'Commercial spaces' }, rooms: false, built: true, land: false, proppit: 'commercial', meta: 'other', ml: 'MLM1474' },
  office: { one: { es: 'Oficina', en: 'Office' }, many: { es: 'Oficinas', en: 'Offices' }, rooms: false, built: true, land: false, proppit: 'office', meta: 'other', ml: 'MLM170361' },
} as const satisfies Record<string, KindRow>
export type Kind = keyof typeof KINDS
export const KIND_KEYS = Object.keys(KINDS) as Kind[]

/** `proppit` is a name on their accepted list or null (then it is simply not sent). `ml` is the category attribute. */
export const AMENITIES = {
  pool: { es: 'Alberca', en: 'Pool', proppit: 'swimming pool', ml: 'HAS_SWIMMING_POOL' },
  ocean_view: { es: 'Vista al mar', en: 'Ocean view', proppit: 'panoramic view', ml: null },
  beachfront: { es: 'Frente al mar', en: 'Beachfront', proppit: null, ml: null },
  beach_club: { es: 'Club de playa', en: 'Beach club', proppit: null, ml: null },
  terrace: { es: 'Terraza', en: 'Terrace', proppit: 'terrace', ml: 'HAS_TERRACE' },
  balcony: { es: 'Balcón', en: 'Balcony', proppit: 'balcony', ml: 'HAS_BALCONY' },
  roof_garden: { es: 'Roof garden', en: 'Rooftop', proppit: 'roof garden', ml: 'HAS_ROOF_GARDEN' },
  garden: { es: 'Jardín', en: 'Garden', proppit: 'garden', ml: 'HAS_GARDEN' },
  jacuzzi: { es: 'Jacuzzi', en: 'Hot tub', proppit: 'jacuzzi', ml: 'HAS_JACUZZI' },
  gym: { es: 'Gimnasio', en: 'Gym', proppit: 'gym', ml: 'HAS_GYM' },
  security: { es: 'Seguridad 24 horas', en: '24-hour security', proppit: 'security', ml: 'HAS_SECURITY' },
  gated: { es: 'Acceso controlado', en: 'Gated access', proppit: 'guardhouse', ml: 'IN_GATED_COMMUNITY' },
  elevator: { es: 'Elevador', en: 'Elevator', proppit: 'lift', ml: 'HAS_LIFT' },
  air_conditioning: { es: 'Aire acondicionado', en: 'Air conditioning', proppit: 'air conditioning', ml: 'HAS_AIR_CONDITIONING' },
  equipped_kitchen: { es: 'Cocina equipada', en: 'Equipped kitchen', proppit: 'equipped kitchen', ml: 'HAS_KITCHEN' },
  service_room: { es: 'Cuarto de servicio', en: 'Staff room', proppit: 'service room', ml: 'HAS_MAID_ROOM' },
  laundry: { es: 'Cuarto de lavado', en: 'Laundry room', proppit: null, ml: 'HAS_LAUNDRY' },
  grill: { es: 'Asador', en: 'Grill', proppit: 'grill', ml: 'HAS_GRILL' },
  playground: { es: 'Juegos infantiles', en: 'Playground', proppit: "children's area", ml: 'HAS_PLAYGROUND' },
  coworking: { es: 'Coworking', en: 'Coworking', proppit: null, ml: 'HAS_BUSINESS_CENTER' },
  tennis: { es: 'Cancha de tenis', en: 'Tennis court', proppit: 'tennis court', ml: 'HAS_TENNIS_COURT' },
  padel: { es: 'Cancha de pádel', en: 'Padel court', proppit: null, ml: 'HAS_PADDLE_COURT' },
  golf: { es: 'Campo de golf', en: 'Golf course', proppit: null, ml: null },
  marina: { es: 'Muelle o marina', en: 'Dock or marina', proppit: null, ml: null },
  cenote: { es: 'Cenote', en: 'Cenote', proppit: null, ml: null },
  solar: { es: 'Paneles solares', en: 'Solar panels', proppit: null, ml: 'WITH_SOLAR_ENERGY' },
  pets: { es: 'Acepta mascotas', en: 'Pets welcome', proppit: null, ml: 'IS_SUITABLE_FOR_PETS' },
  water: { es: 'Agua en el terreno', en: 'Water on site', proppit: 'water', ml: 'HAS_TAP_WATER' },
  electricity: { es: 'Luz en el terreno', en: 'Power on site', proppit: 'electricity', ml: 'HAS_ELECTRIC_LIGHT' },
} as const
export type Amenity = keyof typeof AMENITIES
export const AMENITY_KEYS = Object.keys(AMENITIES) as Amenity[]

/** How the buyer ends up owning it. Communal land (ejido) is not on the list on purpose: it cannot be sold this way. */
export const OWNERSHIP = {
  deed: { es: 'Con escritura pública', en: 'Deeded property' },
  trust: { es: 'En fideicomiso', en: 'Held in a bank trust' },
  presale: { es: 'Preventa con contrato de promesa', en: 'Pre-construction contract' },
} as const satisfies Record<string, Words>
export type Ownership = keyof typeof OWNERSHIP

export const FURNISHED = {
  no: { es: 'Sin muebles', en: 'Unfurnished' },
  partly: { es: 'Semiamueblado', en: 'Partly furnished' },
  yes: { es: 'Amueblado', en: 'Furnished' },
} as const satisfies Record<string, Words>
export type Furnished = keyof typeof FURNISHED

export const STAGES = {
  new: { es: 'Nuevo', en: 'New' },
  contacted: { es: 'Contactado', en: 'Contacted' },
  visit: { es: 'Visita', en: 'Viewing' },
  negotiating: { es: 'En negociación', en: 'Negotiating' },
  won: { es: 'Compró', en: 'Bought' },
  lost: { es: 'No siguió', en: 'Did not continue' },
} as const satisfies Record<string, Words>
export type Stage = keyof typeof STAGES
export const STAGE_KEYS = Object.keys(STAGES) as Stage[]

export const SOURCES = { site: 'Tu sitio', whatsapp: 'WhatsApp', mercado_libre: 'Mercado Libre', portal: 'Otro portal', manual: 'Lo agregaste tú' } as const
export type Source = keyof typeof SOURCES

export const STATUSES = { draft: 'Borrador', published: 'Publicada', reserved: 'Apartada', sold: 'Vendida', archived: 'Archivada' } as const
export type Status = keyof typeof STATUSES

export const has = <T extends object>(table: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(table, key)

/** A copy without some fields. */
export function omit<T extends object, K extends keyof T>(from: T, ...keys: K[]): Omit<T, K> {
  const out = { ...from }
  for (const k of keys) delete out[k]
  return out
}
