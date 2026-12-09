-- ============================================================
-- HR Dashboard ← SLA-project: loonkosten, productiviteit en verzuim per winkel per maand (v0.61.0, 08-12-2026)
--
-- LET OP: dit draai je in het SLA-project (Supabase "SLA", ecwtolkxixlnrtbjtyzk — waar omzet_dag en shift_hourly staan),
-- NIET in "SLA HR Manager" en niet in Academy. Het HR Dashboard leest dit server-side met OMZET_SUPABASE_URL/OMZET_SUPABASE_KEY
-- (al ingesteld voor de fooiverdeling). Alleen service_role mag de functie uitvoeren.
--
-- hr_winkel_maand(p_maanden) geeft per eigen winkel (HR-winkelcode, zoals in kpi_maand_live) per kalendermaand:
--   omzet          netto omzet ex btw (omzet_dag_totaal) over de dagen met urendata
--   lk_eur         loonkosten incl. werkgeverslasten (shift_hourly, geklokt; anders rooster) — zelfde definitie als het KPI-dashboard
--   uren           gewerkte uren (geklokt; anders rooster)
--   lk_pct         lk_eur / omzet * 100
--   omzet_uur      omzet per gewerkt uur
--   eur_uur        gemiddelde loonkosten per gewerkt uur
--   lk_dagen       aantal dagen met urendata (shift_hourly loopt vanaf 17-08-2026)
--   ziek_meld      nieuwe ziekmeldingen in de maand (afwezigheid soort ziek, Approved)
--   ziek_mensen    verschillende medewerkers met een ziekmelding in de maand
--   ziek_dagen     kalenderdagen ziek in de maand
--   lang_mensen    medewerkers met een ziekmelding die > 28 dagen loopt (langdurig; apart, telt niet als "vaak ziek")
--   uitval_uren    geroosterde uren die door ziekte uitvielen (rooster_opname van vóór de dag; vanaf 10-10-2026)
--   uitval_eur     uitval_uren × eur_uur van die winkel in die maand (schatting van de loondoorbetaling, excl. vervanging)
-- Ziekte zit NIET in lk_eur: een ziekgemelde dienst verdwijnt uit Shiftbase. Geen namen of medewerker-id's in de uitvoer.
-- ============================================================
create or replace function public.hr_winkel_maand(p_maanden int default 12)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
with par as (
  select (date_trunc('month', (now() at time zone 'Europe/Amsterdam')) - make_interval(months => greatest(1, least(coalesce(p_maanden, 12), 24)) - 1))::date as vanaf,
         (now() at time zone 'Europe/Amsterdam')::date as vandaag
),
map(code, vm) as (values
  ('ZA','Zuidas'), ('AW','Amstelveenseweg'), ('HD','Haarlemmerdijk'), ('HC','Hoog Catharijne'), ('VS','Voorstraat'),
  ('WS','Westerstraat'), ('MW','Middenweg'), ('CB','Ceintuurbaan'), ('AD','Admiraal de Ruijterweg'), ('US','Utrechtsestraat'), ('KP','Den Haag')
),
lk as (
  select m.code, s.work_date as datum,
         case when sum(s.coc_klok) > 0 then sum(s.coc_klok) else sum(s.coc_rooster) end as eur,
         case when sum(s.uren_klok) > 0 then sum(s.uren_klok) else sum(s.uren_rooster) end as uren
    from shift_hourly s join map m on m.vm = s.store, par
   where s.work_date >= par.vanaf and s.work_date < par.vandaag
   group by 1, 2
),
om as (
  select m.code, o.datum, o.netto from omzet_dag_totaal o join map m on m.vm = o.winkel, par
   where o.datum >= par.vanaf and o.datum < par.vandaag
),
fin as (
  select lk.code, date_trunc('month', lk.datum)::date as maand,
         sum(om.netto) as omzet, sum(lk.eur) as lk_eur, sum(lk.uren) as uren, count(*)::int as lk_dagen
    from lk left join om on om.code = lk.code and om.datum = lk.datum
   group by 1, 2
),
z as (
  select m.code, a.medewerker_ref, a.van, coalesce(a.tot, a.van) as tot
    from afwezigheid a join map m on m.vm = a.winkel, par
   where a.soort = 'ziek' and a.status = 'Approved' and coalesce(a.tot, a.van) >= par.vanaf
),
zmeld as (
  select code, date_trunc('month', van)::date as maand, count(*)::int as ziek_meld, count(distinct medewerker_ref)::int as ziek_mensen
    from z, par where van >= par.vanaf group by 1, 2
),
zdag as (
  select z.code, date_trunc('month', d)::date as maand, count(*)::int as ziek_dagen,
         count(distinct z.medewerker_ref) filter (where z.tot - z.van >= 28)::int as lang_mensen
    from z cross join generate_series(z.van, z.tot, interval '1 day') d, par
   where d >= par.vanaf and d < par.vandaag + 1
   group by 1, 2
),
uitval as (
  select x.code, date_trunc('month', x.datum)::date as maand, round(sum(x.uren), 1) as uitval_uren
    from (
      select distinct on (ro.medewerker_ref, ro.datum, ro.start) m.code, ro.datum, ro.uren
        from z
        join rooster_opname ro on ro.medewerker_ref = z.medewerker_ref and ro.datum between z.van and z.tot and ro.opgenomen_op < ro.datum
        join map m on m.vm = ro.winkel
       order by ro.medewerker_ref, ro.datum, ro.start, ro.opgenomen_op desc
    ) x, par
   where x.datum >= par.vanaf
   group by 1, 2
),
sleutels as (
  select code, maand from fin union select code, maand from zmeld union select code, maand from zdag union select code, maand from uitval
)
select jsonb_build_object(
  'vanaf', (select vanaf from par),
  'urendata_vanaf', (select min(work_date) from shift_hourly),
  'uitval_vanaf', (select min(datum) from rooster_opname),
  'rijen', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
     'code', s.code, 'maand', to_char(s.maand, 'YYYY-MM'),
     'omzet', round(f.omzet), 'lk_eur', round(f.lk_eur), 'uren', round(f.uren),
     'lk_pct', round(100 * f.lk_eur / nullif(f.omzet, 0), 1),
     'omzet_uur', round(f.omzet / nullif(f.uren, 0), 1),
     'eur_uur', round(f.lk_eur / nullif(f.uren, 0), 2),
     'lk_dagen', f.lk_dagen,
     'ziek_meld', coalesce(zm.ziek_meld, 0), 'ziek_mensen', coalesce(zm.ziek_mensen, 0),
     'ziek_dagen', coalesce(zd.ziek_dagen, 0), 'lang_mensen', coalesce(zd.lang_mensen, 0),
     'uitval_uren', u.uitval_uren,
     'uitval_eur', round(u.uitval_uren * (f.lk_eur / nullif(f.uren, 0)))
  )) order by s.code, s.maand), '[]'::jsonb)
)
from sleutels s
left join fin f on f.code = s.code and f.maand = s.maand
left join zmeld zm on zm.code = s.code and zm.maand = s.maand
left join zdag zd on zd.code = s.code and zd.maand = s.maand
left join uitval u on u.code = s.code and u.maand = s.maand;
$$;

revoke all on function public.hr_winkel_maand(int) from public, anon, authenticated;
grant execute on function public.hr_winkel_maand(int) to service_role;

-- Controle
select jsonb_array_length(hr_winkel_maand(6) -> 'rijen') as rijen;
