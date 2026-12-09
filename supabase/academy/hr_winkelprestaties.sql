-- ============================================================
-- HR Dashboard ← Academy: winkelprestaties per winkel per maand (v0.61.0, 08-12-2026)
--
-- LET OP: dit draai je in het ACADEMY-project (Supabase "training", xiyyyminsswiucnluxbf),
-- NIET in "SLA HR Manager". Draai eerst db/migrations/2026-12-08_1800_mystery-guest-per-bezoek.sql (sla-repo).
-- Gebruikt dezelfde sleutel als hr_training_status (tabel hr_koppeling, Netlify ACADEMY_HR_SLEUTEL); er komt GEEN nieuwe sleutel.
--
-- hr_winkelprestaties(p_sleutel, p_maanden) geeft per eigen winkel (geen franchise, geen keuken) per maand:
--   mg        gemiddelde mystery guest (kpi_mg_bezoek), mg_n aantal bezoeken, mg_scores de losse cijfers,
--             mg_onderdelen gemiddelde per onderdeel (binnenkomst, service, product, hygiene, medewerkers, afsluiting) als bekend
--   gg        Google-score (0 = geen reviews -> null), uber, tb (Thuisbezorgd)
--   wc        winkelcheck % (Academy, anders bonussheet), wc_n
--   tr        % verplichte trainingen afgerond aan het einde van de maand (v_completion_per_maand), tr_n
-- Alleen geaggregeerd per winkel; geen persoonsgegevens. Maximaal 24 maanden terug.
-- ============================================================
create or replace function public.hr_winkelprestaties(p_sleutel text, p_maanden int default 12)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_res jsonb;
  v_n int := greatest(1, least(coalesce(p_maanden, 12), 24));
  v_vanaf date := (date_trunc('month', (now() at time zone 'Europe/Amsterdam')) - make_interval(months => v_n - 1))::date;
begin
  if p_sleutel is null or length(p_sleutel) < 32 or not exists (
    select 1 from public.hr_koppeling where sleutel_hash = encode(sha256(convert_to(p_sleutel, 'UTF8')), 'hex')
  ) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  update public.hr_koppeling set laatst_gebruikt = now() where id = 1;

  with loc as (
    select id, code, name from public.locations
     where active and not coalesce(franchise, false) and kind = 'winkel' and kpi_code is not null
  ),
  mnd as (
    select gs::date as maand from generate_series(v_vanaf, date_trunc('month', (now() at time zone 'Europe/Amsterdam'))::date, interval '1 month') gs
  ),
  mg as (
    select location_id, maand,
           round(avg(score), 2) as mg, count(*)::int as mg_n,
           jsonb_agg(jsonb_build_object('datum', bezoekdatum, 'score', score) order by bezoekdatum) as mg_scores,
           jsonb_strip_nulls(jsonb_build_object(
             'binnenkomst', round(avg(binnenkomst), 2), 'service', round(avg(service), 2), 'product', round(avg(product), 2),
             'hygiene', round(avg(hygiene), 2), 'medewerkers', round(avg(medewerkers), 2), 'afsluiting', round(avg(afsluiting), 2))) as mg_onderdelen
      from public.kpi_mg_bezoek
     where maand >= v_vanaf
     group by 1, 2
  ),
  kw as (
    select l.id as location_id, k.maand, nullif(k.gg, 0) as gg, k.uber, k.tb, k.wc, k.wc_n
      from public.kpi_kwaliteit_maand(v_vanaf) k
      join loc l on l.name = k.naam
  ),
  tr as (
    select location_id::bigint as location_id, maand,
           round(100.0 * sum(employees_done) / nullif(sum(employees_total), 0), 1) as tr, sum(employees_total)::int as tr_n
      from public.v_completion_per_maand
     where location_id is not null and maand >= v_vanaf
     group by 1, 2
  )
  select jsonb_build_object(
    'vanaf', v_vanaf,
    'maanden', (select jsonb_agg(to_char(maand, 'YYYY-MM') order by maand) from mnd),
    'winkels', (select jsonb_agg(jsonb_build_object('code', code, 'naam', name) order by name) from loc),
    'rijen', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'code', l.code, 'maand', to_char(m.maand, 'YYYY-MM'),
               'mg', mg.mg, 'mg_n', mg.mg_n, 'mg_scores', mg.mg_scores,
               'mg_onderdelen', case when mg.mg_onderdelen = '{}'::jsonb then null else mg.mg_onderdelen end,
               'gg', kw.gg, 'uber', kw.uber, 'tb', kw.tb, 'wc', kw.wc, 'wc_n', kw.wc_n,
               'tr', tr.tr, 'tr_n', tr.tr_n)) order by l.code, m.maand)
        from loc l cross join mnd m
        left join mg on mg.location_id = l.id and mg.maand = m.maand
        left join kw on kw.location_id = l.id and kw.maand = m.maand
        left join tr on tr.location_id = l.id and tr.maand = m.maand), '[]'::jsonb)
  ) into v_res;
  return v_res;
end $$;

revoke all on function public.hr_winkelprestaties(text, int) from public;
grant execute on function public.hr_winkelprestaties(text, int) to anon, authenticated;

select log_migratie('hr_winkelprestaties', 'HR Dashboard: winkelprestaties per winkel per maand (MG, Google, winkelcheck, training)');
