"""Screen recognition test: forge screen, card stack, Auto dialog, Pets/Mounts pages, grid tiles
and card buttons, on real Forge Master screenshots (whole window, 894 px wide).

    python3 tests/e2e_screens.py [fixtures]

Screenshots are not committed; missing files are skipped.
"""
import asyncio, base64, json, os, sys
from pathlib import Path
from PIL import Image
from playwright.async_api import async_playwright
ROOT = Path(__file__).resolve().parents[1]
FIX = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'tests' / 'fixtures')
# name: (file, crop window bar, expectations)
CASES = {
 'home_stack_full': ('home_stack_full.png', True, {'home': True, 'stack': True, 'pets': False, 'mounts': False, 'menuOpen': False}),
 'home_stack_modern': ('home_stack_modern.png', False, {'home': True, 'stack': True}),
 'home_stack_small': ('home_stack_small.png', True, {'home': True, 'stack': True}),
 'pets_top': ('pets_top.png', True, {'pets': True, 'home': False, 'petTiles': 20, 'menuOpen': True, 'techOverview': False, 'techBranch': False, 'autoDialog': False, 'menuPage': True}),
 'pets_bottom': ('pets_bottom.png', True, {'pets': True, 'petTiles': 0}),
 'skills_page': ('skills_page.png', True, {'pets': False, 'mounts': False, 'home': False, 'menuOpen': True}),
 'mounts_top': ('mounts_top.png', True, {'mounts': True, 'home': False, 'mountTiles': 20}),
 'card_equip': ('pet_genie_lv44_card.jpg', False, {'right': 'equip', 'close': True}),
 'card_remove': ('pet_tiger_lv1_equipped_card.jpg', False, {'right': 'remove', 'close': True}),
 'auto_dialog_filter': ('auto_dialog_filter_2x.png', False, {'autoDialog': True, 'menuPage': False, 'offline': False}),
 'autoforge_top': ('autoforge_top.png', False, {'autoDialog': True, 'filter': 'TTFFTF', 'switch': True}),
 'autoforge_bottom': ('autoforge_bottom.png', False, {'autoDialog': True, 'filter': 'TFFTFFTFTFFF'}),
 'offline_reward': ('offline_reward_2x.png', False, {'offline': True, 'autoDialog': False}),
 'tech_overview': ('tech_overview.png', True, {'techOverview': True, 'techBranch': False, 'pets': False, 'home': False}),
 'tech_forge': ('tech_forge_top.png', True, {'techOverview': False, 'techBranch': True, 'pets': False}),
 'tech_spt_scrolled': ('tech_spt_scrolled.png', True, {'techBranch': True}),
 'tech_popup': ('tech_popup_locked.png', True, {'techBranch': False, 'techOverview': False}),
}
JS = '''async u=>{const i=new Image();i.src=u;await i.decode();const a=canvas(i.width,i.height);ctx(a).drawImage(i,0,0);
 const hc=homeControls(a),cb=cardButtons(a);
 return {home:!!hc,stack:!!(hc&&hc.stack),pets:isPetsPage(a),mounts:isMountsDialog(a),petTiles:gridTiles(a,'pet').length,
  mountTiles:gridTiles(a,'mount').length,right:cb?cb.right.kind:null,close:!!(cb&&cb.close),menuOpen:!!redCircle(a,.786),techOverview:isTechOverview(a),techBranch:isTechBranch(a),autoDialog:isAutoDialog(a),menuPage:isMenuPage(a),offline:!!offlineReward(a),filter:filterRows(a).map(r=>r.on?'T':'F').join(''),switch:filterSwitch(a)}}'''
async def main():
    fails = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
        pg = await b.new_page(); await pg.goto((ROOT / 'ForgeAnalyse.html').as_uri())
        for name, (f, crop, want) in CASES.items():
            path = FIX / f
            if not path.exists():
                print('SKIP', name); continue
            im = Image.open(path).convert('RGB')
            if crop: im = im.crop((0, 52, im.width, im.height))
            tmp = Path('/tmp') / ('fa_' + name + '.png'); im.save(tmp)
            got = await pg.evaluate(JS, 'data:image/png;base64,' + base64.b64encode(tmp.read_bytes()).decode())
            bad = {k: (v, got[k]) for k, v in want.items() if got[k] != v}
            print('PASS' if not bad else 'FAIL', name, '' if not bad else bad)
            if bad: fails.append(name)
        await b.close()
    print(json.dumps({'fails': fails})); sys.exit(1 if fails else 0)
asyncio.run(main())
