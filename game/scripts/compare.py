"""Capture paired game views from one local build for art review.

Run python scripts/compare.py --output Rooks-Comparison.png after npm run build.
Both columns come directly from the same offline Chromium tab and game clock.
"""
import argparse
from base64 import b64encode
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 770, 386


def capture(browser, output):
    page = browser.new_page(viewport={'width': WIDTH, 'height': HEIGHT}, offline=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto((ROOT / 'Living-Chess-HD.html').as_uri())
    page.add_style_tag(content="""
      body{display:block!important} #world{height:100vh!important;width:100vw!important}
      aside,#world > :not(#back,#stage){display:none!important}
    """)
    def click(selector):
        page.locator(selector).first.evaluate('b => b.click()')

    def snapshot(high):
        if page.evaluate('chessView().render.hd') != high:
            click('#detail')
        view = page.evaluate('chessView()')
        assert view['render']['hd'] == high
        img = b64encode(page.screenshot(type='png')).decode('ascii')
        return view, img

    cards = []
    def compare(title):
        a, low = snapshot(False)
        b, high = snapshot(True)
        for key in ('time', 'paused', 'grip', 'fen', 'orbit'):
            assert a[key] == b[key], key
        assert low != high
        cards.extend(f'<figure><img src="data:image/png;base64,{im}"><figcaption>{title}</figcaption></figure>'
                     for im in (low, high))

    click('[data-tab=cast]')
    page.wait_for_function('chessView().render.hd')
    click('#zoom')
    compare('Белая ладья')
    click('[data-team=b]')
    click('#angleL')
    compare('Чёрная ладья')
    click('[data-tab=duels]')
    click('#brawl')
    if not page.evaluate('chessView().paused'):
        click('#pause')
    # Sample the event itself, without the 10 ms highlight hold.
    t = page.evaluate("chessView().highlights.find(e=>e.name==='Локоть II').at") - .01
    page.evaluate("""t => {
      const seek=document.querySelector('#seek');
      seek.value = Math.round(10000*t/chessView().duration);
      seek.dispatchEvent(new Event('input'));
    }""", t)
    compare('Удар локтем · '+f'{t:.3f}'.replace('.',',')+' с')
    assert not errors, errors
    page.close()
    sheet = browser.new_page(viewport={'width': WIDTH*2+68, 'height': HEIGHT*3+144}, offline=True)
    sheet.set_content('''<!DOCTYPE html><meta charset="UTF-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:0 26px 26px;background:#191722;
    font-family:Arial,sans-serif;color:#ffe9c3;display:grid;grid-template-columns:1fr 1fr;gap:16px}
    header{font-weight:600;font-size:28px;display:flex;height:70px;align-items:end;gap:16px}
    small{font-size:22px;letter-spacing:1px;color:#e4dacd;font-weight:400}
    figure{position:relative;margin:0;overflow:hidden;border-radius:6px}
    img{display:block;width:100%}figcaption{position:absolute;bottom:16px;left:16px;
    background:#151224dd;color:#fff1d7;font-size:20px;padding:6px 12px;border-radius:4px}
    </style><header>SD <small>Упрощённые модели</small></header>
    <header>HD <small>Модели из постановочных боёв</small></header>''' + ''.join(cards))
    sheet.evaluate('Promise.all([...document.images].map(i=>i.decode()))')
    sheet.screenshot(path=output, type='png', full_page=True)
    sheet.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--chromium', default=os.environ.get('CHROMIUM'))
    args = parser.parse_args()
    if args.output.exists() or args.output.suffix.lower() != '.png':
        parser.error('Specify a new PNG file')
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=args.chromium,
            args=['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-dev-shm-usage'])
        try:
            capture(b, args.output)
        finally:
            b.close()
