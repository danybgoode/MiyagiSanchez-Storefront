import { test, expect } from '@playwright/test'
import { parseAreas, findArea, type Area } from '../lib/estate/areas'
import { COAST_AREAS } from '../lib/estate/coast'
import { estateHostRoute, estateHref, estatePath, isEstateInternalPath, placeFor, PAGES, type Page } from '../lib/estate/address'
import { EMPTY_PROPERTY, advertisable, missingToPublish, parseProperty, publicProperty, visibleProperties, type PropertyRow } from '../lib/estate/property'
import { EMPTY_SITE, parseSite, phoneDigits } from '../lib/estate/site'
import { parseLead, receiveLead, type LeadDeps, type NewLead } from '../lib/estate/lead'
import { mercadoLibreAd, metaFeed, postKit, proppitFeed, withoutContact } from '../lib/estate/portals'
import { pointFromText, project, unproject } from '../lib/estate/map'
import { AMENITIES, KINDS, type Kind } from '../lib/estate/catalog'
import { ESTATE_TOOLS } from '../lib/estate/mcp-tools'
import { readFileSync } from 'node:fs'

/** Epic real-estate-agency: every rule of an agency's site that can be decided without a database. */
const areas: Area[] = [
  { key: 'chapala', name: 'Chapala', city: 'Chapala', state: 'Jalisco', ml: 'TUxNQ0NIQTM5Mjg', lat: 20.29, lng: -103.19 },
  { key: 'centro', name: 'Centro', city: 'Guadalajara', state: 'Jalisco', ml: 'TUxNQ0dVQTg3Mjk', lat: 20.67, lng: -103.34 },
]
const input = {
  kind: 'house', title_es: 'Casa con jardín', title_en: 'House with a garden', description_es: 'Casa de dos plantas con jardín amplio, a dos calles del lago.', price_mxn: '$5,200,000', zone: 'Chapala', lat: 20.29612, lng: -103.19057,
  built_m2: 180, land_m2: 300, bedrooms: 3, bathrooms: 2, ownership: 'deed', address: 'Calle Secreta 12', notes: 'El dueño acepta menos', owner_permission: true, amenities: ['pool', 'beachfront'],
}
const made = (over: Record<string, unknown> = {}, row: Partial<PropertyRow> = {}): PropertyRow => {
  const r = parseProperty({ ...input, ...over }, areas)
  if (!r.ok) throw new Error(r.error)
  return { id: 'a', site_id: 's', ref: 104, slug: 'casa-con-jardin-104', status: 'published', is_example: false, featured: false, data: r.data, photos: [{ url: 'https://x/1.jpg', kind: 'photo' }], channels: {}, published_at: '2027-01-01', created_at: '', updated_at: '', ...row }
}
const seller = { settings: { ...EMPTY_SITE, name: 'Casas Ejemplo', phone: '3312345678', email: 'hola@example.com', areas }, origin: 'https://casas.example' }

test.describe('a property', () => {
  test('a change touches only what was sent, and what cannot be read is refused by name', () => {
    const before = made().data, after = parseProperty({ price_mxn: 5000000 }, areas, before)
    expect(after.ok && after.data).toEqual({ ...before, price_mxn: 5000000 })
    const bad = (x: Record<string, unknown>) => { const r = parseProperty(x, areas); return r.ok ? '' : r.error }
    expect(bad({ zone: 'Tulum' })).toContain('Chapala, Centro')
    expect(bad({ bedrooms: 'tres' })).toContain('las recámaras')
    expect(bad({ amenities: ['piscina'] })).toContain('piscina')
    expect(bad({ lat: 40.4, lng: -3.7 })).toContain('México')
    expect(bad({ ownership: 'ejido' })).toContain('forma de propiedad')
    expect(bad({ video_url: 'https://evil.example/x' })).toContain('YouTube')
  })
  test('publishing names what is missing, and asks a lot of land no bedrooms', () => {
    expect(missingToPublish(EMPTY_PROPERTY, [])).toHaveLength(9)
    expect(missingToPublish(made().data, made().photos)).toEqual([])
    expect(missingToPublish(made({ owner_permission: false }).data, made().photos)).toEqual(['confirmar que tienes el permiso por escrito del dueño'])
    expect(missingToPublish(made({ kind: 'land', built_m2: '', bedrooms: '', bathrooms: '' }).data, made().photos)).toEqual([])
  })
  test('private facts and the exact spot never reach a reader', () => {
    const p = publicProperty(made(), 'en', areas)!, text = JSON.stringify(p)
    expect(p.title).toBe('House with a garden')
    expect(p.description).toBe(input.description_es) // no English yet: Spanish, not a blank
    for (const secret of ['Secreta', 'acepta menos', 'owner_permission', '20.29612']) expect(text).not.toContain(secret)
    expect(publicProperty(made({ show_exact: true }), 'es', areas)!.lat).toBe(20.29612)
    expect(publicProperty(made(), 'es', [areas[1]]), 'an area she removed cannot be shown').toBeNull()
  })
  test('examples stand in only while there is nothing real, and never leave the site', () => {
    const example = made({}, { id: 'e', is_example: true }), draft = made({}, { id: 'd', status: 'draft' }), real = made()
    expect(visibleProperties([example, draft]).map((r) => r.id)).toEqual(['e'])
    expect(visibleProperties([example, draft, real]).map((r) => r.id)).toEqual(['a'])
    expect(advertisable([example, draft, made({}, { status: 'reserved' }), made({}, { status: 'sold' })])).toEqual([])
    expect(advertisable([real])).toHaveLength(1)
  })
})

test.describe('portals', () => {
  const row = made()
  test('Mercado Libre gets every attribute its category requires, for every kind', () => {
    const need: Record<string, string[]> = {
      MLM170527: ['TOTAL_AREA', 'COVERED_AREA', 'BEDROOMS', 'FULL_BATHROOMS', 'PARKING_LOTS', 'IS_PROPERTY_IN_AUCTION'], MLM170375: ['TOTAL_AREA', 'COVERED_AREA', 'BEDROOMS', 'FULL_BATHROOMS', 'PARKING_LOTS', 'IS_PROPERTY_IN_AUCTION'],
      MLM170363: ['TOTAL_AREA', 'LAND_ACCESS', 'IS_PROPERTY_IN_AUCTION'], MLM1474: ['TOTAL_AREA', 'COVERED_AREA', 'FULL_BATHROOMS', 'PARKING_LOTS', 'IS_PROPERTY_IN_AUCTION'], MLM170361: ['TOTAL_AREA', 'COVERED_AREA', 'FULL_BATHROOMS', 'PARKING_LOTS', 'IS_PROPERTY_IN_AUCTION'],
    }
    for (const kind of Object.keys(KINDS) as Kind[]) {
      const ad = mercadoLibreAd(seller, made(kind === 'land' ? { kind, built_m2: '' } : { kind })), ids = ad.attributes.map((a) => a.id)
      for (const id of need[ad.category_id]) expect(ids, `${kind} needs ${id}`).toContain(id)
    }
    const ad = mercadoLibreAd(seller, row)
    expect(ad.location.city_id).toBe(areas[0].ml)
    expect(JSON.stringify(ad)).not.toContain('Secreta')
  })
  test('contact details are taken out of the text a portal refuses them in', () => {
    expect(withoutContact('Llama al 33 1234 5678 o a x@y.com, mide 120 m2 y cuesta 5,200,000')).toBe('Llama al o a , mide 120 m2 y cuesta 5,200,000')
  })
  test('Proppit: valid, escaped, its own amenity names, and nothing at all without somebody to call', () => {
    const feed = proppitFeed(seller, [made({ title_es: 'Casa <b> & jardín' })])
    expect(feed).toContain('Casa &lt;b&gt; &amp; jardín')
    expect(feed).toContain('<amenity>swimming pool</amenity>')
    expect(feed.match(/<amenity>/g)).toHaveLength(1)
    expect(feed).toContain('<latitude>20.3</latitude>')
    expect(feed).toContain('Approximate')
    expect(proppitFeed({ ...seller, settings: EMPTY_SITE }, [row])).not.toContain('<listing>')
  })
  test('Meta: one row per home, and a title that looks like a formula stays text', () => {
    const [head, line] = metaFeed(seller, [made({ title_es: '=HYPERLINK("x")' })]).split('\n')
    expect(head.split(',')).toContain('home_listing_id')
    expect(line).toContain(`"'=HYPERLINK(""x"")"`)
    expect(line).toContain('Jalisco')
  })
  test('the ready texts carry the price, the place and the link of her own site', () => {
    const kit = postKit(seller, row)!
    expect(kit.facebook).toContain('$5,200,000 MXN')
    expect(kit.facebook).toContain('https://casas.example/propiedades/casa-con-jardin-104')
    expect(kit.english).toContain('https://casas.example/en/properties/casa-con-jardin-104')
    expect(kit.instagram).toContain('#Chapala')
    expect(JSON.stringify(kit)).not.toContain('Secreta')
  })
})

test.describe('enquiries', () => {
  const run = async (body: Record<string, unknown>, over: Partial<LeadDeps> = {}) => {
    const log: string[] = [], kept: NewLead[] = []
    const outcome = await receiveLead('casas', body, {
      now: () => 100_000, allowed: async () => true, readSite: async () => ({ id: 's', slug: 'casas', name: 'Casas' }), propertyOf: async (_s, id) => (id === 'mine' ? 'mine' : null),
      store: async (l) => { log.push('store'); kept.push(l); return 'lead' }, notify: async () => { log.push('notify') }, ...over,
    })
    return { outcome, log, lead: kept[0] }
  }
  const person = { name: 'Ana', phone: '33 1234 5678', started: 10_000 }
  test('stored first, told after; a failed alert is not the buyer’s problem', async () => {
    expect((await run(person)).log).toEqual(['store', 'notify'])
    expect((await run(person, { notify: async () => { throw new Error('mail') } })).outcome.status).toBe(200)
    expect((await run(person, { store: async () => null })).outcome.status).toBe(503)
  })
  test('a robot is marked, never refused; a person is not marked', async () => {
    expect((await run(person)).lead.suspicious).toBe(false)
    expect((await run({ ...person, website: 'x' })).lead.suspicious).toBe(true)
    expect((await run({ ...person, started: 99_000 })).lead.suspicious).toBe(true)
  })
  test('another agency’s property is not attached, and no name or no way to answer is asked for', async () => {
    expect((await run({ ...person, property: 'theirs' })).lead.property_id).toBeNull()
    expect((await run({ ...person, property: 'mine' })).lead.property_id).toBe('mine')
    expect((await run({ phone: '3312345678' })).outcome).toEqual({ status: 400, field: 'name' })
    expect((await run({ name: 'Ana' })).outcome).toEqual({ status: 400, field: 'contact' })
    expect(parseLead({ name: 'Ana', email: 'no' }, 0)).toEqual({ ok: false, field: 'email' })
    expect((await run(person, { allowed: async () => false })).outcome.status).toBe(429)
  })
})

test.describe('the agency’s own address', () => {
  test('every page has both languages, and each leads back to itself', () => {
    for (const page of Object.keys(PAGES) as Page[]) for (const lang of ['es', 'en'] as const) {
      const inside = estatePath('casas', estateHref(lang, page)).split('/').slice(4)
      expect(placeFor(lang, inside), `${lang} ${page}`).toEqual({ page })
    }
    expect(placeFor('es', ['properties'])).toBeNull()
    expect(placeFor('es', ['propiedades', 'x', 'y'])).toBeNull()
  })
  test('nothing of the marketplace opens there, and the saved pages cannot be asked for directly', () => {
    for (const p of ['/', '/propiedades', '/checkout', '/admin', '/mx/l', '/api/ucp/mcp', '/cart']) expect(estateHostRoute(p), p).toBe('page')
    expect(estateHostRoute('/shop/manage')).toBe('panel')
    expect(estateHostRoute('/api/estate/lead')).toBe('api')
    expect(isEstateInternalPath('/internal-estate/casas/es')).toBe(true)
  })
})

test.describe('settings', () => {
  test('areas: any city of Mexico, no repeats, and the coast is only a starting list', () => {
    expect(parseAreas(areas)).toEqual({ ok: true, areas })
    expect(parseAreas([areas[0], areas[0]]).ok).toBe(false)
    expect(parseAreas([]).ok).toBe(false)
    expect(parseAreas([{ ...areas[0], ml: '"><script>' }]).ok).toBe(false)
    expect(findArea(areas, 'CHAPALA')?.key).toBe('chapala')
    expect(parseAreas(COAST_AREAS).ok).toBe(true)
  })
  test('codes that end inside a script are an exact shape or nothing', () => {
    for (const bad of [{ ga4_id: "G-X');alert(1)//" }, { meta_pixel_id: '1<2' }, { email: 'a b' }, { phone: '12' }, { lead_emails: 'a@b.co, nope' }]) expect(parseSite(bad, EMPTY_SITE).ok, JSON.stringify(bad)).toBe(false)
    expect(parseSite({ ga4_id: 'G-ABC1234567', instagram: 'https://instagram.com/casas/' }, EMPTY_SITE)).toMatchObject({ ok: true, site: { ga4_id: 'G-ABC1234567', instagram: 'casas' } })
    expect(phoneDigits('33 1234 5678')).toBe('523312345678')
    expect(phoneDigits('+1 305 555 0100')).toBe('13055550100')
  })
})

test('the map: what the pin says is what is saved, and a pasted link is understood', () => {
  const back = unproject(project({ lat: 20.63, lng: -87.07 }, 16), 16)
  expect(back.lat).toBeCloseTo(20.63, 6); expect(back.lng).toBeCloseTo(-87.07, 6)
  expect(pointFromText('https://www.google.com/maps/place/X/@20.1,-87.1,17z/data=!3d20.62!4d-87.07')).toEqual({ lat: 20.62, lng: -87.07 })
  expect(pointFromText('20.6296, -87.0739')).toEqual({ lat: 20.6296, lng: -87.0739 })
  expect(pointFromText('40.4168, -3.7038')).toBeNull()
})

test('Claude’s tools: every one runs, and every amenity has both names', () => {
  const runner = readFileSync('lib/estate/mcp.ts', 'utf8')
  for (const t of ESTATE_TOOLS) expect(runner, t.name).toMatch(new RegExp(`\\b${t.name}:`))
  for (const [k, a] of Object.entries(AMENITIES)) expect(a.es && a.en, k).toBeTruthy()
})
