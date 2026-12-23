-- v0.72.0 (23-12-2026): kopie van de medewerkers en contracten uit Shiftbase, elke 15 minuten ververst.
-- Doel: snelle schermen, en doorwerken als Shiftbase eruit ligt. Shiftbase blijft de bron; er wordt niets teruggeschreven.
-- Bewust NIET opgeslagen: loon, BSN, IBAN en telefoonnummer. Van wie uit dienst is ook geen adres of geboortedatum.
-- Eén regel per soort (users, contracts, contract_types); elke verversing vervangt de vorige.
create table if not exists hr_shiftbase_kopie (
  soort text primary key,
  data jsonb not null,
  aantal int not null default 0,
  opgehaald_op timestamptz not null default now()
);
alter table hr_shiftbase_kopie enable row level security;
-- alleen de service role (functions) leest/schrijft; geen policies voor anon/authenticated
