"""Gera o ícone do PadStatus a partir do logo do app (placa azul com o contorno do controle) e os tamanhos que o Tauri usa.

O logo é o mesmo da lista lateral (`.side-logo` e o símbolo `#ic-gamepad` em app/ui/index.html). O SVG é
renderizado em 1024 px pelo Chrome headless e reduzido com filtro pelo Pillow.
Uso: python3 tools/app_icon.py   (grava app/app-icon.png e app/src-tauri/icons/*)
"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'app'
CHROME = 'google-chrome'

# Placa de 944 px com o mesmo raio relativo do logo (16/52) e o controle a 32/52 da placa.
SVG = '''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><linearGradient id="g" x1="0.21" y1="0.09" x2="0.79" y2="0.91">
<stop offset="0" stop-color="#3a9df0"/><stop offset="1" stop-color="#0078d7"/></linearGradient></defs>
<rect x="40" y="40" width="944" height="944" rx="290" fill="url(#g)"/>
<g transform="translate(221.5 221.5) scale(24.2)" fill="none" stroke="#fff" stroke-width="1.8"
   stroke-linecap="round" stroke-linejoin="round">
<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/>
<line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/>
<path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>
</g></svg>'''

HTML = f'<!doctype html><style>html,body{{margin:0;background:transparent}}svg{{display:block}}</style>{SVG}'


def art():
    with tempfile.TemporaryDirectory() as tmp:
        page, shot = Path(tmp) / 'icon.html', Path(tmp) / 'icon.png'
        page.write_text(HTML)
        subprocess.run([CHROME, '--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
                        '--default-background-color=00000000', '--window-size=1024,1024',
                        f'--screenshot={shot}', page.as_uri()], check=True, capture_output=True)
        return Image.open(shot).convert('RGBA').crop((0, 0, 1024, 1024))


def main():
    big = art()
    size = lambda n: big.resize((n, n), Image.LANCZOS)
    big.save(ROOT / 'app-icon.png')
    icons = ROOT / 'src-tauri' / 'icons'
    for name, n in [('32x32.png', 32), ('64x64.png', 64), ('128x128.png', 128), ('128x128@2x.png', 256), ('icon.png', 512)]:
        size(n).save(icons / name)
    size(256).save(icons / 'icon.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    big.save(icons / 'icon.icns')
    print('ícones gerados em', icons)


main()
