"""Pack the fight test into one page that needs nothing from the internet: python3 build.py"""
import base64, json, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))

def data(path, kind):
    with open(path, 'rb') as f:
        return f'data:{kind};base64,' + base64.b64encode(f.read()).decode()

images = {'sky': 'sky.jpg', 'moon': 'moon.webp', 'cloud': 'cloud.webp', 'forest': 'forest.webp', 'deck': 'deck.webp',
          'deckFlash': 'deck-flash.webp', 'puddles': 'puddles.webp', 'lanternLit': 'lantern-lit.webp', 'lanternDim': 'lantern-dim.webp'}
sounds = ['music', 'rain', 'thunder', 'clang1', 'clang2', 'clang3', 'swish1', 'swish2']
art = {'images': {k: data('art/' + v, 'image/jpeg' if v.endswith('.jpg') else 'image/webp') for k, v in images.items()},
       'sounds': {k: data(f'art/{k}.mp3', 'audio/mpeg') for k in sounds}}
fonts = ''.join(f'@font-face{{font-family:"Fredoka";font-weight:{w};font-display:block;src:url({data(f"art/fredoka-{w}.woff2", "font/woff2")}) format("woff2")}}\n' for w in (600, 700))
page = open('src/page.html').read()
motion = open('art/motion.json').read()
game = open('src/game.js').read()
assert '</script' not in game
for mark, text in (('/*FONTS*/', fonts), ('/*DATA*/', f'const MOTION={motion};\nconst ART={json.dumps(art)};'), ('/*GAME*/', game)):
    assert page.count(mark) == 1
    page = page.replace(mark, text)
os.makedirs('dist', exist_ok=True)
open('dist/index.html', 'w').write(page)
print('dist/index.html', round(os.path.getsize('dist/index.html') / 1e6, 2), 'MB')
