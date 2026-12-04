"""Verify that the PWA adds only install hooks/links to existing files."""
from pathlib import Path
import re
import subprocess

base = "c326c36164da51cdde3978f744496a479aee31d6"
tags = b'<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/pwa/icons/apple-touch-icon.png"><script defer src="/pwa/register.js"></script>'
link = re.compile(rb'<p class="note"><a href="/pwa/install-(fr|en|ar)\.html">[^<]+</a></p>')
for name in subprocess.check_output(["git", "ls-tree", "-r", "--name-only", base]).decode().splitlines():
    original = subprocess.check_output(["git", "show", f"{base}:{name}"])
    candidate = Path(name).read_bytes()
    if name.endswith(".html") and not name.startswith("google"):
        assert candidate.count(tags) == 1, name
        candidate = candidate.replace(tags, b"", 1)
        if name in {"index.html", "en/index.html", "ar/index.html"}:
            candidate, hits = link.subn(b"", candidate, count=1)
            assert hits == 1, name
    assert candidate == original, name
print("PASS: fichiers existants identiques, hors points d’intégration PWA.")
