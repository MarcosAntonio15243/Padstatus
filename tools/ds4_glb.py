"""Prepara o DualShock 4 de shaielwolf (Sketchfab, CC BY 4.0) para o app.

A malha e os materiais ficam exatamente como vieram. Só as texturas que nunca aparecem grandes no app
caem de 4096 para 2048 px (a placa de vídeo usaria essa versão reduzida de qualquer jeito); as dos
analógicos ficam em 4096 por causa da tela de zoom. Isso derruba a memória de vídeo de ~1,9 GB para ~0,7 GB.
Cada textura vira WebP com perda em qualidade alta (95 nos mapas de normal, 90 no resto); na tela do
app a diferença média fica em ~0,03 de 255, e o arquivo cai de 36 MB para ~9 MB.
Rodar de novo sobre a própria saída funciona: o que já está em 2048 px e as marcas já pintadas ficam iguais.
Uso: python3 tools/ds4_glb.py ~/Downloads/dualshock_4_playstation_controller.glb app/ui/models/ds4.glb
"""
import io
import json
import struct
import sys

from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
KEEP_4K = {'MAT_4'}  # analógicos
SIZE = 2048

data = open(src, 'rb').read()
jlen = struct.unpack('<I', data[12:16])[0]
gltf = json.loads(data[20:20 + jlen])
bin_start = 20 + jlen + 8
blob = data[bin_start:bin_start + struct.unpack('<I', data[20 + jlen:24 + jlen])[0]]

def tex_src(k):
    """Imagem de uma textura, direta ou pela extensão WebP (quando o script roda de novo sobre a própria saída)."""
    t = gltf['textures'][k]
    return t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))


keep = set()
for m in gltf['materials']:
    if m['name'] not in KEEP_4K:
        continue
    slots = [m.get(k) for k in ('normalTexture', 'occlusionTexture', 'emissiveTexture')]
    slots += [m['pbrMetallicRoughness'].get(k) for k in ('baseColorTexture', 'metallicRoughnessTexture')]
    keep |= {tex_src(s['index']) for s in slots if s}



# Mapas de normal mostram artefato de compressão como relevo falso, então ficam com qualidade maior.
normals = {tex_src(m['normalTexture']['index']) for m in gltf['materials'] if 'normalTexture' in m}


def encode(i, img):
    """WebP com perda em qualidade alta (95 nos mapas de normal, 90 no resto); a transparência vai sem perda."""
    out = io.BytesIO()
    img.save(out, 'WEBP', quality=95 if i in normals else 90, alpha_quality=100, method=6)
    return out.getvalue(), 'image/webp'


# Marcas pintadas por cima nas texturas de cor (posições relativas ao tamanho da imagem):
# o logo PS do botão central, o "SONY" do topo e a etiqueta regulatória de trás.
# Os símbolos △ ○ ✕ □ perdem as cores da PlayStation e ficam num cinza só.
FILL = {  # imagem: [(x0, y0, x1, y1, círculo?)]
    11: [(0.010, 0.010, 0.340, 0.340, True)],
    2: [(0.420, 0.020, 0.580, 0.080, False), (0.190, 0.495, 0.810, 0.660, False)],
}
GRAY_SYMBOLS = {11}


def scrub(i, img):
    """Troca os pixels claros das áreas de FILL pela cor escura do entorno e tira a cor dos símbolos."""
    if i not in FILL and i not in GRAY_SYMBOLS:
        return img
    px, (w, h) = img.load(), img.size
    lum = lambda c: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]
    for x0, y0, x1, y1, circle in FILL.get(i, []):
        a, b, c, d = int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)
        dark = sorted((px[x, y] for x in range(a, c, 7) for y in range(b, d, 7)), key=lum)
        dark = dark[len(dark) // 4]
        cx, cy, r = (a + c) / 2, (b + d) / 2, (c - a) / 2
        for x in range(a, c):
            for y in range(b, d):
                if circle:  # o botão inteiro vira liso
                    if (x - cx) ** 2 + (y - cy) ** 2 <= (r * 0.93) ** 2:
                        px[x, y] = dark
                elif lum(px[x, y]) > lum(dark) + 18:
                    px[x, y] = dark
    if i in GRAY_SYMBOLS:
        for x in range(w):
            for y in range(h):
                p = px[x, y]
                if max(p[:3]) - min(p[:3]) > 16:
                    g = int(lum(p))
                    px[x, y] = (g, g, g) + tuple(p[3:])
    return img


replace, resized = {}, 0
for i, im in enumerate(gltf['images']):
    bv = gltf['bufferViews'][im['bufferView']]
    raw = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    img = Image.open(io.BytesIO(raw))
    img = img.convert('RGBA' if img.mode in ('RGBA', 'LA') or 'transparency' in img.info else 'RGB')
    if i not in keep and max(img.size) > SIZE:
        img = img.resize((SIZE, SIZE), Image.LANCZOS)
        resized += 1
    img = scrub(i, img)
    data, mime = encode(i, img)
    replace[im['bufferView']] = data
    im['mimeType'] = mime

# WebP entra pela extensão EXT_texture_webp (o three lê desde o r122; WebKitGTK e WebView2 decodificam).
webp = {i for i, im in enumerate(gltf['images']) if im['mimeType'] == 'image/webp'}
for tex in gltf['textures']:
    src = tex.get('source', tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
    tex.pop('source', None)
    tex.pop('extensions', None)
    if src in webp:
        tex['extensions'] = {'EXT_texture_webp': {'source': src}}
    else:
        tex['source'] = src
if webp:
    for k in ('extensionsUsed', 'extensionsRequired'):
        gltf[k] = sorted(set(gltf.get(k, [])) | {'EXT_texture_webp'})

# Remonta o bloco binário com as imagens novas (alinhado a 4 bytes, como pede o glTF).
new_blob = bytearray()
for k, bv in enumerate(gltf['bufferViews']):
    chunk = replace.get(k) or blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    while len(new_blob) % 4:
        new_blob.append(0)
    bv['byteOffset'] = len(new_blob)
    bv['byteLength'] = len(chunk)
    new_blob += chunk
while len(new_blob) % 4:
    new_blob.append(0)
gltf['buffers'] = [{'byteLength': len(new_blob)}]

js = json.dumps(gltf, separators=(',', ':')).encode()
js += b' ' * (-len(js) % 4)
total = 12 + 8 + len(js) + 8 + len(new_blob)
with open(dst, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, total))
    f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
    f.write(struct.pack('<II', len(new_blob), 0x004E4942) + bytes(new_blob))
print(dst, f'{total / 1e6:.1f} MB,', resized, 'texturas reduzidas para 2048,', len(keep), 'em 4096,', len(webp), 'em WebP')
