"""Offline skeleton review. Run python test/skeleton.py after npm run build."""
import argparse
import math
import os
from playwright.sync_api import sync_playwright

from hd import FULL, PAIR, hit_targets


def review(page):
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('requestfailed', lambda req: errors.append(req.url[:120]))
    page.goto(FULL.as_uri())
    tap = page.tap

    def state():
        assert not errors, errors
        return page.evaluate('chessView()')

    def skeleton(color):
        v = state()
        assert page.is_visible('#rigLayer')
        assert page.get_attribute('#skeleton', 'aria-pressed') == 'true'
        assert v['rig']['color'] == color, v['rig']
        for side in ('left', 'right'):
            for axis in ('elbow', 'wrist', 'knee', 'ankle'):
                assert math.isfinite(v['rig']['readings'][side][axis])
        return v

    start = state()
    tap('[data-tab=duels]')
    tap('#stanceLab')
    page.wait_for_function("document.body.dataset.detail === 'ready'")
    base = skeleton('w')
    assert base['time'] == 0 and base['paused'] and base['rig']['overhead']
    assert base['rig']['plant'] == [True, True] and base['rig']['margin'] > 0
    assert len(base['rig']['hull']) >= 4 and abs(base['rig']['mass'] - 119) < 1e-5
    hit_targets(page, ['#rigSide', '#footCam', '#skeleton', '#detail', '#nextTick', '#prevTick', '#sound'])
    tap('#rigSide')
    black = skeleton('b')['rig']
    assert black['mass'] > 130 and black['overhead']
    tap('#moment')
    ram = skeleton('b')
    assert abs(black['mass'] - ram['rig']['mass'] - 2.7) < 1e-5
    assert 0 < ram['rig']['activation'] <= 1
    tap('#footCam')
    low = skeleton('b')
    assert not low['rig']['overhead'] and low['time'] == ram['time']
    assert low['rig']['hull'] == ram['rig']['hull']
    tap('#skip')
    assert state()['fen'] == start['fen']
    tap('[data-tab=duels]')
    print('PASS overhead stance, mobile buttons, mass on release, camera switch, position unchanged')
    tap('#jointLab')
    page.wait_for_function("document.body.dataset.detail === 'ready'")
    first = skeleton('b')
    assert first['mode'] == 'fight' and first['paused'] and first['render']['hd']
    assert first['rig']['side'] == 1
    # Highlight buttons stop 10 ms after impact. The lab opens exactly at contact.
    mark = next(e for e in first['highlights'] if e['name'] == 'Локоть II')
    assert abs(mark['at'] - .01 - first['time']) < 1e-8
    assert page.eval_on_selector('#rigLayer', '''c => {
      const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return getComputedStyle(c).pointerEvents === 'none' && pixels.some(x => x);
    }''')
    targets = ['#skeleton', '#rigSide', '#prevTick', '#nextTick', '#detail',
               '#sound', '#moment', '#pause', '#slow', '#skip']
    hit_targets(page, targets)
    print('PASS second elbow, drawn overlay and touch targets at 360 x 640')
    tap('#rigSide')
    other = skeleton('w')
    assert other['rig']['side'] == 0 and other['time'] == first['time']
    tap('#prevTick')
    assert abs(skeleton('w')['time'] + 1/120 - first['time']) < 1e-8
    tap('#nextTick')
    for high in (False, True):
        tap('#detail')
        s = skeleton('w')
        assert s['paused'] and abs(s['time'] - first['time']) < 1e-8
        assert s['render']['hd'] == high and s['fen'] == start['fen']
    tap('#skeleton')
    assert state()['rig'] is None and page.is_hidden('#rigSide') and page.is_hidden('#rigLayer')
    tap('#skeleton')
    assert abs(skeleton('w')['time'] - first['time']) < 1e-8
    page.set_viewport_size({'width': 960, 'height': 540})
    hit_targets(page, targets)
    tap('#skip')
    board = state()
    assert board['mode'] == 'board' and board['fen'] == start['fen'] and board['rig'] is None
    assert page.is_hidden('#rigLayer') and page.is_hidden('#skeleton')
    print('PASS change side, step, switch detail, toggle, landscape, skip to board')
    tap('[data-tab=cast]')
    hit_targets(page, ['#skeleton', '#detail'])
    tap('#skeleton')
    assert skeleton('w')['mode'] == 'cast' and page.is_hidden('#rigSide')
    tap('[data-team=b]')
    assert skeleton('b')['render']['skins'] == ['Onyx']
    tap('[data-piece=b]')
    assert page.is_hidden('#skeleton') and page.is_hidden('#rigLayer') and state()['rig'] is None
    print('PASS gallery, both rooks, hide skeleton on bishop')

    def recovery(t, phase):
        v = skeleton('b')
        assert v['paused'] and abs(v['time'] - t) < 1e-8 and v['rig']['overhead']
        assert v['render']['hd'] and sorted(v['render']['skins']) == PAIR
        assert v['fen'] == start['fen']
        motion = v['rig']['motion']
        assert math.isfinite(motion['speed']) and math.isfinite(motion['margin'])
        step = motion['recovery']
        assert (step['phase'] if step else None) == phase, motion
        assert page.get_attribute('#assist', 'aria-pressed') == ('true' if phase else 'false')
        return motion

    page.set_viewport_size({'width': 360, 'height': 640})
    tap('[data-tab=duels]')
    tap('#recoveryLab')
    contact = 6.505
    recovery(contact, 'brace')
    hit_targets(page, targets + ['#assist', '#footCam', '#seek'])
    tap('#assist')
    recovery(contact, None)
    tap('#assist')
    recovery(contact, 'brace')
    page.eval_on_selector('#seek', '''(slider, t) => {
      slider.value = Math.round(t * slider.max / chessView().duration);
      slider.dispatchEvent(new Event('input'));
    }''', contact + .125)
    now = state()['time']
    assert abs(now - contact - .125) < .001
    step = recovery(now, 'step')
    tap('#assist')
    assert recovery(now, None)['point'] != step['point']
    tap('#assist')
    assert recovery(now, 'step') == step
    tap('#assist')
    tap('#skip')
    assert state()['mode'] == 'board' and state()['fen'] == start['fen']
    assert page.is_hidden('#assist')
    tap('#recoveryLab')
    recovery(contact, 'brace')
    tap('#skip')
    tap('#stanceLab')
    assert page.is_hidden('#assist') and skeleton('w')['time'] == 0
    tap('#skip')
    assert state()['fen'] == start['fen']
    print('PASS corrective step on/off, same pose time and HD pair, mobile controls, reset on exit')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chromium', default=os.environ.get('CHROMIUM'))
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.chromium, args=[
            '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            '--disable-dev-shm-usage'])
        try:
            review(browser.new_page(viewport={'width': 360, 'height': 640},
                                    is_mobile=True, has_touch=True, offline=True))
        finally:
            browser.close()
