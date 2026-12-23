"""HD rooks. Run after npm run build with python test/hd.py.

Uses one Chromium browser and the Python Playwright package. Override Chromium
with --chromium PATH or CHROMIUM. HTTP coverage uses a private loopback port.
"""
import argparse
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


GAME = Path(__file__).resolve().parents[1]
LIGHT = GAME / 'Living-Chess.html'
FULL = GAME / 'Living-Chess-HD.html'
PACK = '/assets/rooks.bin.gz'
PAIR = ['Ivory', 'Onyx']


@contextmanager
def serve():
    """Serve only the two public resources. Disable caching to detect refetches."""
    requested = []

    class Static(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == '/favicon.ico':
                self.send_response(204)
                self.end_headers()
                return
            requested.append(self.path)
            if self.path == '/':
                data, mime = LIGHT.read_bytes(), 'text/html; charset=utf-8'
            elif self.path == PACK:
                data, mime = (GAME / PACK[1:]).read_bytes(), 'application/gzip'
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), Static) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/', requested
        finally:
            server.shutdown()
            worker.join()


def check(page, mode, skins):
    view = page.evaluate('chessView()')
    assert view['mode'] == mode, view
    assert view['render']['hd'] == bool(skins), view
    assert sorted(view['render']['skins']) == skins, view
    if skins:
        assert page.get_attribute('#detail', 'aria-pressed') == 'true'
    return view


def hit_targets(page, selectors):
    """The mobile buttons have to fit and be reachable through the overlays."""
    bad = page.evaluate("""selectors => selectors.filter(selector => {
      const b = document.querySelector(selector), r = b.getBoundingClientRect();
      return !r.width || !r.height || r.left < 0 || r.top < 0 ||
        r.right > innerWidth || r.bottom > innerHeight ||
        !b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    })""", selectors)
    assert not bad, bad
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')


def gallery(page, press):
    press('[data-tab=cast]')
    check(page, 'cast', ['Ivory'])
    hit_targets(page, ['#zoom', '#hands', '#detail'])
    press('#zoom')
    first = page.locator('#stage canvas').screenshot()
    press('[data-team=b]')
    check(page, 'cast', ['Onyx'])
    assert page.locator('#stage canvas').screenshot() != first
    for label in ('Левая', 'В рост'):
        press('#hands')
        assert page.inner_text('#hands') == label
        check(page, 'cast', ['Onyx'])
    press('[data-piece=b]')
    check(page, 'cast', [])
    assert page.is_hidden('#detail')
    press('[data-piece=r]')
    check(page, 'cast', ['Onyx'])


def run(browser, url, hd, requested=None, mobile=False):
    web = requested is not None
    viewport = {'width': 360, 'height': 640} if mobile else {'width': 960, 'height': 540}
    ctx = browser.new_context(viewport=viewport, has_touch=mobile, is_mobile=mobile,
                              offline=not web, service_workers='block')
    errors = []
    page = ctx.new_page()
    page.set_default_timeout(30000)
    press = page.tap if mobile else page.click
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:800]) if m.type == 'error' else None)
    page.on('requestfailed', lambda r: errors.append(r.url[:150]))
    page.on('request', lambda r: errors.append(r.url[:150]) if
            r.url.startswith(('http:', 'https:')) and not (web and r.url.startswith(url)) else None)
    try:
        page.goto(url)
        start = check(page, 'board', [])
        assert start['render']['triangles'] > 0
        assert page.is_hidden('#detail')
        assert page.locator('#rook-pack').count() == int(hd and not web)
        press('[data-tab=duels]')
        if web:
            assert requested == ['/'], requested
        press('#brawl')
        press('#pause')
        if hd:
            page.wait_for_function("document.body.dataset.detail === 'ready'")
        else:
            assert page.is_hidden('#detail')
        press('#moment')
        snap = check(page, 'fight', PAIR if hd else [])
        assert snap['paused'] and snap['grip']['state'] == 'released', snap
        if hd:
            if web:
                assert requested == ['/', PACK], requested
            hit_targets(page, ['#detail', '#pause', '#moment', '#skip', '#nextTick', '#prevTick'])
            canvas = page.locator('#stage canvas')
            detailed = canvas.screenshot()
            for skins in ([], PAIR):
                press('#detail')
                current = check(page, 'fight', skins)
                for key in ('paused', 'time', 'fen', 'grip', 'highlights', 'variant'):
                    assert current[key] == snap[key], key
                if not skins:
                    assert page.get_attribute('#detail', 'aria-pressed') == 'false'
                    assert canvas.screenshot() != detailed
            press('#nextTick')
            step = check(page, 'fight', PAIR)
            assert abs(step['time'] - snap['time'] - 1/120) < 1e-8
            press('#prevTick')
            assert abs(check(page, 'fight', PAIR)['time'] - snap['time']) < 1e-8
            box = canvas.bounding_box()
            x, y = box['width']*.42, box['height']*.56
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x+80, y-52)
            page.mouse.up()
            changed = check(page, 'fight', PAIR)
            assert abs(changed['time'] - snap['time']) < 1e-8 and changed['paused']
            assert abs(changed['orbit']['yaw']) > .9 and changed['orbit']['zoom'] < -.2
            assert canvas.screenshot() != detailed
            page.mouse.dblclick(x, y)
            assert check(page, 'fight', PAIR)['orbit'] == {'yaw': 0, 'zoom': 0}
            press('#moment')
            assert check(page, 'fight', PAIR)['time'] > snap['time']
        press('#skip')
        assert check(page, 'board', [])['fen'] == start['fen']
        assert page.is_hidden('#detail')
        if hd:
            gallery(page, press)
            press('[data-tab=game]')
            end = check(page, 'board', [])
            assert end['fen'] == start['fen']
            assert end['render']['calls'] == start['render']['calls']
            assert end['render']['triangles'] == start['render']['triangles']
        if web:
            assert requested == ['/', PACK], requested
        assert not errors, errors
        print('PASS', 'HTTP, single deferred pack' if web else 'offline file',
              'HD' if hd else 'SD', viewport)
    except Exception:
        print('FAIL', errors, requested, page.evaluate('window.chessView?.()'))
        raise
    finally:
        ctx.close()


def capture_retry(browser, url, requests):
    """Play a legal rook capture. Simulate a corrupted pack and recover on the same move."""
    ctx = browser.new_context(viewport={'width': 960, 'height': 540}, service_workers='block')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    def move(uci):
        for sq in (uci[:2], uci[2:]):
            page.locator(f'[data-square="{sq}"]').evaluate('element => element.click()')

    try:
        page.goto(url)
        page.select_option('#cinema', 'off')
        for ply, uci in enumerate(('a2a4', 'b7b5', 'a4b5', 'a7a6'), 1):
            move(uci)
            page.wait_for_function('ply => chessView().ply === ply && !chessView().busy', arg=ply)
        assert requests == ['/']
        old = check(page, 'board', [])['fen']
        page.select_option('#cinema', 'auto')
        page.route('**/assets/rooks.bin.gz', lambda r: r.fulfill(body=b'bad gzip'), times=1)
        move('a1a6')
        page.wait_for_function("document.body.dataset.detail === 'error'")
        page.click('#pause')
        state = check(page, 'fight', [])
        assert state['paused'] and state['ply'] == 5
        assert state['fen'].split()[0].split('/')[2] == 'R7'
        page.click('#detail')
        page.wait_for_function("document.body.dataset.detail === 'ready'")
        recovered = check(page, 'fight', ['Ivory'])
        for key in ('paused', 'time', 'fen', 'ply'):
            assert state[key] == recovered[key]
        assert requests == ['/', PACK]
        page.click('#skip')
        assert check(page, 'board', [])['fen'] == state['fen']
        page.click('#undo')
        assert check(page, 'board', [])['fen'] == old
        assert not errors, errors
        print('PASS HTTP rook vs pawn, invalid pack, manual HD retry, skip and undo')
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', default=os.environ.get('CHROMIUM'))
    opts = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=opts.chromium, args=[
            '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            '--disable-dev-shm-usage'])
        try:
            run(browser, LIGHT.as_uri(), hd=False)
            run(browser, FULL.as_uri(), hd=True, mobile=True)
            with serve() as (url, requests):
                run(browser, url, hd=True, requested=requests)
            with serve() as (url, requests):
                capture_retry(browser, url, requests)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
