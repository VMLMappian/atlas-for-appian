#!/usr/bin/env python3
"""Empaqueta la aplicación en un único index.html autocontenido.

Uso:  python3 build.py
Lee:  index.template.html, styles.css, js/*.js y MANUAL_DE_USUARIO.md
Escribe: index.html (todo inline, abrible con doble clic sin servidor)
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
TEMPLATE = ROOT / "index.template.html"
OUT = ROOT / "index.html"
MANUAL = ROOT / "MANUAL_DE_USUARIO.md"


# ---------------------------------------------------------------------------
# Conversor Markdown -> HTML (subconjunto usado por el manual de usuario)
# ---------------------------------------------------------------------------
def md_inline(s):
    """Formato en línea: código, negrita, cursiva y enlaces."""
    s = html.escape(s)
    s = re.sub(r"`([^`]+)`", r"<code>\1</code>", s)
    s = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"\*([^*]+)\*", r"<em>\1</em>", s)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', s)
    return s


def md_to_html(md):
    lines = md.splitlines()
    out = []
    para = []
    i = 0

    def flush_para():
        nonlocal para
        if para:
            out.append("<p>" + md_inline(" ".join(para)) + "</p>")
            para = []

    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            flush_para()
            i += 1
            continue
        # Bloque de código con ``` o sangrado con 4 espacios
        if line.startswith("```"):
            flush_para()
            buf = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            out.append("<pre><code>" + html.escape("\n".join(buf)) + "</code></pre>")
            continue
        if line.startswith("    "):
            flush_para()
            buf = []
            while i < len(lines) and lines[i].startswith("    "):
                buf.append(lines[i][4:])
                i += 1
            out.append("<pre><code>" + html.escape("\n".join(buf)) + "</code></pre>")
            continue
        # Encabezados
        m = re.match(r"^(#{1,6})\s+(.*)$", line)
        if m:
            flush_para()
            lvl = len(m.group(1))
            out.append(f"<h{lvl}>{md_inline(m.group(2))}</h{lvl}>")
            i += 1
            continue
        # Regla horizontal
        if re.match(r"^\s*-{3,}\s*$", line):
            flush_para()
            out.append("<hr>")
            i += 1
            continue
        # Cita
        if line.startswith(">"):
            flush_para()
            buf = []
            while i < len(lines) and lines[i].startswith(">"):
                buf.append(re.sub(r"^>\s?", "", lines[i]))
                i += 1
            out.append("<blockquote>" + md_inline(" ".join(buf)) + "</blockquote>")
            continue
        # Tabla
        if line.startswith("|"):
            flush_para()
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            if len(rows) >= 2 and all(re.match(r"^:?-+:?$", c) for c in rows[1]):
                header, body = rows[0], rows[2:]
            else:
                header, body = rows[0], rows[1:]
            thead = "<thead><tr>" + "".join("<th>" + md_inline(h) + "</th>" for h in header) + "</tr></thead>"
            tbody = "<tbody>" + "".join(
                "<tr>" + "".join("<td>" + md_inline(c) + "</td>" for c in row) + "</tr>" for row in body
            ) + "</tbody>"
            out.append('<div class="table-wrap"><table>' + thead + tbody + "</table></div>")
            continue
        # Lista sin ordenar
        m = re.match(r"^(\s*)([-*])\s+(.*)$", line)
        if m:
            flush_para()
            items = []
            while i < len(lines):
                mm = re.match(r"^(\s*)([-*])\s+(.*)$", lines[i])
                if not mm:
                    break
                items.append(mm.group(3))
                i += 1
            out.append("<ul>" + "".join("<li>" + md_inline(it) + "</li>" for it in items) + "</ul>")
            continue
        # Lista ordenada
        m = re.match(r"^(\s*)(\d+)[.)]\s+(.*)$", line)
        if m:
            flush_para()
            items = []
            while i < len(lines):
                mm = re.match(r"^(\s*)(\d+)[.)]\s+(.*)$", lines[i])
                if not mm:
                    break
                items.append(mm.group(3))
                i += 1
            out.append("<ol>" + "".join("<li>" + md_inline(it) + "</li>" for it in items) + "</ol>")
            continue
        # Párrafo
        para.append(line)
        i += 1
    flush_para()
    return "\n".join(out)


def wrap_sections(html_body):
    """Envuelve cada sección (h2) en <section> para poder filtrarla con la búsqueda."""
    parts = re.split(r"(?=<h2>)", html_body)
    out = []
    for part in parts:
        m = re.search(r"<h2>(.*?)</h2>", part)
        if m:
            title = re.sub(r"<[^>]+>", "", m.group(1))
            out.append('<section class="manual-section" data-title="' + html.escape(title) + '">\n' + part + "\n</section>")
        else:
            out.append('<div class="manual-intro">\n' + part + "\n</div>")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Empaquetado
# ---------------------------------------------------------------------------
def main():
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    scripts = []
    for name in [
        "parser.js",
        "generator.js",
        "zip.js",
        "zip-reader.js",
        "atlas-model.js",
        "atlas-package.js",
        "atlas-bridge.js",
        "atlas-process-resilience.js",
        "atlas-release.js",
        "atlas-performance.js",
        "atlas-inspection.js",
        "atlas-assurance.js",
        "atlas-findings.js",
        "atlas-diff.js",
        "atlas-records.js",
        "atlas-object-insights.js",
        "atlas-process-layout.js",
        "atlas-impact.js",
        "diagram.js",
        "ai.js",
        "expressions.js",
        "templates.js",
        "bpmn.js",
        "app.js",
    ]:
        scripts.append((ROOT / "js" / name).read_text(encoding="utf-8"))

    html_out = TEMPLATE.read_text(encoding="utf-8")
    html_out = html_out.replace("<!-- __STYLES__ -->", "<style>\n" + css + "\n</style>")

    manual_html = wrap_sections(md_to_html(MANUAL.read_text(encoding="utf-8")))
    html_out = html_out.replace("<!-- __MANUAL__ -->", manual_html)

    scripts_block = "\n".join("<script>\n" + s + "\n</script>" for s in scripts)
    html_out = html_out.replace("<!-- __SCRIPTS__ -->", scripts_block)

    # Manual de usuario en bruto (Markdown) para incluirlo en el ZIP de exportación
    manual_md = json.dumps(MANUAL.read_text(encoding="utf-8"), ensure_ascii=True)
    html_out = html_out.replace("/* __MANUAL_MD__ */", "window.__MANUAL_MD__ = " + manual_md + ";")

    OUT.write_text(html_out, encoding="utf-8")
    print(f"OK -> {OUT} ({OUT.stat().st_size / 1024:.1f} KB, manual {len(manual_html) // 1024} KB)")


if __name__ == "__main__":
    main()
