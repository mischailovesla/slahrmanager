-- ============================================================
-- Academy: mystery guest per bezoek (opnieuw opgebouwd 09-12-2026)
--
-- LET OP: dit draai je in het ACADEMY-project (Supabase "training", xiyyyminsswiucnluxbf),
-- NIET in "SLA HR Manager" en niet in het SLA-project. Draai dit VOOR supabase/academy/hr_winkelprestaties.sql.
--
-- Dit bestand is een reconstructie: het origineel van 08-12-2026 is kwijt. Het levert wat hr_winkelprestaties verwacht:
-- public.kpi_mg_bezoek met kolommen location_id, maand, bezoekdatum, score, binnenkomst, service, product, hygiene,
-- medewerkers, afsluiting (alle cijfers 0-10; de onderdelen mogen leeg zijn).
--
--   mg_bezoek       tabel, één rij per mystery guest-bezoek (hier voer je nieuwe bezoeken in; vanaf januari 2 per maand)
--   kpi_mg_bezoek   view: alle bezoeken uit mg_bezoek, plus voor elke winkel-maand zonder bezoek het maandcijfer
--                   uit kpi_kwaliteit (bron 'mg', bonussheet) als één bezoek op de 1e van de maand. Daardoor blijft de
--                   geschiedenis zichtbaar (mg_n = 1 voor die maanden, dus "te weinig gegevens" in het dashboard).
--
-- kpi_kwaliteit en kpi_kwaliteit_maand blijven ongewijzigd: het KPI-dashboard rekent dus nog met het maandcijfer.
-- Toegang: alleen is_beheer(), zoals kpi_kwaliteit. hr_winkelprestaties is security definer en leest de view wel.
-- Veilig opnieuw te draaien.
-- ============================================================

create table if not exists public.mg_bezoek (
  id           bigint generated always as identity primary key,
  location_id  bigint not null references public.locations(id),
  bezoekdatum  date   not null,
  score        numeric(4,2) not null check (score between 0 and 10),
  binnenkomst  numeric(4,2) check (binnenkomst between 0 and 10),
  service      numeric(4,2) check (service between 0 and 10),
  product      numeric(4,2) check (product between 0 and 10),
  hygiene      numeric(4,2) check (hygiene between 0 and 10),
  medewerkers  numeric(4,2) check (medewerkers between 0 and 10),
  afsluiting   numeric(4,2) check (afsluiting between 0 and 10),
  opmerking    text,
  updated_at   timestamptz not null default now(),
  updated_by   text
);

comment on table public.mg_bezoek is 'Mystery guest: één rij per bezoek met eindcijfer (0-10) en optioneel de zes onderdelen. Bron voor kpi_mg_bezoek (HR Dashboard, Winkelprestaties). Geen persoonsgegevens.';

create index if not exists mg_bezoek_winkel_datum on public.mg_bezoek (location_id, bezoekdatum);

alter table public.mg_bezoek enable row level security;

drop policy if exists mg_bezoek_beheer on public.mg_bezoek;
create policy mg_bezoek_beheer on public.mg_bezoek for all to authenticated
  using ((select is_beheer())) with check ((select is_beheer()));

revoke all on public.mg_bezoek from public, anon;
grant select, insert, update, delete on public.mg_bezoek to authenticated;

create or replace view public.kpi_mg_bezoek with (security_invoker = true) as
  select b.location_id,
         date_trunc('month', b.bezoekdatum)::date as maand,
         b.bezoekdatum,
         b.score,
         b.binnenkomst, b.service, b.product, b.hygiene, b.medewerkers, b.afsluiting
    from public.mg_bezoek b
  union all
  select k.location_id,
         k.maand,
         k.maand as bezoekdatum,
         k.score::numeric(4,2),
         null::numeric(4,2), null::numeric(4,2), null::numeric(4,2),
         null::numeric(4,2), null::numeric(4,2), null::numeric(4,2)
    from public.kpi_kwaliteit k
   where k.bron = 'mg' and k.score is not null
     and not exists (
       select 1 from public.mg_bezoek b
        where b.location_id = k.location_id
          and date_trunc('month', b.bezoekdatum)::date = k.maand);

comment on view public.kpi_mg_bezoek is 'Alle mystery guest-bezoeken: mg_bezoek, aangevuld met het maandcijfer uit kpi_kwaliteit (bron mg) voor maanden zonder losse bezoeken.';

revoke all on public.kpi_mg_bezoek from public, anon;
grant select on public.kpi_mg_bezoek to authenticated;

select log_migratie('2026-12-08_1800_mystery-guest-per-bezoek', 'Mystery guest per bezoek: tabel mg_bezoek + view kpi_mg_bezoek (reconstructie 09-12-2026)');
