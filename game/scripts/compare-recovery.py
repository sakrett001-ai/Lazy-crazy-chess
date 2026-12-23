"""Save matched frames of the real HD duel. Requires Playwright and Chromium."""
from base64 import b64encode
from pathlib import Path
import os

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
W, H = 960, 540
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'), args=[
        '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    game = browser.new_page(viewport={'width': W, 'height': H}, offline=True)
    game.goto((ROOT / 'Living-Chess-HD.html').as_uri())
    game.add_style_tag(content='#world > :not(#back,#stage,#rigLayer){display:none!important}')
    game.evaluate("""() => {
        document.querySelector('[data-tab=duels]').click();
        document.querySelector('#recoveryLab').click();
    }""")
    game.wait_for_function("document.body.dataset.detail==='ready'", timeout=90000)
    rows = []
    for side, beat, offset, title in [
        ('w', 'Таран', .400, 'Белая ладья через 400 мс после тарана'),
        ('b', 'Ответ', .500, 'Чёрная ладья через 500 мс после ответного тарана')
    ]:
        at = game.evaluate('b=>chessView().highlights.find(h=>h.name===b).at-.01', beat)
        game.evaluate("""([side,t])=>{
          if(chessView().rig.color!==side)document.querySelector('#rigSide').click();
          const bar=document.querySelector('#seek');
          bar.value=Math.round(t*bar.max/chessView().duration);
          bar.dispatchEvent(new Event('input'));
        }""", [side, at+offset])
        cells = []
        for enabled in [False, True]:
            v = game.evaluate("""on=>{
              const toggle=document.querySelector('#assist');
              if(on!==(toggle.getAttribute('aria-pressed')==='true'))toggle.click();
              return chessView();
            }""", enabled)
            assert v['render']['hd'] and sorted(v['render']['skins']) == ['Ivory', 'Onyx']
            assert v['paused'] and v['rig']['overhead'] and v['rig']['color'] == side
            assert abs(v['time']-at-offset) < .0005
            motion = v['rig']['motion']
            assert bool(motion['recovery']) == enabled
            assert (motion['margin'] >= 0) == enabled
            image = b64encode(game.screenshot(type='png')).decode('ascii')
            cells.append(f'<img src="data:image/png;base64,{image}" width="{W}" height="{H}">')
            print(beat, enabled, v['time'], motion['margin']*170, flush=True)
        rows.append('<h2>'+title+'</h2><section>'+''.join(cells)+'</section>')
    result = browser.new_page(viewport={'width': 2*W+4, 'height': 2*H+186}, offline=True)
    result.set_content('''<!doctype html><meta charset="utf-8"><style>
       body{margin:0;background:#111521;color:#f9f1db;font:24px Arial,sans-serif}
       section,header{display:flex;gap:4px}header{height:74px;align-items:center}
       b{box-sizing:border-box;width:960px;padding-left:28px;font-size:32px}
       b+b{color:#9cf5cd}h2{margin:0;padding-left:28px;background:#242a3a;
       font:500 26px/56px Arial,sans-serif}img{display:block}
       </style><header><b>Обычный шаг</b><b>С коррекцией</b></header>'''+''.join(rows))
    result.screenshot(path=ROOT / 'review/recovery.jpg', type='jpeg', quality=93)
    browser.close()
