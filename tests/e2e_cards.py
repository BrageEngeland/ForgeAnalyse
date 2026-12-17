"""End-to-end test: the built ForgeAnalyse.html reads real Forge Master screenshots
with its own OCR and gives advice. Runs headless Chrome via Playwright.

    python3 tests/e2e_cards.py [path/to/fixtures]

Fixtures are screenshots from the game and are not committed (see README). The test
skips cards whose file is missing and fails on any page error or wrong advice.
"""
import asyncio, os, sys, json
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get('FORGE_FIXTURES', ROOT / 'tests' / 'fixtures'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

# file, expected verdict(s), expected name, expected level
CASES = [
    ('pet_genie_lv44_card.jpg', {'SELG'}, 'Genie', 44),          # regression: used to say BYTT
    ('pet_tiger_lv1_equipped_card.jpg', {'I BRUK'}, 'Spectral Tiger', 1),
    ('mount_droid_lv1_equipped_card.jpg', {'I BRUK'}, 'Droid', 1),
]


async def read_card(pg, path):
    await pg.set_input_files('#file', str(path))
    for _ in range(120):
        await asyncio.sleep(0.5)
        msg = await pg.inner_text('#readmsg')
        if 'Leser' not in msg and msg.strip():
            break
    verdict = await pg.evaluate("document.querySelector('#animalout .petResult b')?.textContent||''")
    return msg, verdict, await pg.inner_text('#animalout')


async def main():
    errors, fails, ran = [], [], 0
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME)
        pg = await b.new_page(viewport={'width': 1200, 'height': 1000})
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto((ROOT / 'ForgeAnalyse.html').as_uri())
        await pg.evaluate("localStorage.clear()")
        await pg.reload()
        for f, want, name, level in CASES:
            path = FIX / f
            if not path.exists():
                print('SKIP', f, '(mangler fixture)'); continue
            ran += 1
            msg, verdict, out = await read_card(pg, path)
            ok = verdict in want and name in msg and ('Lv ' + str(level)) in msg
            print('PASS' if ok else 'FAIL', f, '->', verdict, '|', msg[:110])
            if not ok:
                fails.append(f); print('   ', out[:300].replace('\n', ' '))
        # Inventory tab renders and lists the real build
        await pg.click('#tab1')
        inv = await pg.inner_text('#invlist')
        for must in ('Top Hat', 'Genie', 'Droid', 'Mini Dragon'):
            if must not in inv:
                fails.append('inventar mangler ' + must)
        print('PASS inventar' if not any(x.startswith('inventar') for x in fails) else 'FAIL inventar')
        # Sample: the Lv 44 Genie from the collection gives SELG + merge advice
        await pg.click('#tab2')
        await pg.click('#sample0')
        out = await pg.inner_text('#animalout')
        ok = out.startswith('SELG') and 'Slå sammen' in out
        print('PASS' if ok else 'FAIL', 'eksempel Genie Lv 44 ->', out[:160].replace('\n', ' '))
        if not ok:
            fails.append('sample0')
        await b.close()
    if errors:
        print('SIDEFEIL:', errors[:5])
    print(json.dumps({'ran': ran, 'fails': fails, 'page_errors': len(errors)}))
    sys.exit(1 if fails or errors else 0)

asyncio.run(main())
