-- v0.66.0 (16-12-2026): controle van de ID-kopie, retour met reden, uitdienst en bewaartermijn.
alter table hr_medewerkers add column if not exists id_retour_reden text;
alter table hr_medewerkers add column if not exists id_retour_op timestamptz;
alter table hr_medewerkers add column if not exists uit_dienst_op date;
alter table hr_medewerkers add column if not exists id_bewaren_tot date;      -- 31 dec van het 5e jaar na het jaar van uitdiensttreding
alter table hr_medewerkers add column if not exists id_verwijderd_op timestamptz;
