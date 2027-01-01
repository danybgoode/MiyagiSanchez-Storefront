-- real-estate-agency S1.1 (D1, D2, D6, D7, D14, D15): a real estate agency's site, properties, enquiries, articles and
-- one-time photo links.
--
-- HOW THIS GETS APPLIED: by the orchestrator, one file, BEFORE the pull request merges. NEVER `supabase db push`.
-- Everything here is ADDITIVE: six new tables and one function, nothing existing is touched.
--
-- A property is advertised, never sold through checkout, so it is not a Medusa product (D1). An enquiry carries a
-- person's name, phone and email: service role only, like shop_chat_threads.

CREATE TABLE IF NOT EXISTS public.estate_sites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The shop this agency is. A row here is what MAKES a shop an agency; the slug may change, this id does not.
  shop_id     uuid NOT NULL UNIQUE REFERENCES public.marketplace_shops(id) ON DELETE CASCADE,
  -- Name, phone, registration number, tags, presentation: see lib/estate/site.ts, the one reader.
  settings    jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  -- The secret in the portal feed links (D14). Replacing it turns the old links off.
  feed_token  text NOT NULL UNIQUE CHECK (char_length(feed_token) >= 32),
  -- Where the Mercado Libre enquiry reader got to.
  ml_leads_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.estate_properties (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid NOT NULL REFERENCES public.estate_sites(id) ON DELETE CASCADE,
  -- Short number a buyer can say on the phone: «la 104».
  ref         integer NOT NULL CHECK (ref > 0),
  slug        text NOT NULL CHECK (slug ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$' AND char_length(slug) <= 90),
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'reserved', 'sold', 'archived')),
  is_example  boolean NOT NULL DEFAULT false,
  featured    boolean NOT NULL DEFAULT false,
  -- Everything a person writes about the property: lib/estate/property.ts is the one parser.
  data        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  photos      jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 30),
  -- Where it is advertised: { mercado_libre: { id, permalink, status, at, error } }.
  channels    jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(channels) = 'object'),
  published_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, ref),
  UNIQUE (site_id, slug)
);
CREATE INDEX IF NOT EXISTS estate_properties_site_idx ON public.estate_properties (site_id, status, published_at DESC);

CREATE TABLE IF NOT EXISTS public.estate_leads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid NOT NULL REFERENCES public.estate_sites(id) ON DELETE CASCADE,
  property_id uuid REFERENCES public.estate_properties(id) ON DELETE SET NULL,
  source      text NOT NULL CHECK (source IN ('site', 'whatsapp', 'mercado_libre', 'portal', 'manual')),
  -- The portal's own id, so the same enquiry read twice is one enquiry (D6).
  external_id text CHECK (external_id IS NULL OR char_length(external_id) <= 200),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  phone       text CHECK (phone IS NULL OR char_length(phone) <= 40),
  email       text CHECK (email IS NULL OR char_length(email) <= 254),
  message     text CHECK (message IS NULL OR char_length(message) <= 4000),
  language    text NOT NULL DEFAULT 'es' CHECK (language IN ('es', 'en')),
  stage       text NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'contacted', 'visit', 'negotiating', 'won', 'lost')),
  -- Kept but marked, never refused (D5).
  suspicious  boolean NOT NULL DEFAULT false,
  follow_up_on date,
  -- Page and campaign tags: { page, utm_source, utm_medium, utm_campaign, … }.
  origin      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(origin) = 'object'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, source, external_id)
);
CREATE INDEX IF NOT EXISTS estate_leads_site_idx ON public.estate_leads (site_id, created_at DESC);
CREATE INDEX IF NOT EXISTS estate_leads_property_idx ON public.estate_leads (property_id);
CREATE INDEX IF NOT EXISTS estate_leads_follow_up_idx ON public.estate_leads (follow_up_on) WHERE follow_up_on IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.estate_lead_events (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id    uuid NOT NULL REFERENCES public.estate_leads(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('note', 'stage', 'follow_up', 'message')),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estate_lead_events_lead_idx ON public.estate_lead_events (lead_id, created_at);

CREATE TABLE IF NOT EXISTS public.estate_articles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id     uuid NOT NULL REFERENCES public.estate_sites(id) ON DELETE CASCADE,
  slug        text NOT NULL CHECK (slug ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$' AND char_length(slug) <= 90),
  published   boolean NOT NULL DEFAULT false,
  -- { es: { title, summary, body }, en: { … } }: lib/estate/article.ts is the one parser.
  data        jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  published_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (site_id, slug)
);

-- A one-time link to add photos to ONE property from a phone (D15). Only the hash is stored.
CREATE TABLE IF NOT EXISTS public.estate_photo_links (
  token_hash  text PRIMARY KEY CHECK (char_length(token_hash) = 64),
  property_id uuid NOT NULL REFERENCES public.estate_properties(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estate_photo_links_property_idx ON public.estate_photo_links (property_id);

-- Two photos arriving together must both stay: append inside one statement, and refuse past 30.
CREATE OR REPLACE FUNCTION public.estate_add_photo(p_property uuid, p_photo jsonb)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  UPDATE public.estate_properties
     SET photos = photos || jsonb_build_array(p_photo), updated_at = now()
   WHERE id = p_property AND jsonb_array_length(photos) < 30
  RETURNING jsonb_array_length(photos);
$$;

-- Supabase grants anon and authenticated everything on a new public table by default. Service role only.
ALTER TABLE public.estate_sites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_sites FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_sites TO service_role;
ALTER TABLE public.estate_properties ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_properties FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_properties TO service_role;
ALTER TABLE public.estate_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_leads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_leads TO service_role;
ALTER TABLE public.estate_lead_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_lead_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_lead_events TO service_role;
ALTER TABLE public.estate_articles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_articles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_articles TO service_role;
ALTER TABLE public.estate_photo_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_photo_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_photo_links TO service_role;
REVOKE ALL ON FUNCTION public.estate_add_photo(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.estate_add_photo(uuid, jsonb) TO service_role;
