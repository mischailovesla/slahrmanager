-- v0.69.0 (23-12-2026): verlengingscontract maken, laten tekenen en in Shiftbase zetten vanuit het dashboard.
alter table hr_verlenging add column if not exists contract_verstuurd_op timestamptz;
alter table hr_verlenging add column if not exists contract_teken_id uuid;          -- hr_ondertekening.id
alter table hr_verlenging add column if not exists contract_rij int;                -- regel in hr_brieven
alter table hr_verlenging add column if not exists contract_gegevens jsonb;         -- wat er in het contract staat: {functie, vorm, uren, loonsoort, bedrag, start, eind, winkel} (alleen server-side)
alter table hr_verlenging add column if not exists shiftbase_contract_id text;
alter table hr_verlenging add column if not exists shiftbase_op timestamptz;
alter table hr_verlenging add column if not exists shiftbase_door text;
alter table hr_verlenging add column if not exists shiftbase_bezig_op timestamptz;  -- slot tegen dubbel aanmaken
