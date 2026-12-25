"""Bundle the FitDrop web sources into the offline index.html using only Python."""

import argparse
from base64 import b64encode
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "src"
OUTPUT = ROOT / "index.html"
SCRIPTS = ("compress.js", "archive.js", "app.js")


def bundle() -> str:
    html = (SOURCE / "index.html").read_text(encoding="utf-8")
    css = (SOURCE / "style.css").read_text(encoding="utf-8").rstrip()
    sample = b64encode((SOURCE / "sample.webp").read_bytes()).decode("ascii")
    tags = "\n".join(f'<script src="{name}"></script>' for name in SCRIPTS)
    scripts = ["'use strict';"]
    for name in SCRIPTS:
        code = (SOURCE / name).read_text(encoding="utf-8")
        scripts.append(code.removeprefix("'use strict';\n").rstrip())

    # Keep the standalone page limited to its embedded resources.
    replacements = {
        "img-src 'self' blob:": "img-src blob:",
        "style-src 'self' 'unsafe-inline'": "style-src 'unsafe-inline'",
        "script-src 'self'": "script-src 'unsafe-inline'",
        '<link rel="stylesheet" href="style.css">': f"<style>\n{css}\n</style>",
        'src="sample.webp"': f'src="data:image/webp;base64,{sample}"',
        tags: "<script>\n" + "\n".join(scripts) + "\n</script>",
    }
    for original, replacement in replacements.items():
        if html.count(original) != 1:
            raise ValueError(f"Expected one occurrence of {original!r} in src/index.html")
        html = html.replace(original, replacement)
    return html


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="check the current bundle without writing")
    args = parser.parse_args()
    result = bundle()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != result:
            raise SystemExit("The offline page is out of date. Run python build.py.")
        print("The offline page matches its sources.")
    else:
        OUTPUT.write_text(result, encoding="utf-8", newline="\n")
        print(f"Built {OUTPUT}")


if __name__ == "__main__":
    main()
