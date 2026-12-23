"""Offline UI smoke test. Build first with npm run build, then run

    python -m pip install playwright
    python -m playwright install chromium
    python test/browser.py

Pass --chromium PATH or set CHROMIUM to use an existing Chromium executable.
"""
import argparse
import os
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright

HTML = Path(__file__).resolve().parents[1] / 'Living-Chess.html'
START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
CAPTURE = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'


def state(page, **expected):
    page.wait_for_function("""expected => {
        const v = window.chessView?.()
        return v && Object.keys(expected).every(k => v[k] === expected[k])
    }""", arg=expected)
    return page.evaluate('chessView()')


def idle(page, ply, **expected):
    return state(page, mode='board', busy=False, ply=ply, **expected)


def square(name):
    return f'[data-square="{name}"]'


def move(page, lan, tap=False):
    source, target = lan[:2], lan[2:]
    press = page.tap if tap else page.click
    press(square(source))
    state(page, selected=source)
    assert page.locator(square(target)).evaluate(
        "b => b.matches('.legal,.capture')"), lan
    press(square(target))


def layout(page):
    assert page.locator('[data-square]').count() == 64
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    # Every square must be inside the viewport and reachable below the toolbar.
    covered = page.locator('[data-square]').evaluate_all("""cells => cells
        .filter(b => {
            const r = b.getBoundingClientRect()
            return r.left < 0 || r.top < 0 || r.right > innerWidth ||
                r.bottom > innerHeight ||
                document.elementFromPoint(r.x+r.width/2, r.y+r.height/2) !== b
        }).map(b => b.dataset.square)""")
    assert not covered, covered


def desktop(page):
    assert idle(page, 0, fen=START)['render']['triangles'] > 0
    layout(page)
    page.click(square('e2'))
    state(page, selected='e2')
    assert page.locator('.legal').count() == 2
    page.click(square('e5'))  # illegal three-square advance
    idle(page, 0, fen=START, selected=None)
    page.select_option('#cinema', 'quick')
    move(page, 'e2e4')
    idle(page, 1)
    move(page, 'd7d5')
    before = idle(page, 2)['fen']
    move(page, 'e4d5')
    first = state(page, mode='fight', busy=True, ply=3, fen=CAPTURE)
    assert page.inner_text('#slow') == '×2'
    page.click('#pause')
    t = state(page, paused=True)['time']
    page.click('#slow')
    assert page.inner_text('#slow') == '×1' and state(page)['time'] == t
    page.click('#pause')
    page.wait_for_function('t => chessView().time > t', arg=t)
    page.click('#skip')
    idle(page, 3, fen=CAPTURE)
    assert 'exd5' in page.inner_text('#history')
    page.click('#replay')
    state(page, mode='fight', variant=1-first['variant'])
    page.keyboard.press('Escape')
    idle(page, 3, fen=CAPTURE)
    print('PASS  moves, capture, pause, rate, skip and alternate replay')

    for button in ('#flip', '#top', '#sound'):
        page.click(button)
    page.reload()
    idle(page, 3, fen=CAPTURE)
    layout(page)
    assert page.locator('#flip.active,#top.active').count() == 2
    # The tiles and plinth must be in the camera frustum as well as the soldiers.
    assert state(page)['render']['calls'] >= 20
    assert page.get_attribute('#sound', 'aria-pressed') == 'false'
    assert page.input_value('#cinema') == 'quick'
    page.click('[data-tab=cast]')
    state(page, mode='cast', tab='cast')
    page.click('[data-piece=b]')
    page.click('[data-team=b]')
    page.click('#hands')
    assert page.locator('#hands.active').count() == 1
    page.click('[data-tab=duels]')
    page.select_option('#range', 'close')
    page.click('[data-scene=ram]')
    state(page, tab='duels', mode='fight')
    assert 'c2–c3' in page.inner_text('#caption')
    page.click('#skip')
    page.click('[data-tab=game]')
    idle(page, 3, tab='game', fen=CAPTURE)
    page.click('#undo')
    idle(page, 2, fen=before)
    assert page.is_disabled('#replay')
    page.click('#new')
    page.locator('#confirm[open]').wait_for()
    page.keyboard.press('Escape')
    page.locator('#confirm').wait_for(state='hidden')
    idle(page, 2, fen=before)
    page.click('#new')
    page.click('#reset')
    idle(page, 0, fen=START)
    print('PASS  saved game and options, cast, exhibition, undo and reset')

    page.select_option('#opponent', 'cpu')
    page.select_option('#cinema', 'off')
    move(page, 'g1f3')
    assert idle(page, 2)['fen'].split()[1] == 'w'
    page.click('#undo')
    idle(page, 0, fen=START)
    print('PASS  computer reply and paired undo')


def mobile(page):
    assert idle(page, 0, fen=START)['render']['triangles'] > 0
    layout(page)
    move(page, 'd2d4', tap=True)
    idle(page, 1)
    page.tap('#undo')
    idle(page, 0, fen=START)
    print('PASS  360 × 640 touch board, move and undo')


def fallback(page):
    assert not idle(page, 0, fen=START).get('render')
    layout(page)
    assert page.locator('#squares .flat').count() == 64
    assert page.is_disabled('#cinema') and page.input_value('#cinema') == 'off'
    assert page.is_disabled('[data-tab=duels]') and page.is_disabled('[data-tab=cast]')
    for ply, lan in enumerate(('f2f3', 'e7e5', 'g2g4', 'd8h4'), 1):
        move(page, lan)
        idle(page, ply)
    assert 'Мат' in page.inner_text('#status') and 'Qh4#' in page.inner_text('#history')
    page.click('#undo')
    idle(page, 3)
    assert 'Мат' not in page.inner_text('#status')
    print('PASS  WebGL disabled, flat board, checkmate and undo')


def special_moves(page):
    def setup(fen, cinema='off'):
        page.evaluate("""([start,cinema]) => localStorage.setItem('living-chess-04',
            JSON.stringify({game:JSON.stringify({version:1,start,moves:[]}),cinema}))""", [fen,cinema])
        page.reload()
        idle(page, 0, fen=fen)

    setup('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
    move(page, 'e1c1')
    assert '2KR3R' in idle(page, 1)['fen']
    setup('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 3', 'auto')
    move(page, 'e5d6')
    state(page, mode='fight')
    page.click('#skip')
    assert '/3P4/8/' in idle(page, 1)['fen']
    for fen, lan, idx, final in [
        ('r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7a8', 3, 'N3k3/'),
        ('4k3/8/8/8/8/8/1p6/R3K3 b - - 0 1', 'b2a1', 1, '/r3K3 '),
    ]:
        setup(fen)
        move(page, lan)
        assert page.locator('#promotion[open] #choices button').count() == 4
        page.keyboard.press('Escape')
        idle(page, 0, fen=fen)
        page.click(square(lan[2:]))
        page.locator('#choices button').nth(idx).click()
        assert final in idle(page, 1)['fen']
        page.click('#undo')
        idle(page, 0, fen=fen)
    print('PASS  castling, en passant, promotion with capture, cancellation and undo on both sides')


def rook_grip(page):
    # Start from a non-empty game. Demos must neither advance it nor reset it.
    idle(page, 0, fen=START)
    move(page, 'e2e4')
    fen = idle(page, 1)['fen']
    page.click('[data-tab=duels]')
    idle(page, 1, tab='duels', fen=fen)
    controls = page.locator('#adjust input')
    assert controls.count() == 5

    def strength():
        return controls.evaluate_all('inputs => inputs.map(i=>+i.value)')

    def begin(level):
        page.click(f'[data-blow={level}]')
        view = state(page, mode='fight', busy=True, tab='duels', ply=1, fen=fen)
        assert view['grip']['level'] == level
        assert page.is_visible('#telemetry') and page.locator('#forces b').count() == 5
        return view['grip']['impulse']

    def inspect():
        return state(page, mode='fight', busy=True, paused=True, ply=1, fen=fen)

    def leave():
        page.click('#skip')
        assert idle(page, 1, tab='duels', fen=fen)['grip'] is None
        assert not page.is_visible('#telemetry') and not page.is_visible('#transport')

    assert strength() == [100]*5
    light = begin('light')
    page.press('#seek', 'Home')  # seeking during playback must pause
    assert inspect()['time'] == 0
    page.click('#moment')
    shot = inspect()
    assert shot['grip']['state'] == 'held' and shot['grip']['release'] is None
    assert page.is_visible('#macro.active')
    page.click('#macro')
    assert not page.is_visible('#macro.active') and inspect()['time'] == shot['time']
    page.click('#macro')
    assert page.is_visible('#macro.active')
    leave()

    medium = begin('medium')
    page.click('#moment')  # jump to the contact, also pausing playback
    assert inspect()['grip']['state'] == 'sliding'
    page.press('#seek', 'End')
    saved = inspect()['grip']
    assert saved['state'] == 'recovered' and saved['release'] is None
    assert .005 < saved['slip'] < .015 and min(saved['forces']) > 0
    leave()

    heavy = begin('heavy')
    assert light < medium < heavy
    page.click('#moment')
    shot = inspect()
    grip = shot['grip']
    assert grip['state'] == 'sliding' and shot['time'] < grip['release']
    assert 0 < sum(n > 0 for n in grip['forces']) < 5
    # Derive the slider scale from the actual contact time.
    pos = float(page.input_value('#seek')) / shot['time']
    page.fill('#seek', str(round((grip['release']+.10)*pos)))
    flying = inspect()['grip']
    assert flying['state'] == 'released' and flying['airborne']
    assert flying['forces'] == [0]*5 and flying['palmForce'] == 0
    page.press('#seek', 'End')
    landed = inspect()['grip']
    assert landed['state'] == 'released' and not landed['airborne']
    page.press('#seek', 'Home')
    restored = inspect()['grip']
    assert restored['state'] == 'held' and min(restored['forces']) > 0
    page.click('#moment')
    assert inspect()['grip'] == grip
    leave()

    page.click('#bench summary')
    controls.nth(3).press('ArrowRight')
    assert strength() == [100,100,100,101,100]
    page.click('#tighten')
    assert strength() == [120]*5
    assert begin('heavy') == heavy
    page.press('#seek', 'End')
    retained = inspect()['grip']
    assert retained['state'] == 'recovered' and retained['release'] is None
    assert retained['slip'] < landed['slip'] and sum(retained['forces']) > 0
    leave()
    # The dedicated cinematic uses its own standard grip. The controls in
    # the comparison bench must keep their previous values.
    page.click('#brawl')
    clip = state(page, mode='fight', busy=True, tab='duels', ply=1, fen=fen)
    assert not page.is_visible('#telemetry')
    assert clip['grip']['release'] is not None
    assert [x['name'] for x in clip['highlights']] == [
        'Таран', 'Локоть I', 'Локоть II', 'Натиск', 'Ответ', 'Финал']
    for cue in clip['highlights']+[clip['highlights'][0]]:
        assert page.inner_text('#moment') == cue['name']
        page.click('#moment')
        pose = inspect()
        assert abs(pose['time'] - cue['at']) < .001
        assert pose['grip']['state'] == 'released'
    page.click('#pause')
    page.wait_for_function('t=>chessView().time>t', arg=pose['time'])
    leave()
    assert strength() == [120]*5
    print('PASS  unarmed duel, six contact stops, rewind, resume, comparison settings and live FEN')
    page.click('#normal')
    assert strength() == [100]*5
    assert begin('heavy') == heavy
    page.click('#moment')
    assert inspect()['grip'] == grip
    page.press('#seek', 'End')
    assert inspect()['grip'] == landed
    leave()

    page.click('[data-tab=cast]')
    page.click('[data-piece=r]')
    page.click('[data-team=b]')
    page.click('#hands')
    assert state(page, mode='cast', tab='cast', ply=1, fen=fen)['grip'] is None
    assert page.is_visible('#hands.active') and page.is_enabled('#attack')
    page.click('[data-tab=game]')
    idle(page, 1, tab='game', fen=fen)
    assert 'e4' in page.inner_text('#history')
    page.click('#undo')
    idle(page, 0, fen=START)
    print('PASS  rook grip, three impacts, seek, macro, 100/120% squeeze, reset, gallery and game')


def check(browser, scenario, **viewport):
    errors = []
    ctx = browser.new_context(offline=True, service_workers='block', **viewport)
    page = ctx.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda req: errors.append(req.url)
            if req.url.startswith(('http:', 'https:')) else None)
    try:
        page.goto(HTML.as_uri())
        scenario(page)
        assert not errors, errors
    except Exception:
        print(scenario.__name__, errors, page.evaluate('window.chessView?.()'))
        raise
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', default=os.getenv('CHROMIUM'))
    options = parser.parse_args()
    start = monotonic()
    with sync_playwright() as p:
        for webgl in (True, False):
            flags = (['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
                     if webgl else ['--disable-webgl'])
            browser = p.chromium.launch(executable_path=options.chromium, args=flags)
            try:
                if webgl:
                    check(browser, desktop)
                    check(browser, special_moves)
                    check(browser, rook_grip)
                    check(browser, mobile, viewport={'width': 360, 'height': 640},
                          is_mobile=True, has_touch=True)
                else:
                    check(browser, fallback)
            finally:
                browser.close()
    print(f'PASS  offline file, no page errors or HTTP requests ({monotonic()-start:.1f}s)')


if __name__ == '__main__':
    main()
