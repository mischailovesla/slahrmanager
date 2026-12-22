#!/usr/bin/env python3
"""v0.67.10: vervangt de cao-zin in alle Shiftbase-masters door de vrijwillige toepassing van de cao Horeca 2025-2026.
Opnieuw draaien na shiftbase-masters.py of shiftbase-vast.py (die gaan uit van de oude tekst). Al aangepaste bestanden blijven gelijk.
De tekst staat in _lib/contractmaatwerk.js (CAO_TEKST); tests/shiftbasetemplates.test.js bewaakt dat ze gelijk blijven."""
import glob, io, os, re, zipfile
BASIS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'netlify', 'functions', '_lib')
OUD = 'Op deze overeenkomst is de CAO Horeca van toepassing.'
NIEUW = re.search(r"const CAO_TEKST = '([^']+)';", open(os.path.join(BASIS, 'contractmaatwerk.js'), encoding='utf-8').read()).group(1)
for pad in sorted(glob.glob(os.path.join(BASIS, 'assets', 'shiftbase', '*.docx'))):
    with zipfile.ZipFile(pad) as z: delen = [(i, z.read(i.filename)) for i in z.infolist()]
    doc = next(d for i, d in delen if i.filename == 'word/document.xml').decode('utf-8')
    if NIEUW in doc: print('al goed ', os.path.basename(pad)); continue
    assert doc.count(OUD) == 1, pad + ': cao-zin niet precies 1x gevonden'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for i, d in delen: z.writestr(i, doc.replace(OUD, NIEUW).encode('utf-8') if i.filename == 'word/document.xml' else d)
    open(pad, 'wb').write(buf.getvalue()); print('aangepast', os.path.basename(pad))
