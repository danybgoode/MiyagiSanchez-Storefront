import { test, expect } from '@playwright/test'
import { parseAreas, findArea, type Area } from '../lib/estate/areas'
import { COAST_AREAS } from '../lib/estate/coast'
import { estateHostRoute, estateHref, estatePath, isEstateInternalPath, placeFor, PAGES, type Page } from '../lib/estate/address'
import { EMPTY_PROPERTY, MAX_PHOTOS, advertisable, missingToPublish, parseProperty, publicProperty, visibleProperties, type PropertyRow } from '../lib/estate/property'
import { EMPTY_SITE, alertEmails, parseSite, phoneDigits, waitingEmails } from '../lib/estate/site'
import { parseLead, receiveLead, type LeadDeps, type NewLead } from '../lib/estate/lead'
import { mercadoLibreAd, metaFeed, postKit, proppitFeed, withoutContact } from '../lib/estate/portals'
import { pointFromText, project, unproject } from '../lib/estate/map'
import { AMENITIES, KINDS, type Kind } from '../lib/estate/catalog'
import { ESTATE_TOOLS } from '../lib/estate/mcp-tools'
import { adNumber, adProblem, adState, hasEnded, mayExist, readReply } from '../lib/estate/ml-state'
import { hostsFrom } from '../lib/estate/hosts'
import { existsSync, readFileSync } from 'node:fs'
import { BUSINESS_TYPE_PAGES } from '../lib/business-types'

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
  test('the exact spot goes to a portal only when the agency chose to show it', () => {
    const at = (show_exact: boolean) => { const l = mercadoLibreAd(seller, made({ show_exact })).location; return [l.latitude, l.longitude] }
    expect(at(false)).toEqual([20.3, -103.19])
    expect(at(true)).toEqual([20.29612, -103.19057])
  })
  test('while nobody knows whether an ad exists, it is neither there nor absent', () => {
    const now = Date.parse('2027-01-02T12:00:00Z'), ago = (s: number) => new Date(now - s * 1000).toISOString()
    expect(adState({ status: 'publishing', at: ago(10) }, now)).toBe('working')
    expect(adState({ status: 'publishing', at: ago(600) }, now)).toBe('unknown') // the call died without an answer
    expect(adState({ status: 'publishing' }, now)).toBe('unknown')
    expect(adState({ status: 'unknown', at: ago(99999) }, now)).toBe('unknown')
    expect([adState(undefined), adState({ status: 'none' }), adState({ id: 'MLM1', status: 'closed' }), adState({ id: 'MLM1', status: 'paused' })]).toEqual(['none', 'none', 'none', 'live'])
    expect(['ML_OUTCOME_UNKNOWN', 'UNREACHABLE', 'ML_UNAVAILABLE', 'validation_error'].map(mayExist)).toEqual([true, true, false, false])
  })
  test('an answer that cannot be read, or an ad without a number, leaves the property «unknown»', () => {
    for (const body of [null, {}, 'x', { status: 'active' }]) {
      const r = readReply('publish', true, body)
      expect(!r.ok && mayExist(r.code), JSON.stringify(body)).toBe(true)
    }
    expect(readReply('publish', true, { id: 'MLM1234567' })).toMatchObject({ ok: true })
    expect(readReply('update', true, { status: 'active' })).toMatchObject({ ok: true })
    expect(readReply('publish', false, { code: 'validation_error', message: 'm' })).toEqual({ ok: false, code: 'validation_error', message: 'm' })
  })
  test('an ad of another account is not an ended ad: it may still be running, and paid', () => {
    expect(hasEnded({ ok: true, data: { status: 'closed' } })).toBe(true)
    expect(hasEnded({ ok: true, data: { status: 'paused' } })).toBe(false)
    expect(hasEnded({ ok: false, code: 'NOT_HERS', message: '' })).toBe(false)
  })
  test('she pastes a link or a number, and reads Spanish when Mercado Libre refuses', () => {
    expect(adNumber('https://departamento.mercadolibre.com.mx/MLM-1234567890-casa-_JM')).toBe('MLM1234567890')
    expect([adNumber(' mlm1234567890 '), adNumber('1234567890'), adNumber(undefined)]).toEqual(['MLM1234567890', null, null])
    expect(adProblem('x', 'User has no quota in promotion_pack')).toContain('paquete de inmuebles')
    expect(adProblem('weird', 'Some new english refusal')).not.toContain('english')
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

test('her own domain is her address only once it is connected', () => {
  const shop = (custom_domain_verified: boolean) => hostsFrom([{ marketplace_shops: { slug: 'casas', custom_domain: 'Casas.mx', custom_domain_verified } }])
  expect(shop(false)).toEqual([{ slug: 'casas', domain: null }])
  expect(shop(true)).toEqual([{ slug: 'casas', domain: 'casas.mx' }])
})

test.describe('settings', () => {
  test('an address gets alerts only after its owner says yes, and loses them when it is taken out', () => {
    const typed = parseSite({ lead_emails: 'a@x.mx, b@x.mx', confirmed_emails: ['a@x.mx'] }, EMPTY_SITE)
    if (!typed.ok) throw new Error(typed.error)
    expect(alertEmails(typed.site)).toEqual([]) // nobody confirms for somebody else through the form
    const yes = { ...typed.site, confirmed_emails: ['a@x.mx'] }
    expect([alertEmails(yes), waitingEmails(yes)]).toEqual([['a@x.mx'], ['b@x.mx']])
    const out = parseSite({ lead_emails: 'b@x.mx' }, yes), back = out.ok && parseSite({ lead_emails: 'a@x.mx' }, out.site)
    expect(back && back.ok && alertEmails(back.site)).toEqual([])
  })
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

test('a partner who looks after both kinds sees every tool once', () => {
  const route = readFileSync('app/api/ucp/mcp/route.ts', 'utf8')
  for (const t of ESTATE_TOOLS) expect(route, t.name).not.toContain(`name: '${t.name}'`)
})

test('Claude’s tools: every one runs, and every amenity has both names', () => {
  const runner = readFileSync('lib/estate/mcp.ts', 'utf8')
  for (const t of ESTATE_TOOLS) expect(runner, t.name).toMatch(new RegExp(`\\b${t.name}:`))
  for (const [k, a] of Object.entries(AMENITIES)) expect(a.es && a.en, k).toBeTruthy()
})
test('photos through Claude: what it is told to do exists, and the page promises the real limit', () => {
  const link = ESTATE_TOOLS.find((t) => t.name === 'create_photo_link')!
  expect(link.description).toContain('Google Drive')
  expect(link.description).toContain('upload_url')
  expect(readFileSync('lib/estate/operations.ts', 'utf8')).toContain('upload_url: `${store.originOf(site)}/api/estate/upload/${token}`')
  expect(existsSync('app/api/estate/upload/[token]/route.ts')).toBe(true)
  expect(BUSINESS_TYPE_PAGES.inmuebles.open!.faqs.find((f) => f.title.includes('fotos'))!.body).toContain(`hasta ${MAX_PHOTOS} por propiedad`)
})
