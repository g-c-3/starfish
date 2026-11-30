# Builds sample .doc files for the Word 97 reader (Decision 617). Usage: python3 make_doc.py [out_dir]
# plain.doc: direct bold, made with the office suite. toggle.doc: the same file with every bold written as 0x81 (the opposite of the style),
# the form some word processors write. Needs soffice and olefile (pip install olefile --break-system-packages).
import os, shutil, subprocess, sys, olefile
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/s'
os.makedirs(out, exist_ok=True)
html = os.path.join(out, 'plain.html')
open(html, 'w', encoding='utf-8').write('<html><body style="font-family:Arial;font-size:10.5pt"><p><b>Heading line</b></p><p>Plain text with <b>a bold phrase</b> inside.</p><p><b>Closing line</b></p></body></html>')
subprocess.run(['soffice', '--headless', '--convert-to', 'doc:MS Word 97', '--outdir', out, html], capture_output=True, check=True)
shutil.copy(os.path.join(out, 'plain.doc'), os.path.join(out, 'toggle.doc'))
o = olefile.OleFileIO(os.path.join(out, 'toggle.doc'), write_mode=True)
w = bytearray(o.openstream('WordDocument').read()); n = 0; i = 0
while True:
    i = w.find(bytes([0x35, 0x08, 0x01]), i)
    if i < 0: break
    w[i + 2] = 0x81; n += 1; i += 3
assert n > 0, 'no direct bold found to patch'
o.write_stream('WordDocument', bytes(w)); o.close()
print('plain.doc, toggle.doc in', out, '(patched', n, 'bold modifiers)')
