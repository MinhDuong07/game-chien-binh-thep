#!/usr/bin/env python3
"""Regenerate dist/chien-binh-thep.zip from the fresh dist (excluding
itself) so the offline package can never ship a stale version again."""
import os
import zipfile

ROOT = os.path.join(os.path.dirname(__file__), '..')
DIST = os.path.join(ROOT, 'dist')
OUT = os.path.join(DIST, 'chien-binh-thep.zip')

if os.path.exists(OUT):
    os.remove(OUT)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for dirpath, _dirs, files in os.walk(DIST):
        for name in files:
            full = os.path.join(dirpath, name)
            if os.path.abspath(full) == os.path.abspath(OUT):
                continue
            z.write(full, os.path.relpath(full, DIST))
print('zip:', OUT, os.path.getsize(OUT), 'bytes')
