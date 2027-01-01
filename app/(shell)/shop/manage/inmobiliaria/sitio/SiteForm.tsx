'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { waitingEmails, type SiteSettings } from '@/lib/estate/site'
import { Area, Check, Grid, Input, Section } from '../_components/fields'
import { usePanel } from '../_components/usePanel'
import Areas from './Areas'

export default function SiteForm({ settings: s }: { settings: SiteSettings }) {
  const { run, busy, toast } = usePanel()
  const [areas, setAreas] = useState(s.areas)
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    await run('save_site', { ...Object.fromEntries(f), areas, indexable: f.get('indexable') === 'on' })
  }
  return (
    <form className="grid gap-5" onSubmit={submit}>
      <Section title="Tus datos">
        <Grid>
          <Input label="Nombre de la inmobiliaria" name="name" defaultValue={s.name} maxLength={80} required />
          <Input label="Quién atiende" name="agent" defaultValue={s.agent} maxLength={80} />
          <Input label="Teléfono" name="phone" type="tel" defaultValue={s.phone} />
          <Input label="WhatsApp" name="whatsapp" type="tel" defaultValue={s.whatsapp} />
          <Input label="Correo que se ve en tu sitio" name="email" type="email" defaultValue={s.email} />
          <Input label="Registro estatal o matrícula" name="license" defaultValue={s.license} maxLength={60} hint="Se muestra al pie de tu sitio." />
          <Input label="Dirección de la oficina" name="address" defaultValue={s.address} wide />
          <Input label="Horario" name="hours_es" defaultValue={s.hours.es} placeholder="Lunes a sábado, 9 a 18 h" />
          <Input label="Horario en inglés" name="hours_en" defaultValue={s.hours.en} />
          <Input label="Instagram" name="instagram" defaultValue={s.instagram} />
          <Input label="Facebook" name="facebook" defaultValue={s.facebook} />
        </Grid>
      </Section>
      <Section title="Dónde trabajas">
        <Grid><Input label="Cómo llamas a tu región" name="region_es" defaultValue={s.region.es} maxLength={60} placeholder="Guadalajara y Chapala" hint="Sale en el título de tu sitio: «Propiedades en venta en…»" /><Input label="Tu región en inglés" name="region_en" defaultValue={s.region.en} maxLength={60} /></Grid>
        <Areas areas={areas} onChange={setAreas} />
      </Section>
      <Section title="Quién eres" lead="Lo que se lee en «Nosotros». Cuenta quién atiende y cómo trabajas.">
        <Area label="En español" name="about_es" defaultValue={s.about.es} rows={6} /><Area label="En inglés" name="about_en" defaultValue={s.about.en} rows={4} />
      </Section>
      <Section title="Avisos"><Input label="Correos que reciben cada contacto nuevo" name="lead_emails" defaultValue={s.lead_emails.join(', ')} hint="Separados por comas, hasta 5. Cada uno recibe un correo para confirmar; mientras tanto, los contactos llegan al correo de tu cuenta." />{waitingEmails(s).length > 0 && <p className="text-sm"><span>Falta que confirmen:</span> {waitingEmails(s).join(', ')}</p>}</Section>
      <Section title="Google y Meta" lead="Estos códigos te los da quien lleva tu publicidad.">
        <Grid>
          <Input label="Google Analytics" name="ga4_id" defaultValue={s.ga4_id} placeholder="G-XXXXXXXXXX" /><Input label="Pixel de Meta" name="meta_pixel_id" defaultValue={s.meta_pixel_id} />
          <Input label="Google Ads" name="google_ads_id" defaultValue={s.google_ads_id} placeholder="AW-000000000" /><Input label="Etiqueta de conversión de Google Ads" name="google_ads_label" defaultValue={s.google_ads_label} />
          <Input label="Verificación de Google" name="google_verification" defaultValue={s.google_verification} /><Input label="Verificación de dominio de Meta" name="meta_verification" defaultValue={s.meta_verification} />
        </Grid>
        <Check label="Permitir que Google muestre mi sitio en sus resultados." name="indexable" defaultChecked={s.indexable} />
      </Section>
      <div className="sticky bottom-20 z-10 flex md:bottom-4"><Button variant="primary" size="lg" type="submit" loading={busy === 'save_site'}>Guardar cambios</Button></div>
      {toast}
    </form>
  )
}
