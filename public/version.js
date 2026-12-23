// Eén plek voor het versienummer én het logboek "Wat is er nieuw" (Help → Wat is er nieuw).
// Bij elke oplevering: bovenaan een nieuw item toevoegen (nummer, datum, titel, punten in gewone taal voor HR).
// HR_VERSIE (badge en voettekst) komt automatisch uit het bovenste item; package.json volgt het nummer.
window.HR_VERSIES = [
  { nummer: '0.72.0', datum: '23-12-2026', titel: 'Medewerkers en contracten in onze eigen database', punten: [
    'Het dashboard bewaart een kopie van de medewerkers en contracten uit Shiftbase en ververst die elke 15 minuten. Overzicht, dossier en medewerkerslijst openen daardoor ook na een pauze sneller.',
    'Reageert Shiftbase niet, dan werken die schermen door met de laatste kopie.',
    'Iets aangepast in Shiftbase en zie je het nog niet? Klik op <b>↻</b> bij Medewerkers. De contracttaken en alle automatische controles kijken altijd rechtstreeks in Shiftbase.',
    'Loon, BSN, IBAN en telefoonnummers staan niet in de kopie.'
  ] },
  { nummer: '0.71.2', datum: '23-12-2026', titel: 'Eerste takenlijst wacht niet meer', punten: [
    'De snelle eerste takenlijst op het Overzicht stond soms te wachten op de volledige lijst. Die twee worden nu echt tegelijk opgehaald.'
  ] },
  { nummer: '0.71.1', datum: '23-12-2026', titel: 'Takenlijst sneller', punten: [
    'De takenlijst haalt alleen nog de bevindingen van de laatste controles op, niet meer honderden oude verslagen met mailvoorbeelden.',
    'Taken uit <b>wekelijkse en maandelijkse</b> controles (zoals weekendbeschikbaarheid en bewaartermijnen) blijven staan tot de volgende controle of tot je ze afhandelt. Eerst konden ze na ongeveer een week vanzelf verdwijnen.'
  ] },
  { nummer: '0.71.0', datum: '23-12-2026', titel: 'Dashboard laadt sneller', punten: [
    'Het <b>Overzicht</b> toont de taken meteen met de laatst bekende stand. De contracttaken worden daarna bijgewerkt uit Shiftbase; zolang dat loopt, staat het boven de lijst.',
    '<b>Overzicht</b> en <b>dossier</b> halen hun onderdelen nu tegelijk op in plaats van na elkaar.',
    'Onder de takenlijst staat weer hoeveel afgehandelde taken er verborgen zijn. Dat aantal ontbrak sinds versie 0.67.14.'
  ] },
  { nummer: '0.70.0', datum: '23-12-2026', titel: 'Overzichtelijker menu en zoeken', punten: [
    'Het menu is ingedeeld op wat je komt doen: <b>In & uit dienst</b>, <b>Loon & verlof</b>, <b>Gesprekken & brieven</b>, <b>Cijfers</b> en <b>Beheer</b>. Binnen elk menu staan de schermen onder kopjes. Er is geen scherm verdwenen.',
    '<b>Scorekaart</b> en <b>Winkelprestaties</b> staan nu onder Cijfers, <b>Signaleringen</b> en <b>Shiftbase-templates</b> onder Beheer.',
    'Nieuw: <b>🔍 Zoeken</b> (of ⌘K / Ctrl K). Typ een scherm, een onderwerp zoals <i>bonnetje</i>, of de naam van een medewerker en druk Enter. Zonder tekst zie je de schermen die je het laatst gebruikte.'
  ] },
  { nummer: '0.69.1', datum: '23-12-2026', titel: 'Overzicht: contracttaken altijd actueel', punten: [
    'De taken onder <b>Contracten & verlengingen</b> komen nu bij elke keer openen vers uit Shiftbase. Eerst stond daar de uitslag van de ochtendcontrole, waardoor opgeloste meldingen en getekende contracten tot de volgende dag bleven staan.',
    'Is Shiftbase even niet bereikbaar, dan zie je de laatst bewaarde stand.'
  ] },
  { nummer: '0.69.0', datum: '23-12-2026', titel: 'Verlengingen vanuit het dashboard', punten: [
    'Na het besluit <b>verlengen</b> maak je het contract direct in het dashboard: tijdelijk of vast. De gegevens uit Shiftbase staan al ingevuld. Je kunt een voorbeeld bekijken, een test naar jezelf sturen en het contract versturen met een tekenlink.',
    'Na het tekenen zet je het nieuwe contract met <b>Zet in Shiftbase</b> in Shiftbase, na een controlescherm.',
    'Bij het besluit zie je tot wanneer tijdelijk verlengen kan: <b>36 maanden</b> vanaf het eerste contract. Een tijdelijk contract dat daarboven komt, kan niet worden verstuurd. Staat zo\'n contract al in Shiftbase, dan meldt het dashboard dat.',
    'Klopt er iets niet, dan trek je een verstuurd contract in zolang het niet getekend is.'
  ] },
  { nummer: '0.68.4', datum: '23-12-2026', titel: 'Loonsverhoging bij een vast contract is geen verlenging', punten: [
    'Door de loonsverhoging per 1 januari splitst Shiftbase ook <b>vaste</b> contracten in twee delen. Het dashboard zag dat als een verlenging en meldde onterecht <b>handtekening nog niet gezien</b>. Die meldingen zijn weg en de contracten tellen weer als onbepaalde tijd.',
    'Is er wel een verlengbesluit vastgelegd, dan blijft het dashboard de handtekening bewaken.'
  ] },
  { nummer: '0.68.3', datum: '22-12-2026', titel: 'Nieuwe medewerker: warmere mails', punten: [
    'De <b>welkomstmail</b> en de <b>mail na het tekenen</b> van het contract zijn enthousiaster en persoonlijker, met een naam eronder in plaats van "SLA HR Team".',
    'Die naam pas je zelf aan via <b>Mails namens</b> rechtsboven in de tab <b>Nieuwe medewerker</b>, bijvoorbeeld bij vakantie of als iemand anders de HR-taken overneemt.',
    'Alleen voor nieuwe medewerkers. Verlengingen, waarschuwingen, ontslagbevestigingen en andere documenten houden de zakelijke bevestiging.'
  ] },
  { nummer: '0.68.2', datum: '22-12-2026', titel: 'Proeftijd op de juiste dag, personeelsnummers in één regel', punten: [
    'De einddatum van de <b>proeftijd</b> stond één dag te laat. Bij een start op 4 januari en één maand proeftijd staat er nu 3 februari: de laatste dag waarop stoppen in de proeftijd kan. Dit geldt voor taken, mails, het Overzicht en de winkelmail.',
    'Ontbrekende <b>personeelsnummers</b> staan als één regel onder <b>Instroom</b>. Met <b>Toon</b> zie je de namen, met <b>Kopieer lijst</b> plak je ze zo in een mail aan Mahdia.'
  ] },
  { nummer: '0.68.1', datum: '22-12-2026', titel: 'Contract: uren per week naast het salaris', punten: [
    'Bij een contract met vaste uren vul je de <b>contracturen per week</b> nu direct naast het fulltime salaris in. Eronder zie je meteen het <b>salaris naar rato</b>, zoals het in het contract komt.'
  ] },
  { nummer: '0.68.0', datum: '22-12-2026', titel: 'Overzicht: lopende onboarding erbij, rustiger beeld', punten: [
    'Rechts op het Overzicht staat <b>Lopende onboarding</b>: wie er bezig is, de startdatum en de <b>volgende stap</b>. Vetgedrukt met een pijl = HR is aan zet.',
    '<b>Training & beheer</b> staat op de achtergrond: ingeklapt onderaan de takenlijst, zonder tegel. Die taken tellen niet meer mee in de tellers bovenaan.',
    'Mails die niet zijn aangekomen en offboardingtaken staan voortaan bij <b>Uitstroom & dossiers</b>, zodat je ze niet mist.'
  ] },
  { nummer: '0.67.14', datum: '22-12-2026', titel: 'Contracteinden kloppen weer met Shiftbase', punten: [
    'Het hele dashboard toonde contracteinden <b>één dag te laat</b>. Einddatum, aanzegtermijn en brieven gebruiken nu de laatste contractdag, gelijk aan het scherm van Shiftbase. Eerder vastgelegde besluiten en adviezen blijven staan.',
    'De aanzegdeadline klopt nu ook bij contracten die op de 31e eindigen, en contracten van precies 6 maanden (zoals 1 januari t/m 30 juni) tellen nu altijd als aanzegplichtig.'
  ] },
  { nummer: '0.67.13', datum: '22-12-2026', titel: 'Zet in Shiftbase: juiste einddatum', punten: [
    'De einddatum van het contract kwam in Shiftbase één dag te vroeg te staan. Die is nu gelijk aan het getekende contract.'
  ] },
  { nummer: '0.67.12', datum: '22-12-2026', titel: 'Nieuwe medewerker: status weer zichtbaar', punten: [
    'De kolom <b>Status</b> schoof weg achter de naam doordat de knoppen te breed waren. De knoppen staan nu op meerdere regels, zodat alles in beeld blijft.',
    'Mist de database nog een update, dan wordt het contract niet meer verstuurd en zie je welk bestand de beheerder moet uitvoeren.'
  ] },
  { nummer: '0.67.11', datum: '22-12-2026', titel: 'Nieuwe medewerker: na het tekenen in één klik in Shiftbase', punten: [
    'Is het contract getekend, dan verschijnt bij <b>Nieuwe medewerker</b> de knop <b>Zet in Shiftbase</b>. Je ziet eerst wat er in Shiftbase komt; pas na <b>Klopt, zet in Shiftbase</b> worden het account, het contract en het uurloon aangemaakt.',
    'Team, contracttype, verlofopbouw en rechten worden overgenomen van collega’s met dezelfde functie. BSN, IBAN en ID-gegevens gaan niet mee.',
    'Staat iemand al in Shiftbase, dan wordt er geen tweede account gemaakt. Je kunt dan koppelen aan het bestaande account.',
    'Een contract krijgt alleen nog de status <b>Getekend</b> door een handtekening van na het laatste versturen.',
    'Voor de beheerder: voer eerst <code>supabase/migrations/0031_medewerkers_shiftbase.sql</code> uit in de Supabase SQL Editor.'
  ] },
  { nummer: '0.67.10', datum: '22-12-2026', titel: 'Contracten: cao Horeca 2025-2026 vrijwillig blijven volgen', punten: [
    'Per 1 januari 2027 is er geen nieuwe cao Horeca. In alle contracten (<b>Nieuwe medewerker</b>, <b>Contract op maat</b> en de <b>Shiftbase-templates</b>) staat nu dat SLA de cao 2025-2026 vrijwillig blijft volgen, behalve bepalingen die alleen onder een geldende cao mogen. Voor SLA Holding verandert er niets.',
    '<b>Shiftbase</b>: download de nieuwe templates via <b>Shiftbase-templates</b> en vervang ze per winkel. Tot die tijd staat daar nog de oude zin in.',
    '<b>Proeftijd</b>: bij een contract korter dan 2 jaar dat start vanaf 1 januari 2027 kan de proeftijd niet langer dan 1 maand zijn.'
  ] },
  { nummer: '0.67.9', datum: '22-12-2026', titel: 'Nieuwe medewerker: contract veiliger', punten: [
    '<b>Verblijfsdocument</b>: mag iemand volgens het indienstformulier niet werken, dan zie je dat rood in de lijst en kan het contract niet weg. Toch versturen kan alleen met een reden, die in het logboek komt.',
    '<b>Uurloon 2027</b>: het contract gebruikt minimaal het wettelijk minimumloon dat geldt op de <b>startdatum</b> (21+ is per 1 januari € 15,29). Een lager bedrag invullen kan niet meer.',
    '<b>Duur en einddatum</b> spreken elkaar niet meer tegen. Kies je 12 of 16 maanden, dan schuift de einddatum mee. Ook in <b>Contract op maat</b> noemt het contract alleen een aantal maanden als dat klopt met de einddatum.',
    '<b>Salarissen</b> bij Nieuwe medewerker zijn alleen zichtbaar voor de personen met salarisinzage, net als bij Contract op maat.'
  ] },
  { nummer: '0.67.8', datum: '22-12-2026', titel: 'Loonadministratie: vastloner met meeruren (Lennon)', punten: [
    '<b>Lennon Spaapen</b> (12-uurscontract) staat nu bij de <b>vastloners</b>: haar contracturen gaan mee in de aanlevering van de 18e, samen met de andere vastloners.',
    'In de <b>uurloners-uitdraai</b> (6e) en de Excel staan ook <b>al haar gewerkte uren</b>, met een <b>*</b> achter haar naam en een voetnoot. Mahdia rekent zelf de meeruren uit (gewerkt min contracturen).',
    'Haar ziekte wordt niet meer gecontroleerd op 0 uur: als vastloner hoort ziekte bij haar op de contracturen te staan.'
  ] },
  { nummer: '0.67.7', datum: '17-12-2026', titel: 'Loonadministratie: nieuwe vastloners in de mail aan Mahdia', punten: [
    'De mail aan Mahdia (18e) heeft een nieuw blok <b>Nieuw in dienst - eerste vastloon</b>: store managers en junior store managers met vaste uren die in de periode (18e t/m 17e) starten, met functie, winkel, startdatum, contracturen en het <b>maandbedrag</b> uit het contract.',
    'Is het maandbedrag niet vastgelegd, dan staat er <b>[nog invullen]</b> in de mail en krijg je een melding om het zelf aan te vullen. Dit geldt voor medewerkers die via <b>Nieuwe medewerker</b> zijn aangemaakt.'
  ] },
  { nummer: '0.67.6', datum: '17-12-2026', titel: 'Vastloners: zonder vakantie, en kopiëren als nette tabel', punten: [
    '<b>Vakantie</b> staat niet meer in het overzicht Vastloners en niet meer in de mail aan Mahdia: vakantie wordt in Shiftbase verwerkt en hoeft niet doorgegeven te worden. Een vastloner die alleen vakantie had telt niet meer als <b>met mutatie</b>.',
    '<b>Kopieer overzicht</b> maakt nu een nette tabel (medewerker, ziek, wachtdag, overig) die je direct in een mail kunt plakken. Plak je in een programma zonder opmaak, dan krijg je een leesbare lijst.'
  ] },
  { nummer: '0.67.5', datum: '17-12-2026', titel: 'Vastloners: de namen worden weer getoond', punten: [
    'In het tabblad <b>Vastloners</b> bleef de tabel leeg, ook als er mutaties waren: de rijen kwamen per ongeluk in het scherm van <b>Contractverlenging</b> terecht (dubbele naam in de pagina). Dat is opgelost; de medewerkers met een mutatie staan weer onder de tegels.'
  ] },
  { nummer: '0.67.4', datum: '17-12-2026', titel: 'Vastloners: Gesloten winkel geeft geen waarschuwing meer', punten: [
    'Het nieuwe verloftype <b>Gesloten winkel</b> uit Shiftbase gaf bij de vastloners de melding <b>niet ingedeeld</b>. Het wordt nu herkend op naam en genegeerd: de uren worden gewoon doorbetaald, dus er komt geen mutatie en niets naar de salarisadministratie.'
  ] },
  { nummer: '0.67.3', datum: '16-12-2026', titel: 'Contract: handtekening werkt weer, Nieuwe medewerker beter leesbaar', punten: [
    'Bij het maken van een contract kwam de melding <b>Geen handtekening beschikbaar</b>. De handtekening i.o. Jop werd na het bundelen niet gevonden. Dat is opgelost en geldt ook voor <b>Contract op maat</b> en de <b>uitdienstbrieven</b>, waar de handtekening mogelijk ook ontbrak.',
    'Het tabblad <b>Nieuwe medewerker</b> heeft een breder formulier met de lijst ernaast (onder elkaar op een smal scherm), zodat de velden niet meer worden afgekapt.'
  ] },
  { nummer: '0.67.2', datum: '16-12-2026', titel: 'Wizard: winkel, functie, start en uren niet nog eens vragen', punten: [
    'Komt een medewerker uit de wizard, dan toont het indienstformulier <b>winkel, functie, startdatum en uren</b> alleen nog (&quot;door HR vastgelegd&quot;) in plaats van ze opnieuw te laten invullen. Alleen wat HR in het aanbod heeft ingevuld wordt vastgezet; de rest blijft invulbaar. Naam en e-mail staan al ingevuld.',
    'De medewerker kan die vastgelegde gegevens ook niet meer wijzigen: de server neemt ze over uit het aanbod.',
    'De functie stond standaard op <b>SLA worker</b>; dat is nu <b>Sla maker</b>, ook voor medewerkers die niet via de wizard komen.'
  ] },
  { nummer: '0.67.1', datum: '16-12-2026', titel: 'Nieuwe medewerker: einddatum standaard 7 maanden', punten: [
    'Bij bepaalde tijd vult het aanbod de <b>einddatum automatisch in: 7 maanden na de startdatum</b> (de dag ervoor, dus start 21-12-2026 geeft einde 20-07-2027). Je kunt hem nog aanpassen. Bij onbepaalde tijd blijft hij leeg.',
    'De velden voor uren zijn nu even groot als de andere velden.'
  ] },
  { nummer: '0.67.0', datum: '16-12-2026', titel: 'Nieuwe medewerker: contract maken, testen naar jezelf', punten: [
    'Bij elke nieuwe medewerker staat nu een knop <b>Contract</b>. Het contract wordt gemaakt uit het aanbod en de gegevens die de medewerker in de wizard invulde (adres, geboortedatum). Tekst en huisregels zijn dezelfde als bij Contract op maat.',
    '<b>Loon</b>: bij een Sla maker wordt het uurloon uit de CAO Horeca-tabel gehaald op leeftijd (21+ is 100%); je kunt het overschrijven. Store Manager en Junior Store Manager: jij vult het eigen bruto maandsalaris (fulltime) in. De proeftijd volgt de wet (geen bij 6 maanden of korter, 1 maand tot 2 jaar), ook overschrijfbaar.',
    'Drie knoppen: <b>Voorbeeld-PDF</b> (niets verstuurd), <b>TESTcontract naar mezelf</b> (hele cyclus: mail, ondertekenlink, code, getekende kopie, zonder dat de status van de medewerker verandert, met &quot;TEST&quot; voor de naam) en <b>Verstuur aan de medewerker</b> (pas mogelijk na ID-controle).',
    'Na verzenden wordt de status <b>Contract verstuurd</b>, en automatisch <b>Getekend</b> zodra de medewerker getekend heeft. In het tabblad kun je ook het aanbod (functie, start, uren, duur) aanpassen.',
    'BSN en IBAN staan niet op dit contract: die staan alleen in de PDF van het indienstformulier. Het aanbod aanpassen en het BSN toevoegen kan via Contract op maat als dat nodig is.',
    'Voor de beheerder: voer <code>supabase/migrations/0030_medewerkers_contract.sql</code> uit in de Supabase SQL Editor.'
  ] },
  { nummer: '0.66.1', datum: '16-12-2026', titel: 'Overzicht: salaris-deadlines in een eigen balk bovenaan', punten: [
    'De taken <b>Uren / mutaties / uitdienst doorgeven aan Mahdia</b> verdwenen tussen de andere meldingen. Ze staan nu in een opvallende balk <b>Salaris: nu doorgeven aan Mahdia</b> boven de tegels, oranje, en rood zodra de deadline vandaag is of voorbij.',
    'De balk verdwijnt vanzelf zodra de stap is afgevinkt bij Loonadministratie. In de lijst eronder en in de tegels tellen ze niet meer mee.'
  ] },
  { nummer: '0.66.0', datum: '16-12-2026', titel: 'Nieuwe medewerker: ID controleren, retour, dag 1 en bewaartermijn', punten: [
    'In het tabblad <b>Nieuwe medewerker</b> kun je de ID-kopie nu <b>controleren</b>: je vult in tot wanneer het document geldig is. Verloopt het vóór de startdatum of is het al verlopen, dan wordt het geweigerd. Verloopt het binnen 3 maanden, dan zie je een waarschuwing.',
    '<b>Retour</b>: klopt de foto niet (onscherp, achterkant mist), dan stuur je hem terug met een reden. De medewerker krijgt een mail (NL of EN), de oude kopie wordt verwijderd en de herinneringen starten opnieuw. De andere stappen blijven bewaard.',
    '<b>SM-link</b>: een link voor de store manager met één knop <b>Ja, origineel gezien</b>. Hij laat geen gegevens zien en werkt alleen voor deze ene medewerker (45 dagen geldig). Het resultaat zie je terug in de lijst en in het logboek.',
    '<b>Uit dienst</b> zetten rekent uit tot wanneer de ID-kopie bewaard mag blijven: 31 december van het vijfde jaar na het jaar van uitdiensttreding. Daarna verschijnt de knop <b>ID-kopie verwijderen</b>. Er wordt nooit automatisch iets verwijderd.',
    'Voor de beheerder: voer eerst <code>supabase/migrations/0029_medewerkers_controle.sql</code> uit in de Supabase SQL Editor.'
  ] },
  { nummer: '0.65.0', datum: '16-12-2026', titel: 'Nieuwe medewerker: één wizard met ID-kopie (voorbereiding op het eigen roosterprogramma)', punten: [
    'Nieuw tabblad <b>Nieuwe medewerker</b> (Instroom): vul naam, e-mail, winkel en taal in, eventueel meteen het aanbod (functie, startdatum, contractvorm, uren, duur). De medewerker krijgt één mail met een link naar een wizard met drie stappen: persoonsgegevens, kopie ID, loonheffingsverklaring.',
    '<b>Kopie ID</b>: paspoort of ID-kaart (geen rijbewijs), voor- en achterkant, via de telefooncamera of een bestand. De foto wordt gecontroleerd op formaat en echt bestandstype. De kopie staat in een aparte, afgeschermde opslag, gaat <b>niet</b> mee naar de salarisadministratie en HR opent hem alleen via een korte link die gelogd wordt.',
    'Per medewerker zie je welke stappen binnen zijn. Zijn alle drie de stappen binnen, dan wordt de status <b>Gegevens binnen</b>. Intrekken kan met reden en verwijdert meteen de ID-kopie.',
    'Automatische herinnering na 3, 7 en 14 dagen met de stappen die nog open staan (NL of EN). Staat onder Beheer → Signaleringen als <b>Wizard-herinneringen</b>; mailt pas echt als signaleringen aan staan.',
    'Alles wat er al was blijft ongewijzigd werken: Loonheffingsverklaring, Contracten &amp; starters en Contract op maat. Opruimen van wat overbodig wordt doen we pas na de overstap.',
    'Voor de beheerder: voer eerst <code>supabase/migrations/0028_medewerkers.sql</code> uit in de Supabase SQL Editor (nieuwe tabel en bucket <code>hr-identiteit</code>).'
  ] },
  { nummer: '0.64.1', datum: '10-12-2026', titel: 'Weekoverzicht winkels: contract nog niet getekend', punten: [
    'In het weekoverzicht aan de store managers staat onder <b>Wacht op de medewerker</b> nu ook <b>Nieuw contract nog niet getekend</b> voor medewerkers van die winkel wiens verlenging in Shiftbase staat maar nog niet getekend is.',
    'Zo kan de store manager de medewerker op de vloer aanspreken (tekenlink in de mail, ook in de spam kijken). Het staat al als taak op jouw Overzicht.'
  ] },
  { nummer: '0.64.0', datum: '10-12-2026', titel: 'Contractverlenging: pas afgerond als het contract getekend is', punten: [
    'Aanleiding: na een verlenging in Shiftbase staat het nieuwe contract er meteen, ook als niemand getekend heeft. Het dashboard zei dan ten onrechte <b>Afgerond</b>.',
    'Nieuw in het tabblad <b>Contractverlenging</b>: de status <b>Wacht op handtekening</b> zolang het getekende contract nog niet bij de Bestanden van de medewerker staat. Zodra het PDF er is, staat er <b>getekend</b> met de datum.',
    'De status komt ook als taak op het Overzicht (oranje, rood als het nieuwe contract binnen 7 dagen ingaat). Is het op papier getekend, dan kun je de taak afhandelen.',
    'Let op: Shiftbase geeft de handtekening zelf niet door; het dashboard kijkt naar het getekende PDF. Wie zonder e-sign is verlengd, blijft dus staan tot je de taak afhandelt.'
  ] },
  { nummer: '0.63.1', datum: '10-12-2026', titel: 'Beheer: Shiftbase-contractvelden bekijken (diagnose ondertekenstatus)', punten: [
    'Nieuwe knop <b>Shiftbase-contractvelden</b> bij Beheer → Gegevens (alleen beheerders). Je vult een naam of Shiftbase-id in en ziet de ruwe contractgegevens en bestanden zoals Shiftbase ze via de koppeling teruggeeft. Er wordt niets gewijzigd.',
    'Doel: uitzoeken of de status <b>Wachten op handtekening</b> van een contractverlenging uitleesbaar is, zodat het dashboard een verlenging pas als afgerond toont als die getekend is.'
  ] },
  { nummer: '0.63.0', datum: '10-12-2026', titel: 'Personeelsnummers bewaken: ontbrekend nummer wordt een taak', punten: [
    'Aanleiding: Mahdia (HRMonline) meldde dat personeelsnummers niet klopten of ontbraken. Het nummer komt uit het salarissysteem en werd nergens in het dashboard bewaakt.',
    'Nieuw: elke ochtend controleert het dashboard wie <b>7 dagen of langer in dienst</b> is zonder <b>Employee nr</b> in Shiftbase. Elk ontbrekend nummer is een taak op het Overzicht (<b>rood na 21 dagen</b>), met een knop naar Shiftbase. Er gaat geen mail uit.',
    'Nieuw in de <b>onboarding-checklist</b>: de stap <b>Personeelsnummer van salaris ontvangen en ingevuld in Shiftbase</b> (voor nieuwe checklists). De taak verdwijnt vanzelf zodra het nummer is ingevuld.',
    'Let op: het dashboard ziet of er een nummer <i>is</i>, niet of het klopt met het salarissysteem. Daarvoor is de lijst van Mahdia nodig.'
  ] },
  { nummer: '0.62.1', datum: '09-12-2026', titel: 'Overzicht: lange meldingen op dossierkaarten worden niet meer afgekapt', punten: [
    'Meldingen zoals <b>Medewerker bevestigde: startdatum meer dan 2 weken geleden</b> lopen nu door op een tweede regel in plaats van achter de kaartrand te verdwijnen.'
  ] },
  { nummer: '0.62.0', datum: '09-12-2026', titel: 'Overzicht: verjaardagen en vakantie van store managers', punten: [
    'In de rechterkolom van het Overzicht staan nu twee blokken onder <b>Deze week</b>: <b>Verjaardagen store managers</b> (komende 30 dagen) en <b>Vakantie store managers</b> (komende 90 dagen).',
    'Bij vakantie zie je per store manager de periode, het aantal dagen en of de vakantie al <b>goedgekeurd</b> is of nog <b>aangevraagd</b> in Shiftbase. Wie nu weg is, krijgt het label <b>Nu weg</b>.',
    'Wie als store manager telt, volgt dezelfde herkenning als bij de Loonadministratie (Store Manager, Junior en Assistant). De blokken volgen het winkel-filter bovenaan.'
  ] },
  { nummer: '0.61.1', datum: '09-12-2026', titel: 'Eindtijd & afsluiten: gecorrigeerde eindtijd telt mee', punten: [
    'Is een timesheet goedgekeurd, dan rekent het dashboard met de <b>eindtijd van de timesheet</b> en niet meer met de ruwe uitklok. Had iemand vergeten uit te klokken en is de eindtijd daarna in Shiftbase gecorrigeerd, dan telt de uitloop niet meer onterecht mee (voorbeeld: 1 december Voorstraat, 160 min werd 30 min).',
    'Hetzelfde geldt voor <b>Te laat begonnen</b>: bij een goedgekeurde timesheet telt de starttijd van de timesheet. Was een inklok vergeten en later gecorrigeerd, dan stond iemand ten onrechte uren te laat (voorbeeld: Utrechtsestraat 2 en 8 december, 264 en 413 min).',
    'Timesheets die nog niet goedgekeurd zijn blijven op de ruwe klokgegevens staan, zodat je ze kunt beoordelen. Dit geldt ook voor de teambrief, de waarschuwing en de Excel-export.'
  ] },
  { nummer: '0.61.0', datum: '09-12-2026', titel: 'Nieuw tabblad Winkelprestaties: alle data per winkel + signalen', punten: [
    'Per winkel naast elkaar: <b>mystery guest</b>, Google-score, winkelcheck, % trainingen afgerond, <b>loonkosten %</b>, omzet per gewerkt uur, ziekmeldingen per 1.000 uur en wat <b>uitgevallen diensten door ziekte</b> kostten. Over de laatste 3 afgesloten maanden, met kleur t.o.v. het SLA-gemiddelde. Klik op een winkel voor het verloop per maand.',
    '<b>Signalen per winkel</b>, met de cijfers erbij: bijvoorbeeld mystery guest laag of dalend, loonkosten 3 maanden op rij omhoog, veel ziekmeldingen. Zijn er signalen in 2 of meer onderwerpen tegelijk, dan staat er <b>Meerdere signalen tegelijk</b>. Rood en oranje komen ook in de takenlijst op het Overzicht.',
    '<b>Verbandenmonitor</b>: het dashboard kijkt elke maand of bijvoorbeeld training en mystery guest samenhangen <i>binnen dezelfde winkel</i>. Is dat 3 maanden op rij aantoonbaar, dan heet het verband <b>bevestigd</b> en gebruikt het systeem het in de signalen per winkel. Op dit moment is nog geen verband bevestigd.',
    'Let op: ziekte zit niet in de loonkosten % (een ziekgemelde dienst verdwijnt uit Shiftbase). De kosten van ziekte staan daarom apart als uitgevallen uren × loonkosten per uur.',
    'Mystery guest wordt per bezoek opgeslagen; vanaf januari tellen 2 bezoeken per maand als gemiddelde.'
  ] },
  { nummer: '0.60.3', datum: '07-12-2026', titel: 'Loonadministratie: personeelsnummers in de uren-export', punten: [
    'De Excel voor Mahdia heeft nu de kolommen <b>Personeelsnr.</b> en <b>Gebruikers-id</b> vooraan, zoals in haar voorbeeldbestand. Het nummer komt uit Shiftbase ("Employee nr"). Vindt het dashboard dat veld niet, dan staat er een waarschuwing met de beschikbare velden.',
    'Heeft een medewerker daar geen personeelsnummer, dan staat dat in de lijst als <b>ontbreekt</b> en krijg je een waarschuwing met de namen.'
  ] },
  { nummer: '0.60.1', datum: '03-12-2026', titel: 'Loonadministratie: Róisín telt als vastloner', punten: [
    '<b>Róisín McGuinness</b> en <b>Sarah de Ruiter</b> (Junior Store Managers) stonden bij de uurloners en in de ziektecontrole; ze zijn nu vastloner en komen bij de mutaties van de 18e.',
    'Functies als <b>Junior Manager</b> en <b>Assistant Manager</b> worden voortaan ook als vastloner herkend.'
  ] },
  { nummer: '0.60.0', datum: '30-11-2026', titel: 'Contract op maat: kies wie namens de werkgever tekent', punten: [
    'In plaats van het vinkje <b>Werkgever tekent digitaal</b> staat er nu een keuze <b>Wie tekent namens de werkgever?</b>: de standaard handtekening i.o. Jop, een collega met een ingestelde handtekening (Mijn handtekening) of niet digitaal.',
    'De naam van de vertegenwoordiger (Jop) blijft in het contract staan. Tekent een collega, dan staat er onder de handtekening <b>i.o. [naam]</b>.'
  ] },
  { nummer: '0.59.0', datum: '30-11-2026', titel: 'Contract op maat: functie kiezen, referentiecode volgt', punten: [
    'Bij <b>Functie</b> kies je nu uit een lijst (Store Manager, Junior Store Manager, Sla maker). De <b>referentiefunctie</b> (A.5.I / A.4.I / A.3.I) wordt er automatisch bij gezet.',
    'Staat de functie er niet tussen? Kies <b>Anders…</b> en typ de functie en referentiecode zelf in.'
  ] },
  { nummer: '0.58.0', datum: '27-11-2026', titel: 'Declaraties: IBAN met één klik kopiëren', punten: [
    'Bij elke declaratie staat naast het IBAN nu een <b>⧉</b>-knop. Klik erop (of op het IBAN zelf) en het rekeningnummer staat zonder spaties op je klembord, klaar om in je bankapp te plakken.'
  ] },
  { nummer: '0.57.3', datum: '26-11-2026', titel: 'Declaraties: rustiger overzicht', punten: [
    'Een lange omschrijving liep over het bedrag en het IBAN heen. Hij blijft nu binnen zijn kolom (maximaal 2 regels); klik erop om alles te lezen.'
  ] },
  { nummer: '0.57.2', datum: '26-11-2026', titel: 'Ondertekende PDF downloaden', punten: [
    'In de blokken <b>Digitaal ondertekenen</b> (o.a. onder Contract op maat, Ontslag & aanzegging, Waarschuwingen) staat bij elk ondertekend document nu de knop <b>📄 Ondertekende PDF</b>.',
    'Zo download je bijvoorbeeld een digitaal ondertekend contract op maat om het in Shiftbase bij de medewerker te uploaden. Contracten openen alleen voor wie salarisinzage heeft.'
  ] },
  { nummer: '0.57.1', datum: '24-11-2026', titel: 'Waarschuwing: feiten automatisch in de toelichting', punten: [
    'In het waarschuwingsvenster staat boven de toelichting nu <b>📊 Vul toelichting in</b>, met een periode (standaard de laatste 8 weken).',
    'Is <b>HR01</b> (5 minuten voor je dienst aanwezig) aangevinkt, dan komen alle diensten waarop de medewerker later inklokte dan de geroosterde begintijd erin: datum, begintijd, inkloktijd en minuten te laat.',
    'Is <b>HR50</b> of <b>HR57</b> (HACCP) aangevinkt, dan komen de dagen erin waarop een verplichte HACCP-lijst niet is afgerond terwijl de medewerker in het tijdvak op het rooster stond.',
    'Niets aangevinkt? Dan zoekt hij beide en zegt hij welke regel(s) je nog moet aanvinken. De tekst volgt de gekozen taal (NL/EN) en de datum van de overtreding wordt de laatste gevonden datum.',
    'Controleer de lijst altijd even: bij een groot verschil (meer dan een uur) kan het rooster achteraf zijn aangepast.'
  ] },
  { nummer: '0.57.0', datum: '24-11-2026', titel: 'Te laat begonnen: inkloktijden uit Shiftbase', punten: [
    'Het dashboard bewaart nu ook de <b>inkloktijd</b> uit Shiftbase (en uit de Excel-export), niet alleen de uitkloktijd.',
    'Onder <b>Eindtijd & afsluiten</b> staat per winkel een nieuw blok <b>Te laat begonnen</b>: per medewerker het aantal diensten, hoe vaak te laat ingeklokt, hoe vaak meer dan 5 minuten (en hoeveel daarvan ochtenddiensten), het gemiddelde, het maximum en diensten zonder inklok.',
    'Klik op <b>Diensten</b> voor de lijst per dag (dienst, rooster vanaf, ingeklokt, minuten te laat), of download alles als CSV.',
    'Telt alle diensten met een rooster in de gekozen periode, ook dag- en ochtenddiensten. Hele minuten: 09:33:36 is 3 minuten te laat.'
  ] },
  { nummer: '0.56.2', datum: '24-11-2026', titel: 'Loonadministratie: herinnering toont de juiste periode', punten: [
    'De herinnering op het beginscherm noemt bij de <b>vastloners</b> nu de periode (bijv. <b>18-11 t/m 17-12</b>) en de salarismaand, in plaats van de maand van de uurloners. Zo is meteen duidelijk om welke aanlevering het gaat.'
  ] },
  { nummer: '0.56.1', datum: '24-11-2026', titel: 'Loonadministratie: alleen winkels, en ziektecheck voor vastloners', punten: [
    '<b>Keuken, inpak en HQ</b> staan niet meer in de uren-uitdraai, de ziektecontrole en de uitdienstlijst: die regelt Jop. Onderaan het overzicht staat hoeveel uren daarbuiten zijn gelaten.',
    '<b>Vastloners:</b> bij de mutaties (18e) wordt nu ook gecontroleerd of hun <b>ziektedagen op de contracturen</b> staan. 0 uur is rood, een afwijkend aantal uren per dag is oranje.'
  ] },
  { nummer: '0.56.0', datum: '24-11-2026', titel: 'Loonadministratie: uren, ziektecontrole en mutatie-mail voor Mahdia', punten: [
    'Nieuwe tab <b>In dienst → Loonadministratie</b> met een afvinklijst per loonmaand: <b>6e</b> uren-uitdraai en ziektecontrole voor de uurloners, <b>18e</b> mutaties, wachtdagen en uitdienst voor de vastloners.',
    '<b>Uurloners (6e):</b> één klik haalt alle gewerkte uren van de maand uit Shiftbase, per BV, winkel en medewerker, als <b>Excel</b> voor Mahdia. Nog niet goedgekeurde timesheets staan erbij met een waarschuwing.',
    '<b>Ziektecontrole:</b> bij elke ziekmelding van een uurloner zie je of die op <b>0 uur</b> staat. Staan er uren op een ziektedag, of zijn er uren geklokt op een ziektedag, dan krijg je een rode of oranje melding met de reden.',
    '<b>Vastloners (18e):</b> over de periode <b>18e t/m 17e</b> (ronde oktober = 18-10 t/m 17-11): mutaties (vakantie, ziekte, overig), <b>wachtdagen</b> en wie <b>uit dienst</b> gaat, vergeleken met de ontslagdossiers. Het dashboard maakt er één <b>concept-mail aan Mahdia</b> van: jij controleert, past aan en verstuurt (je krijgt een kopie). Daarna zijn mutaties en uitdienst vanzelf afgevinkt.',
    '<b>Herinnering:</b> vanaf 3 dagen vóór de deadline staat een open stap als taak op het Overzicht, rood als hij te laat is. Valt de 6e of 18e in het weekend, dan telt de vrijdag ervoor. De herinnering geldt vanaf loonmaand november 2026.'
  ] },
  { nummer: '0.55.0', datum: '24-11-2026', titel: 'Werkgeversverklaring maken vanuit het dossier', punten: [
    'In elk medewerkersdossier staat nu de knop <b>📄 Werkgeversverklaring</b>: bewijs van dienstverband en inkomen, bijvoorbeeld voor een huurwoning of hypotheek.',
    '<b>Functie, werkgever (BV), startdatum, einddatum, contractvorm en uren</b> komen uit het dossier. Het <b>salaris</b> staat niet in het dashboard: dat vul je zelf in (voorgesteld uit een eerder Contract op maat, als dat er is). Controleer het altijd aan de hand van het contract.',
    'Kies <b>Engels of Nederlands</b>. Je ziet eerst een controle met let-op-meldingen, bijvoorbeeld bij een tijdelijk contract, een medewerker die nog niet in dienst is of een nulurencontract.',
    'Download de <b>PDF</b> of mail hem direct naar de medewerker. De PDF krijgt je handtekening, naam en functie (Mijn handtekening). Het verzonden document staat in het dossier onder <b>Vrije brieven</b>.',
    'Alleen de personen met <b>salarisinzage</b> (Jop, Ymke, Mischa) kunnen een verklaring opstellen. Het salaris komt <b>niet</b> in het logboek van het dossier.'
  ] },
  { nummer: '0.54.3', datum: '19-11-2026', titel: 'Brieven eindtijd & afsluiten: fooi neutraler verwoord', punten: [
    'In de <b>waarschuwing</b> staat niet meer dat collega\'s door het late uitklokken minder fooi krijgen. Dat kon lezen alsof iemand bewust langer blijft voor de fooi.',
    'In de <b>teambrief</b> en de <b>waarschuwing</b> staat bij de fooiregel nu dat die voor iedereen geldt en geen oordeel is over waarom iemand later klaar is.',
    'Geldt voor de Nederlandse en de Engelse versie. Al verstuurde brieven veranderen niet.'
  ] },
  { nummer: '0.54.2', datum: '19-11-2026', titel: 'Wie ontslag heeft, verdwijnt uit Instroom', punten: [
    'Staat er voor een medewerker een <b>ontslagbevestiging of aanzegging</b> die ná (of rond) de loonheffingsuitnodiging is verstuurd, dan verdwijnt die persoon uit <b>Instroom · Wacht op formulier</b>.',
    'Zo iemand krijgt ook <b>geen herinneringen</b> meer voor de loonheffing of het indiensttredingsformulier, en <b>geen nieuwe automatische uitnodiging</b> als Shiftbase hem of haar nog als actief toont.',
    'Een <b>herintreder</b> (oud ontslagdossier, ruim vóór de nieuwe start) krijgt gewoon wél een uitnodiging.'
  ] },
  { nummer: '0.54.1', datum: '19-11-2026', titel: 'Fix: document of notitie toevoegen vanuit de medewerkerslijst', punten: [
    'Opende je een dossier via de lijst <b>Medewerkers</b>, dan gaven <b>Document toevoegen</b> en <b>Notitie opslaan</b> de melding "Naam van de medewerker ontbreekt". Dat is opgelost.'
  ] },
  { nummer: '0.54.0', datum: '19-11-2026', titel: 'Document toevoegen aan een dossier', punten: [
    'Onderaan elk medewerkersdossier staat nu <b>📎 Document toevoegen</b>: upload een pdf, foto of Word-bestand met een korte omschrijving, bijvoorbeeld de mail met een reactie op een waarschuwing.',
    'Het document komt in het dossier onder <b>Documenten</b>, met de datum en wie het heeft toegevoegd. Het wordt veilig opgeslagen, net als de andere documenten.',
    'Een mail bewaar je als pdf via <i>Afdrukken → Opslaan als PDF</i>.',
    '<b>Eenmalig:</b> draai migratie <code>0027_dossier_documenten.sql</code> in Supabase.'
  ] },
  { nummer: '0.53.6', datum: '19-11-2026', titel: 'Eindtijd: "geaccordeerd" in plaats van "goedgekeurd"', punten: [
    'Op <b>Eindtijd &amp; afsluiten</b> heet de regel "Goedgekeurd" nu <b>Uren geaccordeerd (voor loon)</b>, en de kolom bij de diensten <b>Geaccordeerd door</b>. Accorderen in Shiftbase is nodig om gewerkte uren uit te betalen; het betekent niet dat er vooraf toestemming was om langer te blijven.'
  ] },
  { nummer: '0.53.5', datum: '19-11-2026', titel: 'Waarschuwing ook voor de keuken', punten: [
    'Bij <b>Waarschuwingen → Nieuwe waarschuwing + PDF</b> staat <b>Keuken (SLA Hofhouse BV)</b> nu in de keuzelijst Winkel. Zoek je een keukenmedewerker op in Shiftbase, dan wordt Keuken automatisch gekozen.'
  ] },
  { nummer: '0.53.4', datum: '18-11-2026', titel: 'Weekendbeschikbaarheid: ook de opgegeven beschikbaarheid', punten: [
    'De weekendcheck kijkt nu ook naar de <b>beschikbaarheid die de medewerker in Shiftbase heeft opgegeven</b> voor vrijdag, zaterdag en zondag, niet alleen naar het rooster.',
    'Was iemand elk weekend op minstens 2 dagen <b>wél beschikbaar</b> maar toch niet ingeroosterd, dan krijg je geen briefvoorstel meer. De taak heet dan <b>Weekend: wél beschikbaar, niet ingeroosterd — rooster bespreken met store manager</b>, met de knop Dossier.',
    'Bij de andere taken staat erbij wat er is opgegeven: hoeveel weekenddagen beschikbaar, niet beschikbaar, of dat er niets is opgegeven.',
    'De onderbouwing in de brief noemt nu ook de opgegeven beschikbaarheid.'
  ] },
  { nummer: '0.53.3', datum: '18-11-2026', titel: 'Lopende dossiers: kolom Afgerond (7 dagen)', punten: [
    'Wat de afgelopen 7 dagen naar salaris is gegaan, verdwijnt niet meer meteen uit <b>Lopende dossiers</b>. Het staat nog een week in de groene kolom <b>Afgerond</b>, bij Instroom en bij Uitstroom.',
    'Per kaart zie je wanneer er getekend is, wanneer het naar salaris ging en of dat <i>automatisch na tekenen</i>, <i>automatisch (ma/do)</i> of <i>handmatig</i> gebeurde. Met de knop open je het getekende document.',
    'De kolom telt niet mee in het aantal lopende dossiers.'
  ] },
  { nummer: '0.53.2', datum: '17-11-2026', titel: 'Waarschuwingen: tekenstatus zichtbaar + automatische herinnering', punten: [
    'In <b>Waarschuwingen</b> staat een nieuwe kolom <b>Voor gezien</b>: <i>✓ getekend</i> met de datum, of <i>wacht</i> met het aantal herinneringen.',
    'Op <b>Eindtijd &amp; afsluiten</b> staat per medewerker de kolom <b>Waarschuwing</b>, met de datum van de waarschuwing en of die al voor gezien is getekend.',
    'Nieuw: medewerkers die een waarschuwing nog niet voor gezien hebben getekend, krijgen automatisch een <b>herinnering</b> (NL of EN, met een nieuwe link): na 3 dagen, daarna om de 3 dagen, maximaal 3 keer. Elke dag om 09:25. Zie Signaleringen → <i>Herinnering voor gezien tekenen</i>.'
  ] },
  { nummer: '0.53.1', datum: '17-11-2026', titel: 'HACCP-brief: alle winkels', punten: [
    'Bij <b>Alle winkels</b> bleef <i>{winkel_kort}</i> in het onderwerp staan, waardoor versturen niet lukte. Opgelost: het onderwerp wordt dan "HACCP hoort bij je werk bij SLA".'
  ] },
  { nummer: '0.53.0', datum: '17-11-2026', titel: 'Nieuw: HACCP-brief aan het team', punten: [
    'Op <b>Dossier → HACCP-naleving</b> staat de knop <b>✉ HACCP-brief aan team</b>: een algemene brief (net als die over eindtijd en afsluiten) over het belang van HACCP en dat het bij het werk hoort. Het is <b>geen waarschuwing</b>.',
    'De brief zet de afspraken (huisregels HR57–HR61) op een rij met een ingangsdatum: samen verantwoordelijk in het tijdvak, de leidinggevende verdeelt en controleert, naar waarheid registreren, eigen code, en melden als het niet lukt.',
    'Kies één winkel of alle winkels, Nederlands, Engels of beide. Heb je eerst op <b>Ophalen</b> geklikt, dan kun je de cijfers van de winkel noemen (bijv. "12 van de 56 lijsten niet afgerond").',
    'Iedereen krijgt een eigen mail met de eigen voornaam. De brief komt in het dossier onder Vrije brieven (categorie HACCP), zodat je er bij een latere waarschuwing naar kunt verwijzen.'
  ] },
  { nummer: '0.52.4', datum: '17-11-2026', titel: 'Loonheffing: wijzigen voor bestaande medewerkers', punten: [
    'In de mail <b>Loonheffingsverklaring</b> staat nu een link naar het <b>wijzigingsformulier loonheffingskorting</b>. Gebruik dat voor iemand die al in dienst is en de korting wil aan- of uitzetten: geen welkomstmail en geen indiensttredingsformulier.',
    'Kies je in die mail iemand die al langer dan 30 dagen in dienst is, dan krijg je een waarschuwing met een knop die meteen het goede formulier opent (naam, e-mail en taal gaan mee).'
  ] },
  { nummer: '0.52.3', datum: '17-11-2026', titel: 'Loonstroken: maanden januari t/m september', punten: [
    'Bij loonstroken van januari t/m september las het dashboard de runcode (bijv. <i>M2026.9.1</i>) niet goed. Daardoor overschreven die maanden elkaar en bleef er per medewerker maar één over. Opgelost: elke maand en elke run wordt nu apart bewaard.',
    'De oude import moet één keer opnieuw: zie de stappen van Mischa (label weghalen en <i>importeerAlles()</i> opnieuw draaien).'
  ] },
  { nummer: '0.52.2', datum: '17-11-2026', titel: 'Loonstroken: filter op te koppelen', punten: [
    'Op <b>In dienst → Loonstroken</b> staat bovenin de knop <b>Alleen te koppelen</b>: je ziet dan alleen de stroken die nog niet (zeker) gekoppeld zijn, uit alle maanden en BV\'s. Nog een keer klikken zet het filter uit.',
    'De melding boven de tabel heeft een link <b>Toon alleen deze →</b> die hetzelfde doet. Na het koppelen verdwijnt de strook uit de gefilterde lijst.'
  ] },
  { nummer: '0.52.0', datum: '17-11-2026', titel: 'Loonstroken automatisch uit de mail', punten: [
    'De loonstroken die de salarisadministratie (HRM Online) per BV mailt, komen nu <b>vanzelf</b> in <b>In dienst → Loonstroken</b>. Een script in hr@ stuurt elk uur de bijlage <i>Loonstroken_….pdf</i> door; slepen is niet meer nodig.',
    'Alleen de loonstroken gaan mee, niet de betaallijst of journaalposten. De mail krijgt het label <b>Auto/Salaris/Loonstroken in HR</b>.',
    'Is er een strook die niet zeker gekoppeld kon worden, dan krijgt hr@ een kort mailtje met de namen. Slepen kan nog steeds, bijvoorbeeld voor oudere maanden.'
  ] },
  { nummer: '0.51.1', datum: '17-11-2026', titel: 'Loonstroken in het dossier', punten: [
    'In het <b>medewerkersdossier</b> staat nu een blok <b>Loonstroken</b> met alle stroken van die medewerker, nieuwste bovenaan. Klik <b>📄</b> om er één te openen, of vink er een paar aan en kies <b>📄 Als één PDF</b> of <b>✉ Mail</b>.',
    'Het blok is alleen zichtbaar voor personen met salarisinzage. Een strook komt in het dossier zodra hij op <b>In dienst → Loonstroken</b> aan de medewerker is gekoppeld.'
  ] },
  { nummer: '0.51.0', datum: '17-11-2026', titel: 'Nieuw: Loonstroken uit Exact Online', punten: [
    'Nieuwe pagina <b>In dienst → Loonstroken</b>. Sleep de PDF uit Exact Online erin (één bestand per BV, meerdere tegelijk mag). Het dashboard knipt hem per medewerker en bewaart elke strook als eigen PDF.',
    'Koppelen aan Shiftbase gaat vanzelf op <b>geboortedatum + achternaam</b>. Twijfel (bijv. andere achternaam na trouwen) wordt een <b>voorstel</b> dat je met <b>✓ klopt</b> bevestigt; niet gevonden kies je zelf via <b>⋯ → 🔗</b>. Het Exact-nummer wordt onthouden, dus volgende maand gaat het vanzelf.',
    'Nabetalingen en correcties van eerdere maanden horen bij de strook van de maand waarin ze zijn uitbetaald. Dezelfde PDF nog een keer slepen vervangt de stroken, er komen geen dubbele.',
    '<b>Opvragen</b> (bijv. voor DUO): zoek op naam, vink de maanden aan en kies <b>Download als één PDF</b> of <b>Mail naar medewerker</b>. Mailen gaat alleen naar het e-mailadres uit Shiftbase.',
    'Alleen personen met salarisinzage zien deze pagina. Bedragen worden niet uitgelezen of opgeslagen, alleen naam, Exact-nummer, BV en periode. Elke inzage, download en mail staat in het toegangslog.'
  ] },
  { nummer: '0.50.1', datum: '16-11-2026', titel: 'Loonheffing afkeuren', punten: [
    'Bij <b>Klaar voor salaris</b> staat onder <b>⋯</b> nu <b>🗑 Loonheffing afkeuren</b>. Gebruik dit als de loonheffingsverklaring leeg, onleesbaar of het verkeerde formulier is, ook als het dashboard het bestand zelf niet als leeg herkent.',
    'Je geeft een reden op. Het document gaat uit het dossier (niet echt gewist; wie, wanneer en waarom blijft zichtbaar) en het dossier gaat terug naar <b>Wacht op formulier</b>. Met <b>Herinner</b> stuur je daarna een nieuwe uploadlink.'
  ] },
  { nummer: '0.50.0', datum: '16-11-2026', titel: 'Nieuw: HACCP-naleving', punten: [
    'Nieuwe pagina <b>Dossier → HACCP-naleving</b>: per winkel hoeveel verplichte HACCP-lijsten (dagcontrole, serveertemperatuur, levering) <b>niet zijn afgerond</b> of te laat, uit SLA Academy.',
    'Het rooster uit <b>Shiftbase</b> ligt ernaast: per gemiste lijst zie je wie er in het <b>tijdvak</b> van die lijst op het rooster stond (bijv. 06:00–13:30). Dagen zonder rooster (winkel dicht) tellen niet mee.',
    'Per medewerker: hoe vaak hij/zij in zo\'n tijdvak stond en hoe vaak de lijst toen niet is afgerond, met eerdere HACCP-waarschuwingen.',
    '<b>⚠ Waarschuwing</b> opent de gewone waarschuwing, al ingevuld met de dagen, lijsten en diensten, en met de regels HR50 en HR57 aangevinkt.',
    'Vijf nieuwe HACCP-huisregels in de waarschuwingslijst (HR57–HR61): op tijd afronden, de leidinggevende van de dienst regelt het, naar waarheid registreren, alleen je eigen winkelcode, en melden als het niet lukt.'
  ] },
  { nummer: '0.49.2', datum: '16-11-2026', titel: 'Gesprekken: lange afspraken ingekort', punten: [
    'In <b>Gesprekken</b> (open vervolgafspraken en alle gesprekken) toont elke cel met aanleiding, besproken of afspraken nog maar <b>3 regels</b>. Lange werkafspraken maken de tabel niet meer metershoog.',
    'Klik op de tekst of op <b>Lees alles →</b> en het hele gesprek opent in een leesvenster: aanleiding, besproken en afspraken onder elkaar, met de oorspronkelijke regelovergangen.'
  ] },
  { nummer: '0.49.1', datum: '16-11-2026', titel: 'Declaraties op het Overzicht', punten: [
    'Op het <b>Overzicht</b> staat rechts onder <b>Deze week</b> een blok <b>Declaraties</b>: aantal en totaalbedrag van wat nog betaald moet worden, en de oudste vijf met hoe lang ze al wachten. Met <b>Alle →</b> ga je naar de pagina Declaraties.',
    'Het winkelfilter rechtsboven werkt ook voor dit blok.',
    'De laatste open declaratie uit het Google Form (Laura Janssen, Voorstraat, € 14,20) is overgezet. Het bonnetje opent vanuit Google Drive.'
  ] },
  { nummer: '0.49.0', datum: '16-11-2026', titel: 'Nieuw: Declaraties via SLA Academy', punten: [
    'Medewerkers dienen voorgeschoten uitgaven nu in via <b>SLA Academy → Profiel → Declaraties</b>, met een foto of scan van het bonnetje. Het Google Form is niet meer nodig.',
    'Nieuwe pagina <b>In dienst → Declaraties</b>: bonnetje bekijken, één of meer declaraties tegelijk op <b>Betaald</b> zetten, of <b>afwijzen</b> met een reden (de medewerker krijgt een mail in zijn eigen taal).',
    'Naam, winkel en e-mail komen uit het Academy-account, dus geen typfouten meer in namen. Het IBAN wordt gecontroleerd en na de eerste keer onthouden.',
    'Zelfde medewerker, aankoopdatum en bedrag krijgt het label <b>mogelijk dubbel</b>. <b>📥 CSV</b> geeft de lijst met IBAN\'s voor de bank.',
    'De medewerker ziet in Academy of zijn declaratie is ingediend, betaald of afgewezen, en kan hem intrekken zolang HR hem nog niet heeft verwerkt.'
  ] },
  { nummer: '0.48.3', datum: '16-11-2026', titel: 'Leeg document verwijderen', punten: [
    'Klik je op een document dat <b>leeg</b> is (0 bytes, een mislukte upload), dan opent het dashboard geen lege pagina meer. Je krijgt de vraag of het uit het dossier mag.',
    'Na het verwijderen telt een lege <b>loonheffingsverklaring</b> niet meer als ontvangen. Het dossier gaat terug naar <b>Wacht op formulier</b> en de medewerker krijgt weer herinneringen. Dit was het geval bij <b>Cecile Bongers</b>.',
    'Alleen lege documenten kunnen zo worden verwijderd. Het bestand wordt niet echt gewist: in het dossier staat wie het wanneer heeft weggehaald.',
    'Stuit de automatische ronde <b>naar salaris</b> op een leeg document, dan meldt hij dat aan HR als handwerk en niet meer als storing.'
  ] },
  { nummer: '0.48.2', datum: '16-11-2026', titel: 'Loonheffing: alleen "ontvangen" als de loonheffingsverklaring er echt is', punten: [
    'Uploadde iemand via de uploadlink alleen het <b>indiensttredingsformulier</b>, dan zette het dashboard toch <b>Ontvangen</b> aan. Daardoor stonden zij in <b>Klaar voor salaris</b> zonder loonheffingsverklaring, en kregen zij geen herinneringen meer. Dat gebeurde bij <b>Zoë Schrama</b> en <b>Goncagül Aisha Bagcan</b>.',
    'Nu gaat <b>Ontvangen</b> alleen nog aan als de loonheffingsverklaring zelf binnen is. Bij wie het al fout stond, zet de formuliercontrole (elke 4 uur) het automatisch terug. De herinneringen voor de loonheffingsverklaring lopen dan weer.',
    'In <b>Lopende dossiers</b> staan zij nu bij <b>Wacht op formulier</b>, met het label <b>Loonheffing ontbreekt</b> en de knop <b>Herinner</b>. Pas als beide formulieren binnen zijn, schuiven ze door naar Klaar voor salaris.',
    'Ziet de automatische ronde <b>naar salaris</b> zo\'n dossier toch nog, dan staat het in het overzicht aan HR onder "handmatig" met de reden. Het wordt niet meer stil overgeslagen.'
  ] },
  { nummer: '0.48.1', datum: '16-11-2026', titel: 'Eindtijd & afsluiten: ook in het Engels', punten: [
    'De <b>teambrief</b> en de <b>waarschuwing</b> over de eindtijd zijn er nu ook in het <b>Engels</b>. Kies bovenaan in het venster <b>Nederlands</b>, <b>English</b> of (alleen bij de teambrief) <b>Nederlands + English</b> in één mail.',
    'De taal staat al goed: de waarschuwing volgt de taal waarin de medewerker zijn loonheffingsuitnodiging kreeg. Zit er in de winkel iemand met Engels, dan staat de teambrief op Nederlands + English.',
    'Een Engelse waarschuwing krijgt ook een Engelse PDF, mail en knop om voor gezien te tekenen.'
  ] },
  { nummer: '0.48.0', datum: '16-11-2026', titel: 'Nieuw: Eindtijd & afsluiten', punten: [
    'Nieuwe pagina <b>Dossier → Eindtijd &amp; afsluiten</b>: per winkel zie je hoe vaak het team na een <b>sluitdienst</b> (rooster tot 20:00 of later) te laat klaar is, op hoeveel avonden meer dan een half uur, en wat de extra uren kosten. Bron: Shiftbase, of een geüploade Excel-export <i>Urenregistratie</i>.',
    'Per medewerker: sluitdiensten, hoe vaak meer dan 30 minuten te laat, hoe vaak na 22:00, gemiddelde uitloop en de grootste overschrijding. Wie minstens 3 keer én bij minstens de helft van de sluitdiensten meer dan 30 minuten te laat is, staat als <b>voor te dragen</b> gemarkeerd.',
    '<b>✉ Teambrief</b>: brief over de eindtijd en het afsluiten aan de hele winkel, met de cijfers van het team al ingevuld. Iedereen krijgt een eigen mail; de brief komt in het dossier.',
    '<b>⚠ Waarschuwing</b>: persoonlijke schriftelijke waarschuwing met de eigen klokcijfers, als PDF. De zin over het eerdere bericht staat alleen aan als de teambrief via het dashboard is ontvangen; de zin over contractverlenging staat uit bij een vast contract. De waarschuwing komt in het dossier en kan digitaal voor gezien worden getekend.'
  ] },
  { nummer: '0.47.7', datum: '12-11-2026', titel: 'MTO: alleen voor wie al in dienst is', punten: [
    'Wie een contract heeft dat nog moet ingaan, krijgt geen MTO-uitnodiging meer.',
    'Loopt er al een ronde, dan krijgen zij ook geen herinnering; hun uitnodiging vervalt en telt niet mee in de respons.',
    'Bij "Ronde starten" zie je wie om deze reden is overgeslagen.'
  ] },
  { nummer: '0.47.6', datum: '12-11-2026', titel: 'Te doen: winkel bij loonheffingstaken', punten: [
    'Bij <b>Loonheffingsverklaring niet ontvangen</b>, <b>Indiensttredingsformulier ontbreekt</b> en <b>Loonheffingskorting-formulier niet retour</b> staat nu de <b>winkel</b> achter de naam, net als bij de andere taken. De winkel komt uit Shiftbase.'
  ] },
  { nummer: '0.47.5', datum: '09-11-2026', titel: 'Shiftbase-templates: Sla maker met vaste uren', punten: [
    'In <b>Instroom → Shiftbase-templates</b> staan drie nieuwe soorten per winkel: <b>Sla maker vaste uren (bepaalde tijd)</b>, <b>Verlenging Sla maker vaste uren</b> en <b>Sla maker vaste uren voor onbepaalde tijd</b>.',
    'Ze bevatten het Shiftbase-veld <b>uren per week</b>, zodat Shiftbase bij het genereren om het aantal uren vraagt. De oproep-bepalingen (beschikbaar houden, oproep 4 dagen vooraf, artikel 7:628 lid 5) zijn vervangen door een vaste arbeidsomvang volgens rooster, met meeruren tegen het uurloon. Verder gelijk aan de gewone Sla maker-templates (uurloon, vakantie, ziekte, huisregels).',
    'Eenmalig per winkel downloaden en in Shiftbase uploaden als nieuw template.'
  ] },
  { nummer: '0.47.4', datum: '06-11-2026', titel: 'Vaste winkel: correctie als het Shiftbase-team afwijkt', punten: [
    '<b>Anita Sposito</b> staat nu bij <b>Haarlemmerdijk</b>. In Shiftbase zit ze in het team Westerstraat omdat ze daar is ingewerkt; dat team bepaalde tot nu toe haar winkel in het dashboard (takenlijst, winkelfilter, winkelmail, MTO-groep).',
    'Algemeen: zit iemand in meerdere winkelteams, dan telt voortaan de winkel van het <b>huidige contract</b> in Shiftbase. Voor uitzonderingen zoals Anita is er een vaste correctielijst; haal haar daar weg zodra ze in Shiftbase alleen nog in het team Haarlemmerdijk zit.'
  ] },
  { nummer: '0.47.3', datum: '06-11-2026', titel: 'Indienst ontbreekt: zichtbaar in Lopende dossiers', punten: [
    'Is de loonheffing binnen maar het <b>indiensttredingsformulier</b> nog niet (zoals bij Zuzanna Szewczuk en Febe Hout), dan staat het dossier nu weer in <b>Lopende dossiers → Instroom · loonheffing → Wacht op formulier</b>, met het label <b>Indienst ontbreekt</b> en de knop <b>📨 Herinner indienst</b>. Ook als de loonheffing al eerder naar salaris ging.',
    'Het blijft daar staan zolang de uitnodiging niet ouder is dan 60 dagen (zelfde termijn als de automatische herinneringen). Zodra het formulier binnen is, schuift het door naar <b>Klaar voor salaris</b>.'
  ] },
  { nummer: '0.47.2', datum: '05-11-2026', titel: 'Herinnering alleen voor het indiensttredingsformulier', punten: [
    'Mist alleen het <b>indiensttredingsformulier</b> (status <b>Half · indienst mist</b>), dan staat er bij Loonheffing en in het dossier een knop <b>📨 Herinner indienst</b>. De medewerker krijgt een korte mail (NL + EN) met alleen de persoonlijke link naar het online formulier.',
    'De automatische indienst-herinnering (max. 3 keer, om de 3 dagen) slaat dossiers niet meer over die al naar salaris gingen. Vóór 03-11 kon een dossier zonder indiensttredingsformulier naar Mahdia gaan; die medewerkers kregen daardoor geen herinnering. Komt het formulier daarna binnen, stuur het dossier dan nog een keer met <b>→ Salaris</b>.'
  ] },
  { nummer: '0.47.1', datum: '05-11-2026', titel: 'Fooiverdeling: uit dienst gemarkeerd, PDF zonder verdeelsleutel', punten: [
    'Medewerkers die inmiddels <b>uit dienst</b> zijn krijgen een rood label "uit dienst per [datum]" in de tabel, de PDF en de CSV, plus een melding, zodat de winkel kan afspreken hoe zij hun <b>contante</b> fooi krijgen.',
    'De PDF per winkel toont de verdeelsleutel tussen Ceintuurbaan/Westerstraat en Middenweg/Haarlemmerdijk niet meer; die staat alleen nog in het dashboard.'
  ] },
  { nummer: '0.47.0', datum: '05-11-2026', titel: 'Fooiverdeling: PDF per winkel', punten: [
    'In <b>Fooiverdeling</b> staat achter elke winkel een knop <b>📄 PDF</b>: de verdeling van die winkel op A4 (fooi, uren, fooi per uur, bij Ceintuur/Midden de verdeelsleutel, en per medewerker uren, aandeel en fooi).',
    '<b>📄 PDF per winkel</b> bovenaan maakt in één keer een zip met een PDF per winkel.',
    'Is de maand nog niet vastgelegd, dan staat er duidelijk <b>CONCEPT</b> op de PDF en in de bestandsnaam.'
  ] },
  { nummer: '0.46.2', datum: '05-11-2026', titel: 'Fooiverdeling: omzet automatisch uit Shiftbase', punten: [
    'De omzet van Ceintuurbaan, Westerstraat, Middenweg en Haarlemmerdijk komt nu automatisch uit <b>Shiftbase</b> (de gerealiseerde omzet die daar elke dag vanuit de kassa wordt gezet). Er is geen extra Supabase-sleutel meer nodig.',
    'Lukt dat niet, dan kun je de omzet nog steeds zelf invullen.'
  ] },
  { nummer: '0.46.1', datum: '05-11-2026', titel: 'Fooiverdeling: lege omzetvelden duidelijker', punten: [
    'Mislukt het ophalen van de omzet, dan zegt de melding nu wat er mis is (verkeerd project of sleutel geweigerd). Een URL die eindigt op /rest/v1 werkt ook.',
    'Zolang de omzetkoppeling niet is ingesteld, staan de lege omzetvelden van Ceintuurbaan, Westerstraat, Middenweg en Haarlemmerdijk nu oranje met "nog invullen" (eerder leek "0,00" al een ingevuld bedrag).'
  ] },
  { nummer: '0.46.0', datum: '05-11-2026', titel: 'Nieuw: Fooiverdeling', punten: [
    'Nieuwe tab <b>In dienst → Fooiverdeling</b>. Plak de tabel uit de maandmail van Jop, en het dashboard vult de fooi per pot zelf in.',
    '<b>Ceintuur BV</b> (Ceintuurbaan + Westerstraat) en <b>Midden BV</b> (Middenweg + Haarlemmerdijk) worden naar winkel verdeeld met <b>50% uren / 50% omzet</b>, net als het Excel-template. Omzet komt automatisch uit het omzetdashboard, uren uit Shiftbase.',
    'Daarna per winkel per medewerker <b>naar rato van de geklokte uren</b> (iedereen, ook store managers). Werkte iemand in twee winkels, dan krijgt hij uit allebei een deel.',
    '<b>Vastleggen</b> bevriest de verdeling; <b>📥 CSV</b> geeft een lijst per medewerker met BV, uren en bedrag.'
  ] },
  { nummer: '0.45.3', datum: '05-11-2026', titel: 'Dossier toont ook gearchiveerde overplaatsingen en loonheffing', punten: [
    'In het medewerkersdossier staan nu ook <b>gearchiveerde</b> overplaatsingen/standplaatswijzigingen en loonheffingsdossiers, met "gearchiveerd" en de datum in de status. Voorheen verdwenen ze uit het dossier zodra de rij in de tab werd gearchiveerd. Zo stond de overplaatsing van Ilia Pellapaisiotou (Ceintuur → Zuidas per 01-09-2026, verstuurd 30-07-2026) niet meer in haar dossier: die is op 21-10-2026 gearchiveerd.'
  ] },
  { nummer: '0.45.2', datum: '05-11-2026', titel: 'Lege uploads worden geweigerd', punten: [
    '<b>→ Salaris</b> gaf bij Cecile Bongers een foutmelding van de mailserver (Resend 422). Oorzaak: haar geüploade loonheffingsverklaring is <b>leeg aangekomen (0 bytes)</b>. Nu zegt het dashboard dat in gewone taal, met wat je kunt doen.',
    'Een upload die leeg aankomt wordt voortaan meteen geweigerd, zodat de medewerker het direct opnieuw probeert.'
  ] },
  { nummer: '0.45.1', datum: '05-11-2026', titel: 'Offboarding: uit Shiftbase verwijderd = einddatum geregeld', punten: [
    'Staat iemand met een open offboarding-checklist <b>niet meer in Shiftbase</b>, dan vinkt het dashboard het punt <b>Laatste werkdag + einddatum in Shiftbase gezet</b> automatisch af (door: systeem). In de takenlijst staat dan "niet meer in Shiftbase". De andere punten (verlof, salaris, spullen, toegang, getuigschrift, exit) blijven gewoon open tot je ze afvinkt of de checklist afrondt.'
  ] },
  { nummer: '0.45.0', datum: '04-11-2026', titel: 'Loonheffingskorting wijzigen: alleen de digitale loonheffingsverklaring', punten: [
    'De mail van <b>In dienst → Loonheffingskorting</b> (aanzetten, uitzetten, wijzigen) stuurt de medewerker nu naar de <b>online loonheffingsverklaring</b>, zonder indiensttredingsformulier. Gegevens staan al klaar, Ja/Nee en de ingangsdatum zijn vooraf gekozen volgens het verzoek. Downloaden, printen en uploaden is niet meer nodig; het papieren formulier uploaden kan nog wel.',
    'De ondertekende PDF komt in het dossier loonheffingskorting (staat dan op Retour) en gaat via <b>→ Salaris</b> naar Mahdia zoals altijd. Kiest de medewerker iets anders dan gevraagd (bijv. Ja in plaats van Nee), dan staat dat in het logboek.',
    'De uitnodiging bij <b>Instroom → Loonheffing</b> blijft voor nieuwe medewerkers: indiensttredingsformulier + loonheffingsverklaring.'
  ] },
  { nummer: '0.44.4', datum: '04-11-2026', titel: 'Dossier en checklist werken ook als iemand uit Shiftbase is verwijderd', punten: [
    'Is een medewerker al uit Shiftbase verwijderd (zoals Alexandre Goncalves), dan gaf <b>Checklist</b> of <b>Dossier</b> de melding "Geef id, naam of e-mail op." Nu zoekt het dossier dan verder op naam en e-mail, zodat je de offboarding-checklist gewoon kunt aftekenen. Bovenaan staat dan "niet gevonden in Shiftbase".'
  ] },
  { nummer: '0.44.3', datum: '04-11-2026', titel: 'Academy: geen taken meer voor vertrekkers', punten: [
    'Wie al een <b>ontslag- of aanzeggingsdossier</b> heeft (einddatum nog niet voorbij), staat niet meer in de Academy-taken: nooit ingelogd, welkomstcollectie niet af, certificaat verlopen en aftekenen. Zo stond Iris Hunneche (Westerstraat, uit dienst 28-11-2026) nog bij "nooit ingelogd". De Academy-cijfers per winkel blijven ongewijzigd.'
  ] },
  { nummer: '0.44.2', datum: '04-11-2026', titel: 'Indiensttredingsformulier: Sla makers altijd 0 uur', punten: [
    'Bij <b>Sla makers</b> staat het aantal uren per week in het online indiensttredingsformulier vast op <b>0 (oproepcontract)</b>; de medewerker kan het niet meer zelf invullen. Zo komt er geen afwijkend getal (zoals 8) meer in de PDF voor de salarisadministratie.',
    'Bij (junior) store managers, supervisors en kantoorfuncties blijft het veld gewoon in te vullen. Ook de server zet het voor Sla makers op 0, dus het werkt ook als iemand de functie aanpast.'
  ] },
  { nummer: '0.44.1', datum: '04-11-2026', titel: 'Advies van de store manager goed leesbaar in de takenlijst', punten: [
    'Bij proeftijd- en verlengingstaken staat het advies van de store manager nu op een <b>eigen regel</b> met een gekleurd label (groen = doorgaan, oranje = twijfel, rood = stoppen), plus de toelichting voluit. Voorheen stond het achteraan de grijze regel en werd het afgekapt.'
  ] },
  { nummer: '0.44.0', datum: '04-11-2026', titel: 'Loonheffingsverklaring digitaal invullen en ondertekenen', punten: [
    'Nieuwe medewerkers vullen de <b>loonheffingsverklaring online</b> in en ondertekenen met hun vinger of muis. Het formulier vraagt precies wat het model van de Belastingdienst vraagt (BSN, naam en voorletters, geboortedatum, adres, land en regio bij buitenland, loonheffingskorting ja/nee en vanaf wanneer). Na het indiensttredingsformulier gaan ze er met één knop heen, met hun gegevens al ingevuld.',
    'De PDF heeft de indeling van het model, met de handtekening en een <b>bewijsspoor</b> (tijd, IP, browser, SHA-256, modelversie). Hij komt als <b>Loonheffing</b> in het dossier, het dossier staat op Ontvangen en hij gaat samen met het indiensttredingsformulier naar Mahdia. Wijkt het BSN af van het indiensttredingsformulier, dan staat dat in het logboek.',
    'De welkomstmail en de herinnering linken nu naar het online formulier. Een papieren formulier uploaden kan nog steeds.',
    '<b>Elke maandag</b> kijkt het dashboard of de Belastingdienst een nieuwe versie van het model heeft gepubliceerd (nu: LH 008 - 2Z*12FOL). Zo ja: een mail aan Mischa, Jodi en Ymke en een oranje balk bij Loonheffing met <b>Nieuwe versie overnemen</b> (beheerder). Lukt de controle 3 weken op rij niet, dan komt daar ook een mail over.'
  ] },
  { nummer: '0.43.7', datum: '04-11-2026', titel: 'Contractduur leesbaar: maanden en dagen', punten: [
    'De duur van de contractketen staat nu als <b>20 mnd 12 dgn</b> in plaats van "20,4 mnd" (dat was 20 maanden en 0,4 van een maand). Geldt voor de takenlijst, het dossier, Contractverlenging en de contractmail aan HR.'
  ] },
  { nummer: '0.43.6', datum: '04-11-2026', titel: 'Herstel: dossiers openen weer', punten: [
    'Sinds versie 0.42.0 gaven het medewerkersdossier en de dossier-PDF een foutmelding (502). Opgelost. De automatische controle vóór elke oplevering test nu ook of elke serverfunctie goed laadt, zodat dit niet meer onopgemerkt kan gebeuren.'
  ] },
  { nummer: '0.43.5', datum: '04-11-2026', titel: 'Te doen: geen weekendtaken meer voor Zuidas', punten: [
    'De takenlijst liet nog weekendbeschikbaarheid-taken voor Zuidas zien uit de run van afgelopen maandag (van vóór de aanpassing). Die worden nu direct weggefilterd, zonder te wachten op de volgende run.'
  ] },
  { nummer: '0.43.4', datum: '04-11-2026', titel: 'Exit-survey: bij dubbele dossiers telt het nieuwste', punten: [
    'Heeft iemand meerdere ontslagdossiers (bijv. oude testdossiers), dan toont <b>Uit dienst</b> bij de exit-survey nu het dossier met de <b>nieuwste einddatum</b>. Voorheen won het eerste dossier in de tabel; daardoor stond Jodi Ko er met een testdossier van juni in plaats van haar vertrek op 13-11-2026.'
  ] },
  { nummer: '0.43.3', datum: '04-11-2026', titel: 'Exit-survey: geen dossiers zonder einddatum meer in de lijst', punten: [
    'Dossiers zonder einddatum (test- of voorbeeldbrieven) staan niet meer in <b>Uit dienst</b> bij de exit-survey. Daardoor stond Ymke er ten onrechte tussen.'
  ] },
  { nummer: '0.43.2', datum: '04-11-2026', titel: 'Exit-survey: niemand meer onzichtbaar door de schrijfwijze van de einddatum', punten: [
    'De lijst <b>Vertrokken medewerkers</b> bij de exit-survey las de einddatum uit het ontslagdossier alleen als 30-11-2026. Stond er 30.11.2026, 30/11/2026 of 30 november 2026, dan viel iemand stilletjes weg. Nu worden al die schrijfwijzen herkend, ook door de automatische uitnodiging na de laatste werkdag.',
    'Ontdubbelen gaat nu op <b>naam</b> in plaats van op e-mailadres. Had een ander dossier hetzelfde mailadres (bijv. een HR-adres als jodi@ilovesla.com bij een test of een medewerker zonder eigen mail), dan viel iemand weg uit de lijst of kreeg geen automatische uitnodiging. Dat gebeurde bij Jodi Ko.',
  ] },
  { nummer: '0.43.1', datum: '04-11-2026', titel: 'MTO: logistiek samen met keuken', punten: [
    'Logistiek (2 medewerkers) telt in de MTO samen met de keuken als zone <b>Keuken &amp; logistiek</b>. Zo komt de zone wél boven de anonimiteitsgrens van 4 reacties. Zones: Kantoor (HQ) en Keuken &amp; logistiek; daarnaast de 11 winkels.'
  ] },
  { nummer: '0.43.0', datum: '04-11-2026', titel: 'MTO: keuken en logistiek apart, net als kantoor', punten: [
    'In de MTO zijn er nu <b>11 winkels</b> en <b>3 zones</b>: Kantoor (HQ), Keuken en Logistiek. De zones tellen niet mee in <b>Winkels</b>, het SLA-totaal en de tabel Per winkel, en hebben elk een eigen knop en een eigen regel in de groepentabel en de PDF.',
    'Geldt ook voor de lopende ronde en eerdere rondes. Een zone wordt pas getoond vanaf 4 reacties (anonimiteit).'
  ] },
  { nummer: '0.42.1', datum: '03-11-2026', titel: 'Locatie in de loonheffingstabel', punten: [
    'In <b>Instroom → Loonheffing</b> staat onder de naam nu de <b>locatie</b> (📍 winkel uit Shiftbase). Staat iemand nog niet in Shiftbase, dan zie je dat er ook.'
  ] },
  { nummer: '0.42.0', datum: '03-11-2026', titel: 'Salarissen in contracten op maat afgeschermd', punten: [
    'De salarissen in <b>contracten op maat</b> zijn alleen nog zichtbaar voor <b>Jop, Ymke en Mischa</b>. Voor anderen staat er <b>€ •••</b> in het overzicht, is de contracttekst (ook in Vrije brieven, het dossier en de dossier-PDF) niet te zien, werkt "Opnieuw gebruiken" niet en kan het ondertekende contract niet worden geopend.',
    'De afscherming gebeurt op de server, dus ook niet via de browser te omzeilen. Een nieuw contract op maat opstellen en versturen kan iedereen met HR-toegang nog wel.'
  ] },
  { nummer: '0.41.1', datum: '03-11-2026', titel: 'Uitbetaling loon: Store Managers aan het einde van de maand', punten: [
    'Store Managers en Junior Store Managers (vastloners, maandsalaris) krijgen hun loon <b>aan het einde van de maand</b>; Sla makers (uurloon) <b>rond de 14e van de volgende maand</b>. Aangepast in de Shiftbase-templates (nieuw + verlenging SM en Junior SM) en in Contract op maat.',
    'Contract op maat kijkt naar het loon: maandsalaris = einde van de maand, uurloon = rond de 14e. Bij fasering met beide staat het per fase in het contract.',
    'Download de Shiftbase-templates voor (Junior) Store Managers opnieuw en upload ze in Shiftbase.'
  ] },
  { nummer: '0.41.0', datum: '03-11-2026', titel: 'Contract op maat: Sla maker en Junior SM, werkgever tekent digitaal', punten: [
    '<b>Basis-template kiezen:</b> Store Manager, Junior Store Manager of Sla maker. De tekst volgt de Shiftbase-template van die functie. Kiezen vult functie, referentiefunctie (A.5.I / A.4.I / A.3.I), contractvorm, loon en opzegtermijn alvast in.',
    'Sla maker (nulurencontract): "indien opgeroepen", de oproepregels (beschikbaar 09.00–22.00, oproep 4 dagen vooraf), artikel 7:628 lid 5 BW (eerste 6 maanden alleen loon voor gewerkte uren) en all-in vakantie (9,6 procent maandelijks uitbetaald).',
    '<b>Werkgever tekent digitaal</b> (standaard aan): de handtekening van Jop staat met de datum van versturen op het contract, in plaats van een lege lijn. De medewerker tekent daarna zoals altijd digitaal.'
  ] },
  { nummer: '0.40.0', datum: '03-11-2026', titel: 'Toegang zelf beheren', punten: [
    '<b>Beheer → Toegang &amp; log (AVG)</b> heeft bovenaan nu <b>Wie heeft toegang</b>: alle accounts met rol, status en wanneer ze voor het laatst inlogden.',
    'Een beheerder kan iemand <b>toegang geven</b> (naam, @ilovesla.com-adres, rol HR / Beheerder / Keuken), de <b>rol wijzigen</b> of toegang <b>uitzetten</b>. Dit werkt direct; geen SQL meer nodig.',
    'Veilig: alleen @ilovesla.com, je kunt jezelf niet uitzetten of je beheerdersrol afnemen, en er blijft altijd minimaal één beheerder. Elke wijziging staat in het logboek.'
  ] },
  { nummer: '0.39.0', datum: '03-11-2026', titel: 'Indiensttredingsformulier: herinnering, status Half en knop op de uploadpagina', punten: [
    '<b>Nieuwe herinnering:</b> is de loonheffingsverklaring binnen maar het indiensttredingsformulier nog niet, dan krijgt de medewerker (NL + EN) een korte mail met alleen de persoonlijke link naar het <b>online formulier</b>. Max. 1 per 3 dagen en max. 3 keer; daarna een rode taak "zelf contact opnemen". Alleen voor uitnodigingen van de laatste 60 dagen. Loopt mee met de dagelijkse loonheffingscheck (09:00).',
    '<b>Status Half:</b> in de kolom Formulier staat nu <b>Ontvangen</b> (beide documenten), oranje <b>Half · indienst mist</b> of <b>Half · loonheffing mist</b>, of <b>Wacht</b>.',
    '<b>Uploadpagina loonheffing:</b> bovenaan staat nu een knop <b>Online invullen</b> voor het indiensttredingsformulier (stap 1), daaronder het uploaden van de loonheffingsverklaring (stap 2). Is het formulier al online ontvangen, dan staat er een groen vinkje.'
  ] },
  { nummer: '0.38.5', datum: '03-11-2026', titel: 'Weekendbeschikbaarheid: Zuidas telt niet mee', punten: [
    'Zuidas is in het weekend gesloten. Medewerkers van Zuidas komen daarom niet meer in de check <b>Weekendbeschikbaarheid</b> (net als HQ). Bestaande taken voor Zuidas verdwijnen bij de volgende run (maandag 09:45) of direct via <b>Droogloop/Nu echt draaien</b>.'
  ] },
  { nummer: '0.38.4', datum: '03-11-2026', titel: 'Uploadlink loonheffing met link naar het online indiensttredingsformulier', punten: [
    'Loonheffing: <b>🔗 Uploadlink</b> kopieert nu ook de persoonlijke link naar het <b>online indiensttredingsformulier</b>, handig voor wie nog een oude mail met de Excel-link heeft.'
  ] },
  { nummer: '0.38.3', datum: '03-11-2026', titel: 'Indiensttredingsformulier: nooit gegevens van een ander tonen', punten: [
    'Het oude <b>Excel-indiensttredingsformulier</b> (link in uitnodigingen van 16 t/m 29 oktober) bevatte per ongeluk de gegevens van een medewerker. Het bestand is nu echt leeg.',
    'Het online indiensttredingsformulier vult alleen nog eerdere antwoorden in als HR het formulier <b>retour</b> heeft gestuurd, en nooit als dat eerdere formulier op een andere naam staat. Zo kan een medewerker niet meer de gegevens van een collega zien.',
    'Nieuwe controle: staat het formulier op een <b>andere naam</b> dan het dossier (bijv. omdat iemand anders de link gebruikte), dan krijg je het rode label <b>Formulier op een andere naam</b>. Het gaat dan niet naar salaris, en ✓ Akkoord kan dit niet wegklikken.'
  ] },
  { nummer: '0.38.2', datum: '03-11-2026', titel: 'Indiensttredingsformulier verplicht naar salaris', punten: [
    'Loonheffing gaat alleen nog naar Mahdia als <b>beide</b> documenten binnen zijn: de loonheffingsverklaring én het indiensttredingsformulier. Geldt voor de automatische run (ma + do) en voor de knop <b>→ Salaris</b>.',
    'Is alleen de loonheffingsverklaring binnen, dan staat de medewerker in het HR-overzicht van de salarisrun onder <b>handmatig</b> met de reden "indiensttredingsformulier ontbreekt", en in de pijplijn bij Klaar voor salaris met het rode label <b>Indienst ontbreekt</b>.'
  ] },
  { nummer: '0.38.1', datum: '03-11-2026', titel: 'Vakantiepiek-alert nu ook voor de kerstvakantie', punten: [
    'De zomerpiek-check heet nu <b>Vakantiepiek: zomer &amp; kerst</b>. Van <b>oktober t/m 24 december</b> krijgt HR elke maandag een mail met de winkels waar in de kerstvakantie (weken van half december t/m begin januari) ≥20% van de bezetting tegelijk vrij heeft (goedgekeurd + aangevraagd). Rood = ≥30%.',
    'Kijkt over de jaargrens heen: de eerste week van januari telt mee. Maart t/m juli blijft de zomercheck zoals hij was.'
  ] },
  { nummer: '0.38.0', datum: '03-11-2026', titel: 'MTO: kantoor apart en ronde verlengen · nieuwe vertrouwenspersonen', punten: [
    'Contract op maat: de duur staat standaard op <b>7 maanden</b> (eerste contract). Voor een verlenging pas je hem aan naar 12 of 16.',
    'MTO: bij een lopende ronde staat de knop <b>Langer laten lopen</b>. Kies een nieuwe sluitdatum (maximaal 60 dagen na de start); de ronde sluit dan pas op die dag.',
    'MTO: <b>kantoor (HQ)</b> is een eigen groep. De knop <b>Winkels</b> (voorheen Iedereen) en het SLA-totaal gaan nu alleen over de winkels; kantoor heeft een eigen knop <b>Kantoor (HQ)</b> en een eigen regel in de groepentabel en de PDF. Geldt ook voor de lopende ronde en eerdere rondes. Kantoor wordt pas getoond vanaf 4 reacties (anonimiteit).',
    'De <b>vertrouwenspersonen</b> in de huisregels zijn nu <b>Lisa</b> (lisa@ilovesla.com) en <b>Siska</b> (siska@ilovesla.com). Dit geldt voor alle Shiftbase-templates en voor Contract op maat. Download de Shiftbase-templates opnieuw en upload ze in Shiftbase.'
  ] },
  { nummer: '0.37.0', datum: '03-11-2026', titel: 'Ontvangers van de automatische checks zelf beheren', punten: [
    'Beheer → Signaleringen: elke check die een mail aan HR stuurt, toont nu de <b>ontvangers</b>. Een beheerder kan daar een mailadres <b>toevoegen</b> (typ het adres en druk op Enter) of met het kruisje <b>verwijderen</b>. Minimaal één ontvanger blijft altijd staan.',
    'Bovenaan staat een aparte kaart <b>Keuken-meldingen</b>: meldingen over keukenmedewerkers gaan naar die adressen (nu Jop).',
    'Is een lijst aangepast, dan zie je het label <b>aangepast</b> en kun je met <b>Standaard herstellen</b> terug naar de oorspronkelijke adressen. Elke wijziging staat in het logboek.'
  ] },
  { nummer: '0.36.2', datum: '02-11-2026', titel: 'Winkelmail van één winkel opnieuw versturen', punten: [
    'Beheer → Winkelmail: nieuwe knop "Nu versturen" per winkel. Stuurt het weekoverzicht van die winkel direct naar het opgeslagen mailadres, ook buiten maandag en ook in de proefstand. Handig als een adres verkeerd stond.'
  ] },
  { nummer: '0.36.1', datum: '30-10-2026', titel: 'Tijd tot eerste dienst in Scorekaart en onder Instroom', punten: [
    '<b>Dagen tot eerste dienst</b> staat nu als indicator in de <b>Scorekaart</b> en in het <b>HR-maandrapport</b> (PDF en mail): per maand, vorige maand, verschil, 12 maanden en per winkel, vergeleken met het SLA-gemiddelde. Hier tellen ook medewerkers mee die alweer vertrokken zijn.',
    'De details per medewerker staan op een eigen pagina: <b>Instroom → Tijd tot eerste dienst</b> (berekent vanzelf bij openen). Het blok is van het Overzicht verhuisd.'
  ] },
  { nummer: '0.36.0', datum: '30-10-2026', titel: 'Instroom-KPI: tijd tot eerste dienst', punten: [
    'Op het Overzicht staat onder Lopende dossiers het blok <b>Instroom: tijd tot eerste dienst</b>. Kies een datum en klik <b>Bereken</b>: je ziet hoeveel dagen er gemiddeld (en als mediaan) zitten tussen de indienstdatum in Shiftbase en de eerste geroosterde dienst, per winkel en per medewerker.',
    'Ook zichtbaar: wie nog <b>geen dienst</b> heeft, en wie al een dienst had <b>vóór de indienstdatum</b> (gewerkt of gepland voordat het contract liep). Alleen medewerkers die nu in dienst zijn tellen mee.'
  ] },
  { nummer: '0.35.6', datum: '30-10-2026', titel: 'Te doen klopt met de pijplijn + winkel bij de naam', punten: [
    '<b>Loonheffingsverklaring niet ontvangen</b> verdwijnt nu meteen uit Te doen zodra de verklaring binnen is. Voorheen bleef de taak staan tot de volgende automatische check (bijv. bij Danique, die al bij Klaar voor salaris stond).',
    'In de pijplijn (Instroom, Uitstroom, Overplaatsing) staat de <b>winkel</b> nu naast de naam van de medewerker.'
  ] },
  { nummer: '0.35.5', datum: '30-10-2026', titel: 'Indiensttredingsformulier: "Klopt dit?"-waarschuwingen', punten: [
    'Het formulier vraagt nu om bevestiging bij antwoorden die kunnen kloppen maar opvallen: <b>jonger dan 16 of 67+</b>, een <b>startdatum</b> meer dan 2 weken geleden of meer dan 3 maanden vooruit, <b>meer dan 38 uur</b> per week, een <b>buitenlands IBAN of adres</b>, en een <b>tikfout in het maildomein</b> (bijv. gmial.com → "Bedoel je gmail.com?").',
    'De medewerker vinkt "Ja, dit klopt" aan en kan dan versturen. Wat bevestigd is, zie je in de controle als blauw label <b>Medewerker bevestigde: …</b>.'
  ] },
  { nummer: '0.35.4', datum: '30-10-2026', titel: 'Geen TWV bij SLA', punten: [
    'SLA vraagt geen tewerkstellingsvergunning (TWV) aan. Staat op het verblijfsdocument dat een TWV nodig is, of dat werken niet is toegestaan, dan krijg je het rode label <b>niet in dienst nemen</b>. Daar kun je geen akkoord op geven; klopt de aantekening niet, stuur het formulier dan retour.',
    'Ook een <b>studievergunning</b> wordt rood, want studenten van buiten de EU mogen meestal alleen met een TWV werken. Staat er toch "arbeid vrij toegestaan" op, dan wordt het oranje: controleer het originele document.',
    'De medewerker ziet in het formulier meteen een vriendelijke melding dat starten met zo\'n document niet mogelijk is, en kan het formulier gewoon versturen zodat HR contact opneemt.'
  ] },
  { nummer: '0.35.3', datum: '30-10-2026', titel: 'Verblijfsdocument bij nationaliteit buiten de EU', punten: [
    'Kiest een nieuwe medewerker een nationaliteit van buiten de EU/EER/Zwitserland, dan vraagt het formulier om het <b>verblijfsdocument</b>: soort document, wat er bij "Arbeid" op staat, geldig tot, of het een studievergunning is, en een foto van de voor- en achterkant. Een buitenlands paspoort (de kopie-ID bij het contract) zegt niet of iemand mag werken.',
    'In de controle bij Klaar voor salaris zie je wat het betekent: <b>origineel controleren</b> (arbeid vrij toegestaan), <b>TWV nodig</b>, <b>mag niet werken</b>, <b>document ontbreekt of verloopt vóór de start</b>, <b>Oekraïne: melding bij UWV</b>, of een <b>student met meer dan 16 uur</b>. Rood houdt salaris tegen tot je akkoord geeft.',
    'In het dossier staan de gegevens en de foto\'s. Verloopt een document binnen 60 dagen en is de medewerker nog in dienst, dan komt er een taak in <b>Te doen</b> (Mensen &amp; verzuim). De foto\'s vallen onder de bestaande bewaartermijn van geüploade documenten.'
  ] },
  { nummer: '0.35.2', datum: '30-10-2026', titel: 'Indiensttredingsformulier: logische controles', punten: [
    '<b>Voor de medewerker:</b> het formulier controleert nu of antwoorden logisch zijn: geboortedatum niet in de toekomst, startdatum niet vóór de 13e verjaardag, geen cijfers in naam of woonplaats, en voorletters die bij de voornaam passen (met een roepnaam kan de medewerker aanvinken dat het klopt).',
    'Bij <b>postcode + huisnummer</b> vult het formulier straat en woonplaats automatisch in via het Kadaster. Een postcode die niet bestaat of niet bij de woonplaats hoort, komt er niet meer door. Nationaliteit is een keuzelijst.',
    '<b>Voor HR:</b> bij Klaar voor salaris en op de tab Loonheffing staan labels als het formulier afwijkt van Shiftbase (vestiging, startdatum, uren, geboortedatum), bij een medewerker jonger dan 18, een nationaliteit buiten de EU/EER (verblijfsdocument controleren, Wet arbeid vreemdelingen) of een BSN dat al bij iemand anders bekend is.',
    'Onder <b>⋯</b> staat per label <b>↩ Retour</b> met de reden al ingevuld, of <b>✓ Akkoord</b> als Shiftbase het fout heeft. Oranje en rode labels houden het automatisch versturen naar salaris tegen tot je een keuze maakt.',
    'Op de tab Loonheffing zie je hoeveel formulieren er de afgelopen 30 dagen zijn ingevuld en retour gestuurd, en bij welke velden medewerkers het vaakst een foutmelding kregen. Alleen veldnamen worden bewaard, nooit de ingevulde waarden. Van het BSN wordt alleen een onomkeerbare vingerafdruk bewaard.'
  ] },
  { nummer: '0.35.1', datum: '30-10-2026', titel: 'Indiensttredingsformulier retour sturen', punten: [
    'Klopt er iets niet in een ingeleverd indiensttredingsformulier (bijv. <b>vestiging "Amsterdam"</b>)? Klik bij Overzicht → Klaar voor salaris (onder ⋯) of op de tab Loonheffing op <b>↩ Indienst retour</b>. Vink aan wat er moet worden aangepast en schrijf een korte reden; er zijn snelknoppen voor vestiging, startdatum en uren.',
    'De medewerker krijgt een mail met jouw reden en een link naar het online formulier. De velden die je aanwees zijn oranje gemarkeerd; de rest staat al ingevuld (BSN en IBAN vullen ze opnieuw in). Bij de vestiging moeten ze bewust opnieuw kiezen.',
    'Zolang het formulier retour is, staat het in de nieuwe stap <b>Indienst retour</b> en gaat het dossier niet naar salaris, ook niet automatisch. Komt het aangepaste formulier binnen, dan staat het vanzelf weer bij Klaar voor salaris. Met <b>Herinner</b> stuur je de vraag nog eens; met <b>Retour intrekken</b> keur je het oude formulier toch goed.'
  ] },
  { nummer: '0.35.0', datum: '30-10-2026', titel: 'Indiensttredingsformulier digitaal', punten: [
    'Nieuwe medewerkers vullen het indiensttredingsformulier nu <b>online</b> in via een persoonlijke link in de welkomstmail (stap 1), in het Nederlands of Engels. Het Excel-bestand is niet meer nodig.',
    'De vestiging kiezen ze uit een vaste lijst: alle eigen winkels plus HQ. Dus geen "Amsterdam" meer. De BV wordt er automatisch bij gezet.',
    'Het formulier controleert BSN (11-proef), IBAN, e-mail, telefoonnummer en datums meteen. Vestiging, startdatum en functie staan al ingevuld als de medewerker al in Shiftbase staat.',
    'Na versturen komt er automatisch een nette PDF in het dossier (Loonheffingsverklaring → Indiensttreding) en gaat die mee naar de salarisadministratie. In het dossier zie je de gegevens ook in één oogopslag. BSN en IBAN staan alleen in de PDF, niet in het logboek.'
  ] },
  { nummer: '0.34.10', datum: '30-10-2026', titel: 'Geen check meer op uitdienstdatum Shiftbase', punten: [
    'De meldingen <b>Geen uitdienstdatum in Shiftbase</b> en <b>Uitdienstdatum Shiftbase wijkt af</b> zijn weg. Bij ontslag wordt in Shiftbase geen aparte uitdienstdatum gezet; die datum hoort alleen bij een aflopend contract.',
    'De einddatum in het dossier is leidend. Een dossier gaat daardoor ook niet meer onnodig vast op deze melding voordat het automatisch naar salaris gaat.'
  ] },
  { nummer: '0.34.9', datum: '30-10-2026', titel: 'Te doen op datum', punten: [
    'De taken in <b>Te doen</b> staan nu per groep op datum: de vroegste deadline bovenaan (bijv. bij Contracten &amp; verlengingen de datum van <i>besluit nodig vóór</i>).',
    'Taken zonder datum staan onderaan hun groep; een urgente (rode) taak zonder datum telt als vandaag en staat dus bovenaan.'
  ] },
  { nummer: '0.34.8', datum: '29-10-2026', titel: 'Aftekenen observaties tijdelijk uit Te doen', punten: [
    'De meldingen <b>Aftekenen: SLA Maker … te laat</b> staan niet meer in Te doen. De store managers weten nog niet dat zij deze observaties in de Academy moeten aftekenen.',
    'In het dossier en in de Academy blijft de status zichtbaar. Zodra de store managers zijn ingelicht, gaat de melding met één instelling weer aan.'
  ] },
  { nummer: '0.34.7', datum: '29-10-2026', titel: 'Te doen: alleen echte acties', punten: [
    'De meldingen <b>Shiftbase aanvullen: adres/functie ontbreekt</b> staan niet meer in <b>Te doen</b> op het Overzicht. Ze verdrongen de taken met een deadline.',
    'Je vindt ze nog in het maandelijkse datakwaliteitsrapport (1e van de maand) en bij <b>Signaleringen</b>. Onderaan Te doen staat hoeveel profielen nog onvolledig zijn.'
  ] },
  { nummer: '0.34.6', datum: '29-10-2026', titel: 'Contract op maat: opnieuw gebruiken', punten: [
    'Bij <b>Verstuurde contracten op maat</b> staat per contract de knop <b>Opnieuw gebruiken</b>. Die zet het contract terug in het formulier, zodat je een fout (bijv. een verkeerd IBAN) kunt verbeteren en het opnieuw kunt versturen.',
    'BSN en IBAN staan om privacyredenen niet in het logboek. Die vul je dus opnieuw in. Al het andere (uren, loon, data, fasering, NS Business Card, aanvullende afspraken) komt terug zoals het verstuurd is.',
    'Bij opnieuw versturen vervalt de oude ondertekenlink vanzelf. Je kunt hem ook eerst zelf intrekken.'
  ] },
  { nummer: '0.34.5', datum: '28-10-2026', titel: 'Ondertekeningen per onderwerp', punten: [
    'Het blok <b>Digitaal ondertekenen</b> toont per tabblad alleen de eigen documenten. Bij Ontslag &amp; aanzegging staan alleen nog ontslagbrieven en aanzeggingen.',
    'Contracten op maat zie je nu onderaan <b>Contract op maat</b>. Overplaatsingen, waarschuwingen, beschikbaarheidsbrieven en oproepaanbiedingen hebben ook elk hun eigen blok op hun tabblad.'
  ] },
  { nummer: '0.34.4', datum: '28-10-2026', titel: 'Shiftbase-templates: gegevens in een tabel', punten: [
    'De gegevens van werkgever en werknemer bovenaan de contracten staan nu in een tabel (zonder lijnen). Shiftbase zette ze bij het uploaden scheef.',
    'Het Store Manager-contract had als titel nog “Contract Sla maker”. Dat is nu “Contract Store Manager”.'
  ] },
  { nummer: '0.34.3', datum: '28-10-2026', titel: 'Contracten op naam van de eigenaar', punten: [
    'Alle Shiftbase-templates en Contract op maat zeggen nu: werkgever vertegenwoordigd door <b>Jop van de Graaf</b> (eigenaar). Bij een wissel van operations manager hoeft er niets te veranderen.'
  ] },
  { nummer: '0.34.2', datum: '28-10-2026', titel: 'Fix: Shiftbase-templates downloaden', punten: [
    'Downloaden van Shiftbase-templates gaf de melding “no such file or directory”. Opgelost: het dashboard vindt de templates nu ook na het online zetten.'
  ] },
  { nummer: '0.34.1', datum: '28-10-2026', titel: 'Shiftbase-templates gelijkgetrokken', punten: [
    'Alle contracttemplates zeggen nu hetzelfde: loon <b>rond de 14e van de volgende maand</b>, werktijden <b>vanaf 09.00</b> en functie-indeling Sla maker <b>A.3.I</b>, Junior Store Manager A.4.I en Store Manager A.5.I.',
    'De regel “eerste zes maanden alleen loon als je hebt gewerkt” staat alleen nog in het eerste contract van een Sla maker (oproep). Bij verlengingen, onbepaalde tijd en vaste uren is hij weg.',
    'Store Manager-contracten zeggen niet meer “indien opgeroepen”: zij hebben vaste uren.',
    'Verlengingen gebruiken de functie uit Shiftbase ({job_title}) en hebben nu ook de huisregels als bijlage.'
  ] },
  { nummer: '0.34.0', datum: '28-10-2026', titel: 'Shiftbase-templates per winkel', punten: [
    'Nieuw onder Instroom: <b>Shiftbase-templates</b>. Per winkel download je de contracttemplates voor Shiftbase als Word-bestand: Sla maker, Junior Store Manager en Store Manager, plus de verlengingen en het Sla maker-contract voor onbepaalde tijd. BV, adres, standplaats en plaats van ondertekening staan er per winkel al goed in.',
    'Downloaden kan per template, per winkel als zip, per soort voor alle winkels, of alles in één keer.',
    'De <b>huisregels</b> beheer je nu op één plek. Ze gaan in de templates én in Contract op maat. De korting staat er nu met je <b>SLAcademy-account</b> in, niet meer met Apprendo.',
    'HQ (SLA Holding BV) staat er niet bij: deze teksten gaan uit van de cao Horeca, 38 uur en PH&amp;C.'
  ] },
  { nummer: '0.33.5', datum: '27-10-2026', titel: 'Contract op maat: deeltijd', punten: [
    'Bij een deeltijdcontract (bijv. 24 of 32 uur) vul je het <b>fulltime</b> maandsalaris in. Het contract noemt dan beide bedragen: het fulltime salaris (38 uur, holding 40 uur) én het salaris naar rato voor de afgesproken uren. Ook de samenvatting toont het deeltijdbedrag.'
  ] },
  { nummer: '0.33.4', datum: '27-10-2026', titel: 'Herinnering adres aanvullen', punten: [
    'Medewerkers zonder adres in Shiftbase krijgen op de <b>1e van elke maand</b> zelf een mail (NL/EN) om hun adres aan te vullen in de Shiftbase-app. Wie uit dienst gaat, krijgt hem niet.',
    'Een ontbrekende <b>functie</b> blijft een taak voor HR: die hoort bij het contract en kan de medewerker niet zelf invullen.'
  ] },
  { nummer: '0.33.3', datum: '27-10-2026', titel: 'Contract op maat: afspraken holding', punten: [
    'Kies je bij Contract op maat <b>HQ · SLA Holding BV</b>, dan staat in het contract een fulltime werkweek van <b>40 uur</b> (salaris op basis van 40 uur) en <b>pensioen via a.s.r.</b> in plaats van Pensioenfonds Horeca &amp; Catering. Voor de winkels blijft het 38 uur en PH&amp;C.',
    'De holding valt <b>niet onder een cao</b>: het contract zegt dan dat er geen cao van toepassing is, zonder functie-indeling Horeca, en overwerk wordt gecompenseerd in vrije tijd (tijd voor tijd).',
    'Ziekte bij de holding: <b>70%</b> loondoorbetaling (maximaal 104 weken, het eerste jaar minimaal het minimumloon) en <b>2 wachtdagen</b>. Winkels: 95% / 75% en 1 wachtdag.'
  ] },
  { nummer: '0.33.1', datum: '27-10-2026', titel: 'Kantoor onder SLA Holding BV', punten: [
    'Medewerkers van kantoor (team HQ in Shiftbase) vallen nu onder <b>SLA Holding BV</b>, Amstelveenseweg 124 in Amsterdam. Bij contract op maat, brieven, waarschuwingen en overplaatsingen kun je HQ als werkgever kiezen; de BV vult zich vanzelf in.',
    'HQ blijft uitgesloten van de winkelmail, de weekend- en stille-afwezigencontrole en het verloop per winkel.'
  ] },
  { nummer: '0.33.0', datum: '27-10-2026', titel: 'Contract op maat', punten: [
    'Nieuw onder Instroom: <b>Contract op maat</b>, voor afwijkende contracten die niet in Shiftbase kunnen. De tekst is gelijk aan de Shiftbase-template (Store Manager, bepaalde tijd).',
    'Bouwstenen: <b>fasering</b> (bijv. eerst een nulurencontract met uurloon, daarna vaste uren met maandsalaris), <b>NS Business Card</b> (2e of 1e klas, met of zonder privégebruik) en een vrij artikel <b>Aanvullende afspraken</b>. Artikelen worden automatisch doorgenummerd.',
    'Het dashboard controleert onderweg o.a. de proeftijd (geen proeftijd bij een contract van 6 maanden of korter) en of fase 2 aansluit op fase 1.',
    'PDF bekijken of direct versturen: de medewerker ondertekent digitaal, net als bij de andere brieven. BSN en IBAN staan alleen in de PDF, niet in het logboek.',
    'Zet het contract daarna nog wel in Shiftbase (bij fasering ook de overgang), voor het rooster en de salarisadministratie.'
  ] },
  { nummer: '0.32.3', datum: '26-10-2026', titel: 'HR-weekoverzicht op maandag om 09:00', punten: [
    'Het HR-overzicht (was: dagoverzicht) is nu een <b>weekoverzicht</b>: elke maandag om <b>09:00</b>, zomer en winter.',
    'Op maandag gaat om 08:30 alles automatisch naar salaris; in het weekoverzicht zie je meteen wat er naar Mahdia is gestuurd. Wat donderdag naar salaris gaat, staat in het overzicht van de maandag erna.',
    'Van dagelijkse controles (contracten, verzuim) staat alleen de laatste stand in de mail. Tussendoor zie je ze als taak op het Overzicht in het dashboard.',
    'Winkelmail: aflopende contracten staan er nu <b>8 weken</b> van tevoren in (was 6). De store manager krijgt zo een paar maandagen de tijd om advies te geven, vóór HR uiterlijk 35 dagen voor het einde beslist.'
  ] },
  { nummer: '0.32.2', datum: '26-10-2026', titel: 'Datacontrole maandelijks, weekendbeschikbaarheid uit de mail', punten: [
    'De Shiftbase-datacontrole komt nu <b>één keer per maand</b> (op de 1e) als aparte mail, niet meer elke maandag in het dagoverzicht.',
    'Weekendbeschikbaarheid staat niet meer in de mail. Wie drie weekenden geen dienst had, zie je nog wel als taak op het Overzicht.'
  ] },
  { nummer: '0.32.1', datum: '26-10-2026', titel: 'Test-dagoverzicht', punten: [
    'Een test van het HR-dagoverzicht kan naar jezelf: draai bij Signaleringen een paar checks als Droogloop; de test bundelt die voorbeelden in één mail.'
  ] },
  { nummer: '0.32.0', datum: '26-10-2026', titel: 'Eén HR-dagoverzicht in plaats van losse mails', punten: [
    'Alle automatische meldingen voor HR (contracten, verzuim, jeugd, oproepaanbod, datacontrole, jubilea, salaris, nieuwe medewerkers enz.) komen nu in <b>één mail per werkdag</b> rond 11:00. Maandag bevat ook het weekend.',
    'Mails aan medewerkers gaan gewoon direct. Alleen <i>mail niet aangekomen</i> en een lage check-in komen ook nog los, omdat die snel opvolging nodig hebben.',
    'Keukenmeldingen gaan in een eigen dagoverzicht naar Jop.'
  ] },
  { nummer: '0.31.5', datum: '26-10-2026', titel: 'Oproepaanbod: alleen nieuwe meldingen', punten: [
    'Het dashboard meldt een aanbod vaste arbeidsomvang alleen nog rond de 12-maandsgrens (vanaf 30 dagen ervoor tot 30 dagen erna). Oude grenzen verdwijnen: SLA doet het aanbod altijd.',
    'Aanbod buiten het dashboard gedaan? Kies bij de taak ⋯ → <i>Aanbod al gedaan</i>; de taak verdwijnt tot de volgende jaargrens.'
  ] },
  { nummer: '0.31.4', datum: '26-10-2026', titel: 'Takenlijst weer overzichtelijk', punten: [
    '<b>Oproepaanbod</b>: geen taken meer met “gemiddeld 0 u/week”. De roosters worden in blokken opgehaald, wie in 12 maanden geen diensten had valt weg, en bij een verstreken grens telt de meest recente 12-maandsgrens.',
    '<b>Arbeidstijdenwet</b>: één taak per medewerker met alle diensten erin, in plaats van één taak per dienst.',
    'Een geboortedatum die niet kan kloppen (bijv. 0 jaar oud) geeft geen jeugdloon- of ATW-taken meer, maar een melding <i>Geboortedatum klopt niet</i> in de datacontrole.'
  ] },
  { nummer: '0.31.3', datum: '26-10-2026', titel: 'Datacontrole-mail overzichtelijker', punten: [
    'De maandagmail <b>Shiftbase-datacontrole</b> begint met een tabel per soort (aantal), daarna per soort wat je moet doen en maximaal 8 voorbeelden.',
    'Geen valse meldingen meer over overlappende contracten: een contract dat eindigt op de dag dat het volgende begint is normaal in Shiftbase.',
    '<i>Contract loopt door na uitdienst</i> alleen nog voor wie in de laatste 60 dagen is vertrokken.',
    'Dossiercontrole: 1 dag verschil tussen dossier en Shiftbase is geen fout meer, en medewerkers van HQ, keuken en logistiek worden nu wel gevonden.'
  ] },
  { nummer: '0.31.2', datum: '23-10-2026', titel: 'Besluiten: wie en wanneer', punten: [
    'Bij een contracttaak met een besluit staat nu wie het vastlegde en wanneer, bijv. “besluit: Medewerker stopt zelf (Mischa, 22-10)”.',
    'Bij <b>Besluit vastleggen</b> vraagt het dashboard eerst: “Besluit vastleggen voor [naam] … Klopt dat?” — zo komt een besluit niet per ongeluk bij de verkeerde medewerker.'
  ] },
  { nummer: '0.31.1', datum: '23-10-2026', titel: 'Help: inhoud scrolt mee', punten: [
    'De inhoudsopgave links in Help blijft nu in beeld als je naar beneden scrolt.'
  ] },
  { nummer: '0.31.0', datum: '23-10-2026', titel: 'Help in de app', punten: [
    'Nieuwe knop <b>Help</b> rechts in het menu: uitleg over het hele systeem, een zoekbalk en veelgestelde vragen.',
    '<b>Wat is er nieuw</b>: na elke update zie je een groene stip bij Help tot je de nieuwe punten hebt bekeken.',
    'Klik op het versienummer bovenaan om direct naar Wat is er nieuw te gaan.'
  ] },
  { nummer: '0.30.0', datum: '23-10-2026', titel: 'Verzuim in de scorekaart', punten: [
    'Scorekaart: <b>Frequent verzuim</b> — deel van de medewerkers met 3 of meer ziekmeldingen in 12 maanden, per winkel.',
    'Scorekaart: <b>Verzuimgesprek ≤ 30 d</b> — deel van die gevallen met een vastgelegd verzuimgesprek binnen 30 dagen.',
    'Beide staan ook in de PDF per winkel en in het maandrapport.'
  ] },
  { nummer: '0.29.0', datum: '23-10-2026', titel: 'Proeftijd-advies en jeugdloon', punten: [
    'Winkelmail: blok <b>Proeftijd loopt af</b> met een knop waarmee de store manager advies geeft (doorgaan / stoppen / twijfel).',
    'Het advies staat bij de proeftijdtaak; bij <i>stoppen</i> wordt de taak rood met de uiterste datum voor de brief.',
    'Verjaardagen t/m 21 jaar: de winkelmail noemt het nieuwe minimum-uurloon volgens de CAO Horeca (niet-vakkracht en vakkracht).'
  ] },
  { nummer: '0.28.3', datum: '22-10-2026', titel: 'App-icoon', punten: [
    'Favicon en app-icoon; het dashboard kan via “Zet op beginscherm” als app op telefoon of computer.'
  ] },
  { nummer: '0.28.2', datum: '22-10-2026', titel: 'Uurloon bij verjaardag', punten: [
    'Winkelmail: wie 21 of jonger wordt, krijgt een ⚠ “uurloon aanpassen in Shiftbase per …”.'
  ] },
  { nummer: '0.28.1', datum: '22-10-2026', titel: 'Verjaardagen in de winkelmail', punten: [
    'Winkelmail: blok <b>Jarig deze week</b> (naam en dag).'
  ] },
  { nummer: '0.28.0', datum: '22-10-2026', titel: 'Winkelmail voor store managers', punten: [
    'Elke maandag per winkel een weekoverzicht: wie nog moet tekenen of een formulier moet inleveren, aflopende contracten, nieuwe medewerkers, vertrek, jubilea en verloopcijfers.',
    'Bij aflopende contracten geeft de store manager zonder inlog <b>advies over verlengen</b>; dat staat daarna in de verlengingstaak en is voorgevuld bij het besluit.',
    'Instellen via Beheer → Winkelmail store managers (adressen, voorbeeld, proefstand).'
  ] },
  { nummer: '0.27.5', datum: '22-10-2026', titel: 'Direct naar salaris na tekenen', punten: [
    'Met <i>Automatisch naar salaris</i> aan gaat een getekende ontslagbevestiging of aanzegging meteen naar Mahdia — behalve als de dossiercontrole iets vindt.',
    'De schakelaar staat nu ook op de pagina Uitstroom.'
  ] },
  { nummer: '0.27.4', datum: '22-10-2026', titel: 'Mail niet aangekomen', punten: [
    'Elk uur controleert het dashboard of verstuurde mails zijn afgeleverd. Bounce of spam → mail aan HR en een rode taak.'
  ] },
  { nummer: '0.27.3', datum: '22-10-2026', titel: 'Offboarding automatisch', punten: [
    'De offboarding-checklist start bij het versturen van de brief en vinkt zelf af: ondertekend, naar salaris, uitdienstdatum in Shiftbase.'
  ] },
  { nummer: '0.27.2', datum: '22-10-2026', titel: 'Dossiercontrole en doorlooptijden', punten: [
    'Lopende ontslagdossiers worden vergeleken met Shiftbase (datums, einddatum, BV, e-mail); afwijkingen krijgen een ⚠.',
    'Scorekaart: <b>Loonheffing ≤ 7 d</b>, <b>Getekend na</b> en het blok <b>Doorlooptijden dossiers</b>.'
  ] },
  { nummer: '0.27.1', datum: '22-10-2026', titel: 'Lopende dossiers tot salaris', punten: [
    'Dossiers blijven bij Lopende dossiers staan tot ze naar salaris zijn gestuurd.',
    'Een nieuwe brief op een bestaande regel wist de oude ondertekening en herinneringen.',
    'Ontslagdossier: knop <b>✎ Gegevens wijzigen</b>. Verse stand in de takenlijst wordt bewaard.'
  ] },
  { nummer: '0.27.0', datum: '22-10-2026', titel: 'AVG-pakket', punten: [
    'Beheer → Bewaartermijnen: per oud-medewerker de wettelijke bewaartermijn, met opschonen door een beheerder.',
    'Verzuimgesprek zonder vrije tekst over medische zaken; upload- en tekenlinks verlopen na 60 dagen.'
  ] }
];
(function () {
  var v = window.HR_VERSIES[0];
  window.HR_VERSIE = { nummer: v.nummer, datum: v.datum, stap: v.titel, omschrijving: v.punten.map(function (p) { return p.replace(/<[^>]+>/g, ''); }).join(' ') };
})();
