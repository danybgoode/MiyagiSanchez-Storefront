import { NextRequest } from 'next/server'
import { alertKeyMatches } from '@/lib/estate/alerts'
import { confirmAlertEmail } from '@/lib/estate/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const page = (status: number, title: string, text: string, button = '') => new Response(
  `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font:18px/1.5 system-ui;max-width:30rem;margin:15vh auto;padding:0 1rem"><h1 style="font-size:1.5rem">${title}</h1>${text && `<p>${text}</p>`}${button && `<form method="post"><button style="font:inherit;padding:.7rem 1.2rem;cursor:pointer">${button}</button></form>`}</body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
)
const asked = (req: NextRequest) => { const q = req.nextUrl.searchParams; return { site: q.get('s') ?? '', email: (q.get('e') ?? '').toLowerCase(), key: q.get('k') ?? '' } }
const bad = () => page(404, 'Este enlace no sirve', 'Pide a la inmobiliaria que te lo mande de nuevo.')

/** Opening the link confirms nothing: mail programs open links by themselves. The button does. */
export async function GET(req: NextRequest) {
  const { site, email, key } = asked(req)
  if (!alertKeyMatches(site, email, key)) return bad()
  return page(200, '¿Recibir los contactos en este correo?', '', 'Sí, quiero recibirlos')
}
export async function POST(req: NextRequest) {
  const { site, email, key } = asked(req)
  if (!alertKeyMatches(site, email, key)) return bad()
  const done = await confirmAlertEmail(site, email)
  return done === 'done' ? page(200, 'Listo', 'Desde ahora te llega un correo con cada contacto nuevo.')
    : done === 'gone' ? page(410, 'Ya no hace falta', 'La inmobiliaria quitó este correo de sus avisos.')
      : page(503, 'No se pudo guardar', 'Intenta de nuevo en un momento.')
}
