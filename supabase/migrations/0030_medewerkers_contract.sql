-- v0.67.0 (16-12-2026): contract vanuit de nieuwe-medewerker-flow.
alter table hr_medewerkers add column if not exists contract_rij bigint;               -- rij in het brievenlogboek
alter table hr_medewerkers add column if not exists contract_verstuurd_op timestamptz;
alter table hr_medewerkers add column if not exists contract_getekend_op timestamptz;
alter table hr_medewerkers add column if not exists contract_samenvatting text;        -- korte tekst, zonder BSN/IBAN
