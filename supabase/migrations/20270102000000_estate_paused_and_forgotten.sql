-- real-estate-agency: two facts the agency's site has to remember.
--
-- HOW THIS GETS APPLIED: by the orchestrator, one file, BEFORE the pull request merges. NEVER `supabase db push`. ADDITIVE.

-- The last answer the commerce engine gave about whether the shop behind the site is paused. Used only while the engine
-- cannot be asked, so a restart neither takes a site down nor puts a paused one back up.
ALTER TABLE public.estate_sites ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;

-- A contact erased at the person's request must not come back the next morning, when the portal is read again. Only the
-- portal's own id is kept: no name, phone or message.
CREATE TABLE IF NOT EXISTS public.estate_forgotten_leads (
  site_id     uuid NOT NULL REFERENCES public.estate_sites(id) ON DELETE CASCADE,
  source      text NOT NULL,
  external_id text NOT NULL CHECK (char_length(external_id) <= 200),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (site_id, source, external_id)
);
ALTER TABLE public.estate_forgotten_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.estate_forgotten_leads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estate_forgotten_leads TO service_role;
