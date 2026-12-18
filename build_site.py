"""Build the static site: site/ (sources) + data/results.json -> docs/ (served by GitHub Pages).

    python build_site.py [--results data/results.json] [--out docs]
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

SRC = Path("site")
ASSETS = ["favicon.svg", "styles.css", "theme.js", "app.js", "vendor/chart.umd.js", "vendor/CHART_JS_LICENSE.md"]
PLACEHOLDER = "__DATA__"


def embed_json(results: dict) -> str:
    """JSON that is safe inside <script type="application/json">.

    Escaping "<" stops a value such as "</script>" or "<!--" from ending or
    confusing the block; U+2028/9 are escaped for older JS parsers.
    """
    text = json.dumps(results, separators=(",", ":"), ensure_ascii=False)
    return (text.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
                .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def build(results_path: Path, out: Path) -> Path:
    results = json.loads(results_path.read_text(encoding="utf-8"))
    template = (SRC / "index.html").read_text(encoding="utf-8")
    if template.count(PLACEHOLDER) != 1:
        raise SystemExit(f"{SRC / 'index.html'} must contain {PLACEHOLDER} exactly once")

    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(template.replace(PLACEHOLDER, embed_json(results)), encoding="utf-8")
    for rel in ASSETS:
        dest = out / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(SRC / rel, dest)
    (out / ".nojekyll").touch()   # serve files as-is on GitHub Pages
    return out / "index.html"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--results", type=Path, default=Path("data/results.json"))
    ap.add_argument("--out", type=Path, default=Path("docs"))
    args = ap.parse_args()
    print("built", build(args.results, args.out))


if __name__ == "__main__":
    main()
