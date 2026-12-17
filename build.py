"""Build the standalone app, reusing the offline OCR payload in the last release."""
from pathlib import Path

root = Path(__file__).resolve().parent
output = root / 'ForgeAnalyse.html'
old = output.read_text(encoding='utf-8')
licenses = old.split('Programvarelisenser</summary><pre>',1)[1].split('</pre>',1)[0]
lib, code = [block.split('</script>', 1)[0] for block in old.split('<script>')[-2:]]
worker = code.split("bytes('",1)[1].split("')",1)[0]
if len(worker)<1000000 or len(lib)<10000 or len(licenses)<1000:
    raise ValueError('Incomplete OCR assets')
ui = (root/'ui.html').read_text(encoding='utf-8')
# Shared modules first (engine, data, inventory, card parser), then the UI code.
modules = ['src/gamedata.js', 'src/engine.js', 'src/inventory.js', 'src/cardparse.js']
js = '\n'.join((root/m).read_text(encoding='utf-8') for m in modules) + '\n' + (root/'main.js').read_text(encoding='utf-8')
html = (ui.replace('LICENSES_HERE',licenses).replace('LIB_HERE',lib)
        .replace('CODE_HERE',js.replace('WORKER_HERE',worker)))
if html.count('<script>') != 2 or len(html)<10000000:
    raise ValueError('Incomplete build')
temp = output.with_suffix('.tmp')
temp.write_text(html,encoding='utf-8')
temp.replace(output)
