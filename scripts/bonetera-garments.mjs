// Draws every garment on Bonetera Nacional's clothesline to public/bonetera/<garment>-<print>.webp with the shop's own
// stitch engine (lib/bonetera/knit.ts), so the line is complete before any code runs in the buyer's phone.
// Run after changing a print or the engine: node scripts/bonetera-garments.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import sharp from 'sharp'
import { chromium } from '@playwright/test'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'public/bonetera')
const { outputFiles } = await build({
  stdin: { contents: "export * from './lib/bonetera/knit'; export * from './lib/bonetera/prints'", resolveDir: root },
  bundle: true, write: false, format: 'iife', globalName: 'B',
})
const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 2 })
await page.addScriptTag({ content: outputFiles[0].text })
const drawings = await page.evaluate(() => ['sock', 'boxer', 'brief', 'tee'].flatMap((garment) => Object.keys(B.PRINTS).map((print) => {
  const canvas = document.createElement('canvas')
  B.drawGarment(canvas, garment, B.PRINTS[print], garment === 'sock' ? 176 : 184, 22)
  return [`${garment}-${print}`, canvas.toDataURL('image/png').split(',')[1]]
})))
await browser.close()
mkdirSync(out, { recursive: true })
let total = 0
for (const [name, png] of drawings) {
  const webp = await sharp(Buffer.from(png, 'base64')).webp({ quality: 72, alphaQuality: 80, effort: 6 }).toBuffer()
  total += webp.length
  writeFileSync(path.join(out, `${name}.webp`), webp)
}
console.log(`${drawings.length} garments, ${Math.round(total / 1024)} KB in all, ${Math.round(total / drawings.length / 1024)} KB each`)
