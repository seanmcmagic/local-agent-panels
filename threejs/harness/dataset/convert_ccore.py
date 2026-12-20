"""Convert the ccore/ThreeJS-3D-Scenes dataset (MIT, CCORE) into files the panel reads.

    python -I harness/dataset/convert_ccore.py <dataset folder> [<out folder, default threejs/datasets/ccore>] [<ref folder, default threejs/data/ccore/ref>]

Needs pyarrow and Pillow (any Python that has them). Writes:
  index.json        one entry per scene: id, title, level, domain, voxel, split, prompt (reworded for the panel's tools),
                    original prompt, and whether a reference scene and a thumbnail exist
  thumb/<id>.webp   256 px preview (WebP q70) from the dataset's previews/ parquet files
and, in the ref folder (local only, ~160 MB, data/ is gitignored):
  <id>.html         the dataset's own answer: one HTML file that loads three.js 0.160 from cdnjs (needs internet to run)
The raw dataset (parquet) stays outside the repo. Afterwards run harness/dataset/filter_leaks.mjs, then harness/dataset/pack_thumbs.mjs. The first drops any scene
whose text or reference matches the release leak lists and packs the references into
<out>/ref/<domain>.json.gz.
"""
import glob
import io
import json
import os
import re
import sys

import pyarrow.parquet as pq
from PIL import Image

SRC = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', '..', 'datasets', 'ccore')
REF = sys.argv[3] if len(sys.argv) > 3 else os.path.join(HERE, '..', '..', 'data', 'ccore', 'ref')
os.makedirs(REF, exist_ok=True)
os.makedirs(os.path.join(OUT, 'thumb'), exist_ok=True)

# "Create a single self-contained HTML file using Three.js from cdnjs that shows X." -> "Build this scene: X."
LEAD = re.compile(
    r'^\s*(?:please\s+)?(?:create|build|make|write|generate|produce|render|code|design|develop|construct)\s+'
    r'(?:me\s+)?(?:a|an|one)?\s*(?:single[ ,]+)?(?:self[- ]contained|standalone|stand-alone)?\s*'
    r'(?:html\s*(?:file|page|scene|document)?|web\s*page|three\.?js\s+scene|scene)\s*'
    r'(?:(?:using|with|built with|powered by)\s+three\.?js(?:\s+(?:from|via|loaded from)\s+(?:the\s+)?cdnjs)?\s*)?'
    r'(?:that\s+(?:shows|depicts|renders|displays|presents|features|contains)|showing|depicting|rendering|featuring|displaying|of|with)?\s*',
    re.I)
WRAPPER = re.compile(r'\s*(?:in|as)\s+(?:a\s+)?single\s+(?:self-contained\s+)?html\s+file|\s*(?:using|with)\s+three\.?js\s+from\s+cdnjs|\s*from\s+cdnjs', re.I)


def reword(text):
    t = text.strip()
    m = LEAD.match(t)
    if m and m.end() > 0:
        rest = t[m.end():]
        t = 'Build this scene: ' + rest[:1].upper() + rest[1:] if rest else t
    t = WRAPPER.sub('', t)
    t = re.sub(r'\s{2,}', ' ', t).strip()
    return t


FENCE = re.compile(r'```(?:html)?\s*\n(.*?)```', re.S | re.I)


def reference_html(answer):
    blocks = [b for b in FENCE.findall(answer or '') if '<html' in b.lower() or '<!doctype' in b.lower()]
    return max(blocks, key=len) if blocks else None


index, stats = [], {'rows': 0, 'reworded': 0, 'refs': 0, 'thumbs': 0}
for f in sorted(glob.glob(os.path.join(SRC, 'data', '*.parquet'))):
    split = os.path.basename(f).split('-')[0]
    for r in pq.read_table(f, columns=['id', 'title', 'level', 'domain', 'voxel', 'messages']).to_pylist():
        stats['rows'] += 1
        user = next((m['content'] for m in r['messages'] if m['role'] == 'user'), '')
        answer = next((m['content'] for m in r['messages'] if m['role'] == 'assistant'), '')
        prompt = reword(user)
        if prompt != user.strip():
            stats['reworded'] += 1
        ref = reference_html(answer)
        if ref:
            with open(os.path.join(REF, r['id'] + '.html'), 'w', encoding='utf-8') as h:
                h.write(ref)
            stats['refs'] += 1
        index.append({'id': r['id'], 'title': r['title'], 'level': r['level'], 'domain': r['domain'], 'voxel': bool(r['voxel']),
                      'split': split, 'prompt': prompt, 'original': user.strip(), 'ref': bool(ref), 'thumb': False})

by_id = {e['id']: e for e in index}
for f in sorted(glob.glob(os.path.join(SRC, 'previews', '*.parquet'))):
    pf = pq.ParquetFile(f)
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=['id', 'image']).to_pylist():
            e = by_id.get(r['id'])
            if not e or not r['image'] or not r['image'].get('bytes'):
                continue
            im = Image.open(io.BytesIO(r['image']['bytes'])).convert('RGB')
            im.thumbnail((256, 256))
            im.save(os.path.join(OUT, 'thumb', r['id'] + '.webp'), 'WEBP', quality=70, method=6)
            e['thumb'] = True
            stats['thumbs'] += 1

meta = {'name': 'ccore/ThreeJS-3D-Scenes', 'license': 'MIT', 'copyright': 'Copyright (c) 2026 CCORE',
        'url': 'https://huggingface.co/datasets/ccore/ThreeJS-3D-Scenes', 'count': len(index), 'stats': stats}
with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as h:
    json.dump({'meta': meta, 'scenes': index}, h, ensure_ascii=False, separators=(',', ':'))
print(json.dumps(stats))
