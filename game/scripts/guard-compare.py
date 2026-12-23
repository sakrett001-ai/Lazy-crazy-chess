#!/usr/bin/env python3
"""Compare HD shield guards from above at 1× and ¼× on the same game clock.

From the new checkout after npm ci, run
python scripts/guard-compare.py --base /path/to/0.12 --work /tmp/guard-review
Requires Playwright Chromium (or CHROMIUM), FFmpeg with drawtext and DejaVu Sans.
"""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FPS = 48
TIMES = [min(1.27, i / FPS) for i in range(62)]


def capture(source, folder):
    folder.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=folder) as d:
        clone = Path(d)
        shutil.copytree(source / 'src', clone / 'src')
        (clone / 'scripts').mkdir()
        shutil.copy(source / 'scripts/build.mjs', clone / 'scripts')
        (clone / 'assets').symlink_to(source / 'assets')
        (clone / 'node_modules').symlink_to(ROOT / 'node_modules')
        # In both temporary builds lock the camera 41° above the horizon.
        (clone / 'src/combat-camera.mjs').write_text(
            'export function combatCamera(){return {x:-.31,y:.652,z:0,yaw:0,lift:.88,distance:2.075}}')
        subprocess.run(['node', 'scripts/build.mjs'], check=True, cwd=clone)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),
                args=['--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
            page = browser.new_page(viewport={'width': 960, 'height': 464}, offline=True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto((clone / 'Living-Chess-HD.html').as_uri())
            page.add_style_tag(content='#world > :not(#back,#stage,#rigLayer){display:none!important}')
            page.evaluate("""() => {
                document.querySelector('[data-tab=duels]').click();
                document.querySelector('#brawl').click();
                if (!chessView().paused) document.querySelector('#pause').click();
            }""")
            page.wait_for_function("document.body.dataset.detail==='ready'", timeout=90000)
            for i, t in enumerate(TIMES):
                state = page.evaluate("""t => {
                    const seek = document.querySelector('#seek');
                    seek.value = Math.round(t * 10000 / chessView().duration);
                    seek.dispatchEvent(new Event('input'));
                    const v = chessView();
                    return [v.time, v.paused, v.render.hd, v.render.skins];
                }""", t)
                if (errors or abs(state[0] - t) > .0005 or not state[1] or not state[2]
                        or sorted(state[3]) != ['Ivory', 'Onyx']):
                    raise RuntimeError((i, state, errors))
                page.screenshot(path=folder / f'{i:03d}.png')
                if i % 10 == 0 or i == len(TIMES)-1:
                    print(folder.name, i, state[0], flush=True)
            browser.close()


def encode(work):
    def label(text, x, y, size=31):
        return (f"drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:fontsize={size}:text='{text}':"
                f"x={x}:y={y}:fontcolor=white:shadowcolor=black@0.55:shadowy=2")

    for folder in ('before', 'after'):
        for i in range(len(TIMES)):
            path = work / folder / f'{i:03d}.png'
            if not path.is_file():
                raise FileNotFoundError(path)
    # Pad only the endpoints. Slow motion reuses the exact same source frames.
    graph = (
        f"[0:v]trim=end_frame={len(TIMES)}[old];[1:v]trim=end_frame={len(TIMES)}[new];"
        "[old][new]vstack=inputs=2,"
        "drawbox=x=0:y=462:w=iw:h=4:c=0x131020:t=fill,"
        "drawbox=x=21:y=18:w=6:h=34:c=0xffcb8b:t=fill,"
        "drawbox=x=21:y=482:w=6:h=34:c=0x83f1db:t=fill,"
        f"{label('0.12', 40, 23)},{label('Новая стойка', 40, 487)},split=2[fast][slow];"
        "[fast]tpad=start_mode=clone:start=52:stop_mode=clone:stop=18,"
        f"{label('1×', 'w-tw-24', 23)}[a];"
        f"[slow]setpts=4*PTS,fps={FPS},"
        "tpad=start_mode=clone:start=30:stop_mode=clone:stop=22,"
        f"{label('0,25×', 'w-tw-24', 23)}[b];"
        "[a][b]concat=n=2:v=1:a=0[out]")
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
                    '-framerate', str(FPS), '-i', 'before/%03d.png',
                    '-framerate', str(FPS), '-i', 'after/%03d.png',
                    '-filter_complex', graph, '-map', '[out]', '-r', str(FPS),
                    '-c:v', 'libx264', '-crf', '18', '-threads', '3', '-pix_fmt', 'yuv420p',
                    '-movflags', '+faststart', 'Rooks-Guard-Compare.mp4'], cwd=work, check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', type=Path, help='Checkout of 0.12 with assets/rooks.bin.gz')
    parser.add_argument('--work', type=Path, required=True, help='Dedicated output directory')
    parser.add_argument('--part', choices=['both', 'before', 'after', 'encode'], default='both')
    args = parser.parse_args()
    work = args.work.resolve()
    if args.part in ('before', 'both'):
        if not args.base:
            parser.error('--base required for the 0.12 capture')
        capture(args.base.resolve(), work / 'before')
    if args.part in ('after', 'both'):
        capture(ROOT, work / 'after')
    if args.part != 'before':
        encode(work)
