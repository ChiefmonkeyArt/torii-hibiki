#!/usr/bin/env python3
"""tools/build-emoji.py: makes service/src/emoji.json and web/stickers/ (ADR-0014).

Usage: build-emoji.py emoji-test.txt stickers-dir symbols-dir faces-dir
  emoji-test.txt  https://unicode.org/Public/emoji/15.1/emoji-test.txt
  stickers-dir    original PNGs from https://www.herecomesbitcoin.org/ (free for any use)
  symbols-dir     Hibiki's own Bitcoin symbols as PNG
  faces-dir       the stickers that also work at emoji size
Needs ImageMagick. Files are named by the hash of their bytes, as on Blossom."""
import hashlib, json, os, re, subprocess, sys

src, pics, syms, faces = sys.argv[1:5]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
out = os.path.join(root, 'web', 'stickers')
os.makedirs(out, exist_ok=True)
for f in os.listdir(out):
    os.remove(os.path.join(out, f))

SKIP = {'person', 'person-role', 'person-activity', 'person-sport', 'person-resting', 'family', 'person-symbol', 'skin-tone', 'hair-style', 'gender', 'keycap'}
NAMES = {'Smileys & Emotion': 'Smileys', 'People & Body': 'Hands and people', 'Animals & Nature': 'Nature', 'Food & Drink': 'Food', 'Travel & Places': 'Places', 'Activities': 'Fun', 'Objects': 'Things', 'Symbols': 'Symbols', 'Flags': 'Flags'}
std, group, sub = {}, '', ''
for line in open(src, encoding='utf8'):
    if m := re.match(r'# group: (.*)', line): group = m[1].strip()
    elif m := re.match(r'# subgroup: (.*)', line): sub = m[1].strip()
    elif m := re.match(r'[0-9A-F ]+; fully-qualified\s+# (\S+) E([\d.]+) (.*)', line):
        # Up to Emoji 14: newer ones are empty boxes on many devices.
        if sub in SKIP or float(m[2]) > 14 or 'skin tone' in m[3] or re.match(r'(man|woman|men|women)\b', m[3]): continue
        std.setdefault(NAMES[group], []).append([m[1], m[3].replace('flag: ', 'flag ')])

def pack(folder, size, q):
    rows = []
    for f in sorted(os.listdir(folder), key=str.lower):
        tmp = os.path.join(out, 'tmp.webp')
        subprocess.run(['convert', os.path.join(folder, f), '-trim', '+repage', '-resize', f'{size}x{size}', '-strip', '-define', 'webp:method=4', '-quality', str(q), tmp], check=True)
        data = open(tmp, 'rb').read()
        sha = hashlib.sha256(data).hexdigest()
        dim = subprocess.run(['identify', '-format', '%wx%h', tmp], capture_output=True, text=True, check=True).stdout
        os.rename(tmp, os.path.join(out, sha + '.webp'))
        code = re.sub(r'[^a-z0-9]+', '_', f[:-4].lower()).strip('_')
        name = re.sub(r'[-_]+', ' ', f[:-4]).strip()
        rows.append([code, name[:1].upper() + name[1:], sha, dim])
    return rows

# Blossom servers that hold the pictures; none of them Primal. nostr.download refused two (2aef2cc9, f44ddb8e) as
# copies of pictures it already has; their links use other servers. Changing the list or its order moves the links.
SERVERS = ['nostr.download', 'nostrcheck.me', '24242.io', 'blossom.yakihonne.com', 'blossom.data.haus']
data = {'servers': SERVERS, 'std': [[k, v] for k, v in std.items()], 'symbols': [['Bitcoin', pack(syms, 96, 90)], ['Bitty faces', pack(faces, 96, 82)]], 'stickers': pack(pics, 256, 74)}
with open(os.path.join(root, 'service', 'src', 'emoji.json'), 'w', encoding='utf8') as f:
    json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    f.write('\n')
print({k: len(v) for k, v in data.items()}, sum(len(v) for _, v in data['std']), 'emoji,', sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out)), 'bytes of pictures')
