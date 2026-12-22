-- v0.67.11 (22-12-2026): nieuwe medewerker na het tekenen automatisch in Shiftbase zetten.
alter table hr_medewerkers add column if not exists contract_gegevens jsonb;        -- wat er in het verstuurde contract staat: {loonsoort, bedrag, start, eind, uren, vorm, functie} (alleen server-side)
alter table hr_medewerkers add column if not exists shiftbase_bezig_op timestamptz; -- slot tegen dubbel aanmaken (dubbelklik, twee HR-gebruikers)
alter table hr_medewerkers add column if not exists shiftbase_op timestamptz;
alter table hr_medewerkers add column if not exists shiftbase_door text;
-- shiftbase_id bestaat al sinds 0028
