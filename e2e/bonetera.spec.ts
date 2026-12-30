import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_DESIGN, DESIGN_PRINTS, MAX_NAME, PRINTS, YARNS, decodeDesign, designPrint, drawingFor, encodeDesign, isUnderwear, knittable, nameChart, type PrintId,
} from '../lib/bonetera/prints'

const root = process.cwd()
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8')

test.describe('Bonetera Nacional · products hang themselves on the line', () => {
  test('the title or the tags name the garment and the print, with or without accents', () => {
    expect(drawingFor({ title: 'Calcetines Vocho' })).toEqual({ garment: 'sock', print: 'vocho' })
    expect(drawingFor({ title: 'BÓXER de algodón', tags: ['Danzón'] })).toEqual({ garment: 'boxer', print: 'danzon' })
    expect(drawingFor({ title: 'Calzón Mantel de fonda' })).toEqual({ garment: 'brief', print: 'mantel' })
    expect(drawingFor({ title: 'Playera lisa' })).toEqual({ garment: 'tee', print: 'liso' })
  })
  test('without a known print the shop shows the real photo, never a drawing of something else', () => {
    expect(drawingFor({ title: 'Calcetines deportivos' })).toBeNull()
    expect(drawingFor({ title: 'Vocho a escala' })).toBeNull()
    expect(drawingFor({ title: 'Calcetines enchilados' })).toBeNull()
  })
  test('underwear goes to its own line', () => {
    expect(isUnderwear({ title: 'Trusa Concha' })).toBe(true)
    expect(isUnderwear({ title: 'Calcetines Concha' })).toBe(false)
    expect(isUnderwear({ title: 'Paquete sorpresa' })).toBe(false)
  })
  test('every print has its ready-made drawing in all four garments', () => {
    for (const print of Object.keys(PRINTS)) for (const garment of ['sock', 'boxer', 'brief', 'tee']) {
      expect(fs.existsSync(path.join(root, `public/bonetera/${garment}-${print}.webp`)), `${garment}-${print}`).toBe(true)
    }
  })
  test('every chart only asks for yarns the print has', () => {
    for (const id of Object.keys(PRINTS) as PrintId[]) {
      for (let r = 0; r < 200; r++) for (let c = 0; c < 40; c++) expect(PRINTS[id].yarns[PRINTS[id].chart(r, c)], `${id} ${r},${c}`).toBeTruthy()
    }
  })
})

test.describe('Bonetera Nacional · design your own', () => {
  test('a shared link opens the same sock', () => {
    for (const print of DESIGN_PRINTS) {
      const design = { print, text: print === 'nombre' ? 'Toño & Co' : DEFAULT_DESIGN.text, base: YARNS[4], draw: YARNS[3], heel: YARNS[8] }
      expect(decodeDesign(encodeDesign(design))).toEqual(design)
      for (let r = 0; r < 60; r++) for (let c = 0; c < 28; c++) expect(designPrint(design, 28).yarns[designPrint(design, 28).chart(r, c)]).toBeTruthy()
    }
  })
  test('a mangled link still opens a sock, in yarns we have and a name that fits', () => {
    expect(decodeDesign('#dibujo=<script>&hilos=zzz-1-2')).toEqual({ ...DEFAULT_DESIGN })
    expect(decodeDesign('#dibujo=nombre&nombre=ParangaricutirimicuaroX').text).toHaveLength(MAX_NAME)
  })
  test('a link that names only the print starts in that print’s own colours', () => {
    expect(decodeDesign('#dibujo=vocho')).toMatchObject({ print: 'vocho', base: '#22c1b5', draw: '#ffc814' })
  })
  test('names knit in capitals, keep the Ñ and are not mirrored', () => {
    expect(knittable('Toño José')).toBe('TOÑO JOSE')
    // «L»: the stem is its first column, so reading down the leg the first rows are full across the letter; the foot
    // of the L sits at the side away from the instep (high columns).
    const chart = nameChart('L', 28)
    expect(chart(0, 7)).toBe(1)
    expect(chart(6, 7)).toBe(0)
    expect(chart(6, 20)).toBe(1)
  })
})

test.describe('Bonetera Nacional · the page', () => {
  test('nothing published yet means no price and nothing to buy', () => {
    const front = read('app/(shell)/_bonetera/BoneteraFront.tsx')
    expect(front).toContain("open ? t('lead') : t('leadSoon')")
    expect(front.match(/comingSoon\([^)]*t\('soon'\)/g)).toHaveLength(2)
  })
  test('the private-preview guard still runs before the special front, and no other shop gets the designer', () => {
    const page = read('app/(shell)/s/[slug]/ShopRenderer.tsx').split('export async function ShopPage')[1]
    expect(page.indexOf('if (isBonetera(shop.slug))')).toBeGreaterThan(page.indexOf('if (previewPrivate) notFound()'))
    expect(read('app/(shell)/_bonetera/DesignBody.tsx').match(/!isBonetera\(ctx\.shop\.slug\)/g)).toHaveLength(2)
  })
})
