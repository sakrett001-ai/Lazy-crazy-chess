"""Build and check a trusted Living Chess checkout. No installation or network calls."""
import argparse
import gzip
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys

class Bundle(HTMLParser):
    def __init__(self):
        super().__init__()
        self.remote = []
        self.ids = set()
        self.inline = 0

    def handle_starttag(self, tag, attrs):
        opts = dict(attrs)
        if "id" in opts:
            self.ids.add(opts["id"])
        if tag == "script" and not opts.get("src"):
            self.inline += 1
        for attr in ("src", "href", "xlink:href", "poster", "srcset"):
            url = opts.get(attr)
            if url and not url.startswith(("#", "data:")):
                self.remote.append(url[:100])

def run(directory, *args):
    proc = subprocess.run(args, cwd=directory, text=True, capture_output=True, timeout=240)
    if proc.returncode:
        raise RuntimeError((proc.stdout + proc.stderr)[-3000:])
    return proc.stdout

def audit(directory, cap):
    directory = directory.expanduser().resolve()
    package = json.loads((directory / "package.json").read_text())
    if package["name"] != "living-chess":
        raise ValueError("Expected the game directory with package name living-chess")
    tests = sorted(str(f.relative_to(directory)) for f in (directory / "test").glob("*.test.mjs"))
    if not tests:
        raise ValueError("No test suites found")
    result = run(directory, "node", "--test", "--test-reporter=tap", *tests)
    passed = re.search(r"^# pass (\d+)", result, re.M)
    if not passed or int(passed[1]) == 0:
        raise ValueError("No passing tests")
    run(directory, "node", "scripts/build.mjs")
    data = (directory / "Living-Chess.html").read_bytes()
    html = data.decode()
    page = Bundle()
    page.feed(html)
    missing = {"stage", "squares", "transport", "choices", "roster"} - page.ids
    media = bool(re.search(r"data:(?:video/|audio/|model/|application/octet-stream)[^,]{0,80};base64,", html, re.I))
    external_css = re.findall(r"""url\(\s*['"]?((?:https?:)?//[^'")]+)""", html)
    return dict(ok=0 < len(data) <= cap and not (missing or page.remote or external_css or media) and page.inline > 0,
                pass_count=int(passed[1]), suites=len(tests), bytes=len(data),
                gzip_bytes=len(gzip.compress(data, mtime=0)), cap=cap, missing=sorted(missing),
                linked=page.remote+external_css, embedded_media=media, inline_scripts=page.inline)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--max-bytes", type=int, default=1_500_000)
    args = parser.parse_args()
    try:
        report = audit(args.game, args.max_bytes)
    except (ValueError, OSError, KeyError, RuntimeError, subprocess.TimeoutExpired) as exc:
        report = dict(ok=False, error=str(exc))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    sys.exit(0 if report["ok"] else 1)
