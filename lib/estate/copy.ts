/** The site's own words, both languages side by side, so a sentence cannot be changed in one and forgotten in the other. */
import type { Lang } from './catalog'

const es = {
  nav: { properties: 'Propiedades', buying: 'Cómo comprar', articles: 'Artículos', about: 'Nosotros', contact: 'Contacto' },
  menu: 'Menú', close: 'Cerrar', skip: 'Ir al contenido', other: 'English', otherShort: 'EN',
  write: 'Escríbenos', whatsapp: 'WhatsApp', call: 'Llamar', email: 'Correo',
  waGeneral: (name: string) => `Hola, vi el sitio de ${name} y quiero información.`,
  waProperty: (title: string, url: string) => `Hola, me interesa «${title}». ${url}`,
  home: {
    title: (region: string) => `Propiedades en venta en ${region}`,
    lead: 'Casas, departamentos y terrenos. Dinos qué buscas y te ayudamos a encontrarlo.',
    see: 'Ver propiedades', ask: 'Cuéntanos qué buscas',
    areas: 'Elige dónde quieres vivir', soon: 'Muy pronto',
    latest: 'En venta ahora', all: 'Ver todas', how: 'Así te ayudamos a comprar',
    steps: [
      ['Nos cuentas qué buscas', 'Zona, presupuesto y para qué la quieres: vivir, vacacionar o rentar.'],
      ['Visitas solo lo que te conviene', 'En persona o por videollamada, si todavía no estás en la ciudad.'],
      ['Se revisan los papeles', 'Pide ver escrituras, adeudos y permisos antes de entregar un peso.'],
      ['Firmas ante notario', 'La escritura es lo que deja la propiedad a tu nombre.'],
    ],
    howMore: 'Lee cómo se compra, paso a paso',
  },
  list: {
    title: 'Propiedades en venta', intro: 'Precios en pesos mexicanos.', zone: 'Zona', kind: 'Tipo', beds: 'Recámaras', price: 'Precio máximo',
    any: 'Cualquiera', anyZone: 'Todas', anyKind: 'Todo', orMore: 'o más', upTo: 'Hasta', million: 'millones', clear: 'Quitar filtros',
    count: (n: number) => (n === 1 ? '1 propiedad' : `${n} propiedades`),
    none: 'No tenemos nada así por ahora', noneLead: 'Dinos qué buscas y te avisamos en cuanto llegue algo parecido.', empty: 'Muy pronto publicaremos aquí las primeras propiedades.',
  },
  card: { reserved: 'Apartada', sold: 'Vendida', example: 'Ejemplo', presale: 'Preventa', photo: 'Foto de', from: 'Desde' },
  prop: {
    back: 'Todas las propiedades', ref: 'Propiedad', photos: (n: number) => `Ver las ${n} fotos`, next: 'Foto siguiente', prev: 'Foto anterior',
    about: 'La propiedad', facts: 'Los datos', amenities: 'Lo que tiene', plans: 'Planos', video: 'Video', tour: 'Recorrido 360', where: 'Dónde está',
    approx: 'La ubicación es aproximada. Te damos la dirección exacta cuando agendes tu visita.', map: 'Abrir en Google Maps', ask: 'Pide informes o agenda tu visita', similar: 'También te puede interesar',
    zoneMore: (z: string) => `Más en ${z}`, rows: { kind: 'Tipo', built: 'Construcción', land: 'Terreno', beds: 'Recámaras', baths: 'Baños', half: 'Medios baños', parking: 'Estacionamientos', floor: 'Piso', year: 'Año de construcción', fee: 'Mantenimiento al mes', furnished: 'Muebles', delivery: 'Entrega', ownership: 'Cómo la compras', ref: 'Número' },
    ready: 'Inmediata', presale: 'Preventa', on: 'Entrega en', priceNote: 'El precio no incluye impuestos, avalúo ni gastos de notario. Te damos el cálculo por escrito antes de que decidas.',
    usdNote: 'El precio en dólares es una referencia. La operación se cierra en pesos mexicanos.',
    exampleNote: 'Esta propiedad es un ejemplo para mostrar cómo se verá el sitio. No está en venta.', soldNote: 'Esta propiedad ya se vendió.', reservedNote: 'Esta propiedad está apartada. Escríbenos si quieres que te avisemos en caso de que se libere.',
    share: 'Compartir', copied: 'Enlace copiado',
  },
  form: {
    title: 'Escríbenos', name: 'Nombre', phone: 'Teléfono o WhatsApp', email: 'Correo', message: 'Mensaje', optional: 'opcional',
    hint: 'Con tu teléfono o tu correo es suficiente.', messageAbout: (t: string) => `Me interesa «${t}». Quiero más información.`, messagePlaceholder: 'Zona, presupuesto, recámaras…',
    send: 'Enviar', sending: 'Enviando…', privacy: 'Usamos tus datos solo para responderte.', privacyLink: 'Aviso de privacidad',
    errors: { name: 'Escribe tu nombre.', contact: 'Deja un teléfono o un correo para poder responderte.', email: 'Revisa tu correo: parece que le falta algo.', wait: 'Ya recibimos varios mensajes tuyos. Intenta de nuevo en una hora.', fail: 'No se pudo enviar. Intenta otra vez o escríbenos por WhatsApp.' },
  },
  thanks: { title: 'Recibimos tu mensaje', lead: 'Te respondemos lo antes posible, por el medio que nos dejaste.', more: 'Seguir viendo propiedades', faster: '¿Te urge? Escríbenos por WhatsApp.' },
  about: { title: 'Nosotros', license: 'Registro estatal', ctaTitle: '¿Buscas una propiedad?', fallback: (n: string, region: string) => `${n} es una inmobiliaria que vende propiedades en ${region}.\n\nEscríbenos qué buscas, en qué zona y con qué presupuesto, y te decimos qué hay.` },
  contact: { title: 'Contacto', lead: 'Cuéntanos qué buscas, o si quieres vender tu propiedad.', hours: 'Horario', address: 'Oficina', follow: 'Síguenos' },
  articles: { title: 'Artículos', lead: 'Lo que conviene saber antes de comprar.', empty: 'Muy pronto publicaremos aquí el primer artículo.', read: 'Leer', back: 'Todos los artículos' },
  paused: { title: 'Este sitio está en pausa', lead: 'Vuelve más tarde.' },
  missing: { title: 'Esta página no existe', lead: 'Puede que la propiedad ya no esté en venta o que el enlace esté incompleto.' },
  foot: { made: 'Sitio hecho con', privacy: 'Aviso de privacidad', license: 'Registro estatal', osm: 'Mapa: © colaboradores de OpenStreetMap', photos: 'Fotos de la costa:', legal: 'Las propiedades pueden venderse o cambiar de precio sin previo aviso.' },
  buying: {
    title: 'Cómo comprar una propiedad en México', lead: 'Comprar es seguro si se hace en orden. Este es el camino completo, seas mexicano o extranjero.',
    sections: [
      ['Antes de ofrecer', ['Pide el número de folio de la propiedad en el Registro Público y confirma quién es el dueño y si tiene adeudos o hipotecas.', 'Revisa que estén pagados el predial, el agua y el mantenimiento.', 'Si es un terreno, confirma que sea propiedad privada. La tierra ejidal no se puede escriturar como una casa normal, y nosotros no la ofrecemos.']],
      ['La oferta y el contrato', ['Ofreces por escrito: precio, forma de pago y fechas.', 'Si el dueño acepta, se firma un contrato de promesa de compraventa y se entrega un anticipo. El contrato dice qué pasa con ese dinero si alguna de las partes no cumple.']],
      ['La firma ante notario', ['En México la compra se cierra ante un notario público, que revisa los documentos, calcula los impuestos e inscribe la escritura.', 'Quien compra suele pagar el impuesto de adquisición, el avalúo, los derechos de registro y los honorarios del notario. El total cambia según el municipio y el precio: pide el cálculo por escrito desde el principio.']],
      ['Si eres extranjero', ['La Constitución no permite que una persona extranjera tenga a su nombre directo una vivienda a menos de 50 kilómetros de la playa o de 100 kilómetros de la frontera. Ahí se compra con un fideicomiso: un banco mexicano guarda el título y tú eres quien usa, renta, vende o hereda la propiedad.', 'El fideicomiso dura hasta 50 años y se puede renovar. Tiene un costo de apertura y una cuota anual que cobra el banco.', 'No necesitas ser residente en México para comprar.']],
      ['Si es preventa', ['Pide la licencia de construcción, el régimen de condominio y el historial de quien construye.', 'Revisa en el contrato la fecha de entrega, qué incluye el precio y qué pasa si hay retraso.']],
    ] as Array<[string, string[]]>,
    note: 'Esta guía es informativa. Confirma tu caso con un notario o un abogado antes de firmar.', cta: '¿Tienes dudas sobre tu caso?',
  },
  privacy: {
    title: 'Aviso de privacidad',
    sections: (name: string, contact: string): Array<[string, string]> => [
      ['Quién cuida tus datos', `${name} es responsable de los datos personales que nos das en este sitio, por WhatsApp, por teléfono o en persona.`],
      ['Qué datos pedimos', 'Tu nombre, tu teléfono o correo, lo que nos escribes y la propiedad que te interesa. También guardamos desde qué página o anuncio llegaste. No pedimos datos sensibles.'],
      ['Para qué los usamos', 'Para responderte, mostrarte propiedades, agendar visitas y dar seguimiento a tu compra. No vendemos tus datos.'],
      ['Con quién se comparten', 'Solo con quien haga falta para tu compra, como el notario o el banco, y siempre avisándote antes. Usamos proveedores de tecnología que guardan la información por encargo nuestro.'],
      ['Medición y anuncios', 'El sitio puede usar Google Analytics, Google Ads y Meta para saber qué páginas se visitan y qué anuncios funcionan. Puedes impedirlo bloqueando las cookies en tu navegador.'],
      ['Tus derechos', `Puedes pedirnos ver, corregir o borrar tus datos, u oponerte a que los usemos. ${contact ? `Escríbenos a ${contact} y te respondemos en un máximo de 20 días hábiles.` : 'Escríbenos desde la página de contacto y te respondemos en un máximo de 20 días hábiles.'}`],
      ['Cambios', 'Si cambiamos este aviso, publicaremos aquí la nueva versión con su fecha.'],
    ],
    updated: 'Última actualización: 1 de enero de 2027',
  },
}
export type SiteCopy = typeof es

const en: SiteCopy = {
  nav: { properties: 'Properties', buying: 'How to buy', articles: 'Articles', about: 'About', contact: 'Contact' },
  menu: 'Menu', close: 'Close', skip: 'Skip to content', other: 'Español', otherShort: 'ES',
  write: 'Write to us', whatsapp: 'WhatsApp', call: 'Call', email: 'Email',
  waGeneral: (name) => `Hi, I saw the ${name} website and would like some information.`,
  waProperty: (title, url) => `Hi, I'm interested in "${title}". ${url}`,
  home: {
    title: (region) => `Homes for sale in ${region}`,
    lead: 'Houses, condos and land. Tell us what you want and we will help you find it.',
    see: 'See properties', ask: 'Tell us what you want',
    areas: 'Choose where you want to live', soon: 'Coming soon',
    latest: 'For sale now', all: 'See all', how: 'How we help you buy',
    steps: [
      ['You tell us what you want', 'The area, the budget, and whether it is to live in, to visit or to rent out.'],
      ['You only see what fits', 'In person, or by video call if you are not in the city yet.'],
      ['The paperwork gets checked', 'Ask to see the title, debts and permits before you hand over any money.'],
      ['You sign before a notary', 'The notarized deed is what puts the property in your name.'],
    ],
    howMore: 'Read how buying works, step by step',
  },
  list: {
    title: 'Properties for sale', intro: 'Prices in Mexican pesos.', zone: 'Area', kind: 'Type', beds: 'Bedrooms', price: 'Maximum price',
    any: 'Any', anyZone: 'All of them', anyKind: 'Everything', orMore: 'or more', upTo: 'Up to', million: 'million', clear: 'Clear filters',
    count: (n) => (n === 1 ? '1 property' : `${n} properties`),
    none: 'We have nothing like that right now', noneLead: 'Tell us what you want and we will write as soon as something close comes up.', empty: 'The first properties will be here very soon.',
  },
  card: { reserved: 'Reserved', sold: 'Sold', example: 'Sample', presale: 'Pre-construction', photo: 'Photo of', from: 'From' },
  prop: {
    back: 'All properties', ref: 'Property', photos: (n) => `See all ${n} photos`, next: 'Next photo', prev: 'Previous photo',
    about: 'The property', facts: 'The facts', amenities: 'What it has', plans: 'Floor plans', video: 'Video', tour: '360 tour', where: 'Where it is',
    approx: 'The location is approximate. We give you the exact address when you book a viewing.', map: 'Open in Google Maps', ask: 'Ask about it or book a viewing', similar: 'You may also like',
    zoneMore: (z) => `More in ${z}`, rows: { kind: 'Type', built: 'Built area', land: 'Lot', beds: 'Bedrooms', baths: 'Bathrooms', half: 'Half baths', parking: 'Parking spaces', floor: 'Floor', year: 'Year built', fee: 'Monthly maintenance', furnished: 'Furniture', delivery: 'Delivery', ownership: 'How you own it', ref: 'Number' },
    ready: 'Ready now', presale: 'Pre-construction', on: 'Delivery in', priceNote: 'The price does not include taxes, appraisal or notary costs. We give you the full calculation in writing before you decide.',
    usdNote: 'The dollar price is a reference. The sale closes in Mexican pesos.',
    exampleNote: 'This property is a sample that shows how the site will look. It is not for sale.', soldNote: 'This property has been sold.', reservedNote: 'This property is reserved. Write to us if you want to hear about it should it become available again.',
    share: 'Share', copied: 'Link copied',
  },
  form: {
    title: 'Write to us', name: 'Name', phone: 'Phone or WhatsApp', email: 'Email', message: 'Message', optional: 'optional',
    hint: 'Your phone or your email is enough.', messageAbout: (t) => `I'm interested in "${t}". Please send me more information.`, messagePlaceholder: 'Area, budget, bedrooms…',
    send: 'Send', sending: 'Sending…', privacy: 'We only use your details to reply to you.', privacyLink: 'Privacy notice',
    errors: { name: 'Write your name.', contact: 'Leave a phone number or an email so we can reply.', email: 'Check your email: something seems to be missing.', wait: 'We already have several messages from you. Try again in an hour.', fail: 'It could not be sent. Try again or write to us on WhatsApp.' },
  },
  thanks: { title: 'We got your message', lead: 'We will reply as soon as we can, by phone or email, whichever you left.', more: 'Keep looking at properties', faster: 'In a hurry? Write to us on WhatsApp.' },
  about: { title: 'About us', license: 'State registration', ctaTitle: 'Looking for a property?', fallback: (n, region) => `${n} is a real estate agency that sells property in ${region}.\n\nTell us what you are looking for, where and your budget, and we will tell you what is available.` },
  contact: { title: 'Contact', lead: 'Tell us what you are looking for, or if you want to sell your property.', hours: 'Hours', address: 'Office', follow: 'Follow us' },
  articles: { title: 'Articles', lead: 'What is worth knowing before you buy.', empty: 'The first article will be here very soon.', read: 'Read', back: 'All articles' },
  paused: { title: 'This site is paused', lead: 'Please come back later.' },
  missing: { title: 'This page does not exist', lead: 'The property may no longer be for sale, or the link may be incomplete.' },
  foot: { made: 'Site made with', privacy: 'Privacy notice', license: 'State registration', osm: 'Map: © OpenStreetMap contributors', photos: 'Coast photos:', legal: 'Properties may be sold or change price without notice. If the Spanish and English texts differ, the Spanish one applies.' },
  buying: {
    title: 'How to buy property in Mexico', lead: 'Buying is safe when it is done in order. This is the whole path, for Mexican and foreign buyers.',
    sections: [
      ['Before you make an offer', ['Ask for the property’s number in the Public Registry and confirm who owns it and whether it carries debts or a mortgage.', 'Check that property tax, water and maintenance are paid.', 'If it is land, confirm that it is private property. Communal land (ejido) cannot be deeded like a normal home, and we do not offer it.']],
      ['The offer and the contract', ['You make a written offer: price, form of payment and dates.', 'If the owner accepts, both sides sign a promise of sale and you pay a deposit. The contract says what happens to that money if either side does not deliver.']],
      ['Signing before the notary', ['In Mexico a sale closes before a notario público, a senior lawyer who checks the documents, works out the taxes and registers the deed.', 'The buyer usually pays the acquisition tax, the appraisal, the registration fees and the notary. The total depends on the municipality and the price: ask for it in writing from the start.']],
      ['If you are not Mexican', ['The Constitution does not let a foreign person hold direct title to a home within 50 kilometres of the beach or 100 kilometres of a border. There you buy through a bank trust (fideicomiso): a Mexican bank holds the title, and you are the one who uses, rents out, sells or leaves the property to your heirs.', 'The trust lasts up to 50 years and can be renewed. The bank charges a set-up cost and a yearly fee.', 'You do not need to be a resident of Mexico to buy.']],
      ['If it is pre-construction', ['Ask for the building permit, the condominium regime and the developer’s track record.', 'Check the delivery date in the contract, what the price includes and what happens if there is a delay.']],
    ],
    note: 'This guide is for information. Confirm your own case with a notary or a lawyer before you sign.', cta: 'Questions about your case?',
  },
  privacy: {
    title: 'Privacy notice',
    sections: (name, contact) => [
      ['Who looks after your details', `${name} is responsible for the personal details you give us on this site, on WhatsApp, by phone or in person.`],
      ['What we ask for', 'Your name, your phone or email, what you write to us and the property you are interested in. We also keep which page or ad you came from. We do not ask for sensitive data.'],
      ['What we use them for', 'To reply to you, show you properties, book viewings and follow up on your purchase. We do not sell your details.'],
      ['Who we share them with', 'Only with the people your purchase needs, such as the notary or the bank, and we always tell you first. We use technology providers that store the information on our behalf.'],
      ['Measurement and ads', 'The site may use Google Analytics, Google Ads and Meta to learn which pages are visited and which ads work. You can prevent it by blocking cookies in your browser.'],
      ['Your rights', `You can ask us to show, correct or delete your details, or object to our using them. ${contact ? `Write to ${contact} and we will answer within 20 business days.` : 'Write to us from the contact page and we will answer within 20 business days.'}`],
      ['Changes', 'If we change this notice, the new version will be published here with its date.'],
    ],
    updated: 'Last updated: 1 January 2027',
  },
}
export const SITE_COPY: Record<Lang, SiteCopy> = { es, en }

/** Who took the coast photos, as their licences ask. */
export const PHOTO_CREDITS = [
  { by: 'dronepicr', license: 'CC BY 2.0', href: 'https://creativecommons.org/licenses/by/2.0/' },
  { by: 'Giorgio Galeotti', license: 'CC BY 4.0', href: 'https://creativecommons.org/licenses/by/4.0/' },
  { by: 'Manuel Canela', license: 'CC BY 2.0', href: 'https://creativecommons.org/licenses/by/2.0/' },
  { by: 'Андрей Бобровский', license: 'CC BY 3.0', href: 'https://creativecommons.org/licenses/by/3.0/' },
] as const
