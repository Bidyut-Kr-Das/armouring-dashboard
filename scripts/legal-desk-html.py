#!/usr/bin/env python3
"""Makes lib/legal/desk-html.ts from the MD's Legal app page (claude.ai artifact 188ae872-...), so the company app's Legal desk
is the exact same page (MD, 22-Dec-26: colours, view, everything). Run after every change to that page:
    python3 scripts/legal-desk-html.py <path to the Legal app's index.html>
Only claude.ai-only lines change: the database comes from /api/legal/docs (the shim in lib/legal/desk-shim.ts); and the
page's width caps are taken out, as on every page of this app."""
import json, re, sys
src = open(sys.argv[1], encoding="utf-8").read()
swap = {
    "Asking needs you to be signed in to claude.ai.": "Ask the manager works in the Legal app on claude.ai for now.",
    "The app needs you to be signed in to claude.ai to load and save cards.": "Could not reach the Legal records. Reload the page.",
    "Still connecting… if this stays, sign in to claude.ai and reload.": "Still loading… if this stays, reload the page.",
}
for a, b in swap.items():
    assert a in src, a
    src = src.replace(a, b)
src = re.sub(r'<script type="module">const h=self\.claude\?\.hot[\s\S]*?</script>\s*', "", src)  # claude.ai live-reload only
assert "self.claude?.hot" not in src
# No max width on any page (user, 22-Dec-26, CLAUDE.md): the page fills the window here. Declarations only, never an @media query.
src = re.sub(r"(?<=[{;])max-width:[^;}]*;?", "", src)
i = src.index("<script>")
src = src[:i] + "<!--SHIM-->" + src[i:]
out = "// Made by scripts/legal-desk-html.py from the MD's Legal app page: do not edit here, change that page and run the script.\n"
out += "export const DESK_HTML = " + json.dumps(src, ensure_ascii=False) + ";\n"
open("lib/legal/desk-html.ts", "w", encoding="utf-8").write(out)
print("lib/legal/desk-html.ts", len(src), "chars")
