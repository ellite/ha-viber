#!/usr/bin/env python3
"""Build-time helper: splice local scripts into ttyd's self-contained index page.

Usage: inject.py <dumped-index.html> <output.html> <script.js> [script.js ...]
"""
import sys

def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    src, dst, *js_paths = sys.argv[1:]
    html = open(src, encoding="utf-8").read()
    if "</body>" not in html:
        sys.exit("error: ttyd index page has no </body> - ttyd layout changed?")
    blocks = []
    for p in js_paths:
        js = open(p, encoding="utf-8").read()
        if "</script" in js.lower():
            sys.exit(f"error: {p} must not contain '</script'")
        blocks.append(f"<script>\n{js}\n</script>")
    html = html.replace("</body>", "\n".join(blocks) + "</body>", 1)
    open(dst, "w", encoding="utf-8").write(html)
    print(f"wrote {dst} ({len(html)} bytes)")

main()
