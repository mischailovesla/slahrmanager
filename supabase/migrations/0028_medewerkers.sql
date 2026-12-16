-- v0.65.0 (16-12-2026): eerste stap naar een eigen medewerkerregister + onboarding-wizard met ID-kopie.
-- Zie projectdoc claude/onboarding-contracten-roosterkoppeling.md.
--   hr_medewerkers : één record per nieuwe medewerker (aanmaken door HR, status, aanbod, ID-kopie)
--   bucket hr-identiteit : AFGESCHERMDE privé-opslag voor ID-kopieën (apart van hr-documenten, gaat nooit mee naar salaris)
-- Bestaande tabellen en routes blijven ongemoeid (loonheffing, indienstformulier, uploads).

create table if not exists hr_medewerkers (
  id uuid primary key default gen_random_uuid(),
  shiftbase_id text,                          -- koppeling tijdens de overgang (later gevuld)
  personeelsnr text,
  voornaam text not null default '',
  tussenvoegsel text not null default '',
  achternaam text not null default '',
  email text not null,
  taal text not null default 'NL' check (taal in ('NL','EN')),
  winkel_code text not null,                  -- code uit config.WINKEL_BV_MAP (CB, WS, ... HO)
  aanbod jsonb not null default '{}'::jsonb,  -- {functie, startdatum, vorm, duur, einddatum, uren} — door HR bepaald
  status text not null default 'uitgenodigd'
    check (status in ('uitgenodigd','gegevens_binnen','gecontroleerd','contract_verstuurd','getekend','klaar_voor_rooster','actief','uit_dienst','ingetrokken')),
  -- identiteitsbewijs (alleen type/geldigheid in de database; BSN en documentnummer staan alleen in de kopie)
  id_type text check (id_type in ('kaart','paspoort')),
  id_geldig_tot date,
  id_bestanden jsonb not null default '[]'::jsonb,   -- [{key,pad,naam_orig,bytes,mime}] in bucket hr-identiteit
  id_ontvangen_op timestamptz,
  id_gecontroleerd_op timestamptz,
  id_gecontroleerd_door text,
  id_origineel_gezien_op timestamptz,
  id_origineel_gezien_door text,
  -- uitnodiging en voortgang
  uitgenodigd_op timestamptz,
  laatste_herinnering timestamptz,
  aantal_herinneringen int not null default 0,
  gegevens_binnen_op timestamptz,
  loonheffing_rij bigint,                     -- rij in hr_loonheffing (zodat dossier en taken blijven werken)
  ingetrokken_op timestamptz,
  ingetrokken_door text,
  ingetrokken_reden text,
  aangemaakt_door text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- één lopend record per e-mailadres (herintreders kunnen opnieuw, zodra het oude record is afgesloten)
create unique index if not exists hr_medewerkers_email_lopend on hr_medewerkers (lower(email)) where status not in ('ingetrokken','uit_dienst');
create index if not exists hr_medewerkers_status on hr_medewerkers (status);
create index if not exists hr_medewerkers_shiftbase on hr_medewerkers (shiftbase_id);
alter table hr_medewerkers enable row level security;
-- geen policies: alleen de service role (de Netlify Functions) leest en schrijft

-- Privé bucket voor ID-kopieën. Uploads via getekende upload-URL, lezen alleen via korte getekende links (120 s) door HR.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hr-identiteit', 'hr-identiteit', false, 15728640, array['application/pdf','image/jpeg','image/png','image/heic','image/heif','image/webp'])
on conflict (id) do nothing;
