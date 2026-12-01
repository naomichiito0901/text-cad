"""確認用パックのフォルダを zip にする。 使い方: python3 tools/verify-pack/zip.py <パックのフォルダ> <出力 zip>
zip の中は text-cad-verification-pack/ の下に、手順書.md を先頭に置いて並べる (名前は UTF-8)。"""
import os, sys, zipfile

src, out = sys.argv[1], sys.argv[2]
top = 'text-cad-verification-pack'
names = []
for root, _, files in os.walk(src):
    for f in files:
        names.append(os.path.relpath(os.path.join(root, f), src))
names.sort(key=lambda n: (n != '手順書.md', n))
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for n in names:
        z.write(os.path.join(src, n), f'{top}/{n}')
print(f'wrote {out} ({os.path.getsize(out) / 1048576:.2f} MB, {len(names)} files)')
