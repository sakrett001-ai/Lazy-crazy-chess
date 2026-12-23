"""Capture the rook duel from a local build, without streaming or an online renderer.

From game/ after npm ci and npm run build, install playwright and its Chromium.
Use --hd for detailed suits. Optional --skeleton records the black rook analysis.
--combat matches the new close combat edit, camera and sound.
--recovery slows both shield responses and shows the dynamic margin from above.
--balance cuts between the overhead brace view, the side inspection and the clean finish.
The output folder is a resumable cache for ONE edition, size and camera cut.

    python scripts/record.py --work shots --hd --frames 0,37,89,132,166,196,240,281,316,360
    python scripts/record.py --work shots --hd --jobs 2 --output duel.mp4

--frames 0:186 and --frames 186:372 split the shot at a half-open boundary.
--encode-only with --output combines an already complete set. FFmpeg and
ffprobe are needed only for the movie. CHROMIUM can point to a local executable.
"""
import argparse
import base64
from bisect import bisect_left
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import wave

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FPS, RATE, DURATION = 30, 48000, 8.755


def schedule(recovery=False):
    # Same cut as Rooks-Brawl 0.6. A beat ends at the given simulation
    # time, and the speed applies only up to that boundary.
    spans = [
        (1.11, 1), (1.27, .57), (1.94, 1), (2.02, .35), (2.205, .165),
        (2.86, .82), (3.11, .47), (3.64, .89), (3.82, .375), (4.27, .93),
        (4.46, .34), (5.055, .93), (5.24, .52), (5.83, .80), (6.43, 1),
        (6.635, .49), (7.31, 1), (7.547, .415), (8.754, .98),
    ]
    if recovery:
        spans = [
            (1.11, 1), (1.27, .60), (1.94, 1), (2.02, .4), (2.205, .32),
            (2.79, .91), (2.955, .60), (3.51, .31), (3.64, .75),
            (3.82, .41), (4.27, .94), (4.46, .37), (5.055, .95),
            (5.24, .55), (5.83, .86), (6.28, 1), (6.505, .55),
            (7.19, .245), (7.31, .69), (7.547, .42), (8.754, .98),
        ]
    begin, ticks = 0, []
    for end, speed in spans:
        n = round(FPS * (end - begin) / speed)
        for i in range(n):
            t = begin + (end - begin) * i / n
            ticks.append(round(t * 10000 / DURATION))
        begin = end
    ticks.extend([round(8.753 * 10000 / DURATION)] * 9)
    return ticks


TICKS = schedule()


def selection(spec):
    want = set()
    for part in spec.split(','):
        if ':' in part:
            first, end = map(int, part.split(':'))
            if not 0 <= first < end <= len(TICKS):
                raise ValueError('Invalid frame range: ' + part)
            want.update(range(first, end))
        else:
            frame = int(part)
            if not 0 <= frame < len(TICKS):
                raise ValueError('Invalid frame: ' + part)
            want.add(frame)
    return sorted(want)


def chrome(pw, args):
    flags = ['--disable-dev-shm-usage']
    if not args.gpu:
        flags.extend(['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
    return pw.chromium.launch(executable_path=args.chromium, args=flags)


def capture(args, frames):
    if not frames:
        return
    with sync_playwright() as pw:
        browser = chrome(pw, args)
        page = browser.new_page(viewport={'width': args.width, 'height': args.width*9//16},
                                offline=True, device_scale_factor=1)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda c: errors.append(c.text[:1200]) if c.type == 'error' else None)
        page.goto(args.html.resolve().as_uri())
        page.add_style_tag(content='#world > :not(#back,#stage,#rigLayer){display:none!important}')
        page.evaluate("""() => {
          document.querySelector('[data-tab=duels]').click();
          document.querySelector('#brawl').click();
          if (chessView().mode === 'fight' && !chessView().paused)
            document.querySelector('#pause').click();
        }""")
        if args.hd:
            page.wait_for_function("['ready','error'].includes(document.body.dataset.detail)", timeout=60000)
        page.wait_for_function("chessView().mode === 'fight'")
        info = page.evaluate("""() => {
            if (!chessView().paused) document.querySelector('#pause').click();
            return chessView();
        }""")
        if abs(info['duration'] - DURATION) > 1e-6 or len(info['highlights']) != 6:
            raise RuntimeError('The current scene does not match the recorded cut')
        if args.hd and (not info['render'].get('hd') or sorted(info['render'].get('skins', [])) != ['Ivory', 'Onyx']):
            raise RuntimeError('The high-detail suits were not attached to both rooks')
        if args.balance or args.recovery:
            page.evaluate("document.getElementById('stanceLab').click()")
            assert page.evaluate("chessView().rig.overhead")
        if args.skeleton:
            page.evaluate('''() => {
             document.querySelector('#skeleton').click();
             if(chessView().rig.color!=='b') document.querySelector('#rigSide').click();
            }''')
            assert page.evaluate("chessView().rig.color === 'b' && !document.querySelector('#rigLayer').hidden")
        for index, frame in enumerate(frames):
            target = args.work / f'{frame:04d}.png'
            if index and TICKS[frame] == TICKS[frames[index - 1]]:
                data = (args.work / f'{frames[index - 1]:04d}.png').read_bytes()
            else:
                state = page.evaluate("""([tick,edit,study]) => {
                    const seconds=tick*8.755/10000;
                    if(edit||study){
                      const hit=id=>document.getElementById(id).click();
                      const top=study?((seconds>=2.79&&seconds<3.64)||(seconds>=6.28&&seconds<7.31)):
                        seconds<1.44||(seconds>=4.72&&seconds<6.22);
                      const black=seconds>=(study?6.28:1.44);
                      const rig=study?top:seconds<6.22;
                      if(!!chessView().rig!==rig)hit('skeleton');
                      if(rig){
                       if(chessView().rig.overhead!==top)hit('footCam');
                       if((chessView().rig.color==='b')!==black)hit('rigSide');
                      }
                    }
                    const seek = document.getElementById('seek');
                    seek.value = tick;
                    seek.dispatchEvent(new Event('input'));
                    const view = chessView();
                    return [view.time,view.paused,view.render.hd,view.render.skins];
                }""", [TICKS[frame],args.balance,args.recovery])
                if (abs(state[0] - TICKS[frame]*DURATION/10000) > 1e-6 or not state[1]
                        or (args.hd and (not state[2] or sorted(state[3]) != ['Ivory', 'Onyx']))):
                    raise RuntimeError(f'Incorrect seek or missing geometry at frame {frame}: {state}')
                data = page.screenshot(type='png')
            if errors:
                raise RuntimeError(str(errors))
            temporary = target.with_suffix('.tmp')
            temporary.write_bytes(data)
            temporary.replace(target)
            if index % 15 == 0 or index == len(frames) - 1:
                print(f'Frame {frame}, {index+1}/{len(frames)} in worker {frames[0]}', flush=True)
        browser.close()


def soundtrack(args):
    # Drive the real Web Audio instrument from the same ordered cue list as
    # the game. OfflineAudioContext uses an exact number of samples per frame.
    plan = subprocess.check_output(['node', '--input-type=module', '-e', """
        import {duelPlan} from './src/action.mjs';
        import {createFighter} from './src/cast.mjs';
        const p=duelPlan('r','r',5,1,'heavy',1,[1,1,1,1,1]);
        import {gunzipSync} from 'node:zlib';
        import {readFileSync} from 'node:fs';
        import {dressRook,unpackRooks} from './src/rooks.mjs';
        const pair=['w','b'].map(c=>createFighter('r',c));
        if(process.argv[1]==='hd'){
          const raw=gunzipSync(readFileSync('assets/rooks.bin.gz'));
          const data=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
          for(const f of pair)dressRook(f,data[f.color]);
        }
        p.sample(0,...pair);
        console.log(JSON.stringify(p.events));
    """, "hd" if args.hd else "sd"], cwd=ROOT)
    times = [t * DURATION / 10000 for t in TICKS]
    cues = [[0, 'start', .6, 0]]
    for event in json.loads(plan):
        k = bisect_left(times, event['at'])
        if k < len(times):
            cues.append([k/FPS, event['kind'], event['power'], max(-1, min(1, event['x']*.65))])
    count = len(times) * RATE // FPS
    with sync_playwright() as pw:
        browser = chrome(pw, args)
        page = browser.new_page(offline=True)
        pcm = page.evaluate("""async ({source,cues,count,rate,combat}) => {
            let seed=37031, clock=0, ctx;
            Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
            window.AudioContext=class extends OfflineAudioContext {
              constructor(){ super(2,count,rate); ctx=this; }
              get currentTime(){ return clock; }
              resume(){ return Promise.resolve(); }
            };
            const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
            const {sound}=await import(url);
            sound.unlock();
            for(const [time,kind,power,pan] of cues){
                clock=time;
                (combat?sound.combat:sound.play)(kind,power,pan);
            }
            const mix=await ctx.startRendering(), pcm=new Int16Array(mix.length*2);
            for(let c=0;c<2;c++){
                const a=mix.getChannelData(c);
                for(let j=0;j<mix.length;j++)pcm[2*j+c]=Math.round(32767*a[j]);
            }
            const bytes=new Uint8Array(pcm.buffer);
            let out='';
            for(let i=0;i<bytes.length;i+=24576)
                out+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
            return out;
        }""", {'source': (ROOT / 'src/sound.mjs').read_text(encoding='utf-8'),
               'cues': cues, 'combat': args.combat, 'count': count, 'rate': RATE})
        browser.close()
    raw = base64.b64decode(pcm, validate=True)
    if len(raw) != count*4 or not any(raw):
        raise RuntimeError('Empty or incomplete audio')
    with wave.open(str(args.work / 'sound.wav'), 'wb') as dst:
        dst.setparams((2, 2, RATE, count, 'NONE', 'not compressed'))
        dst.writeframes(raw)
    (args.work / 'cues.json').write_text(json.dumps(cues, indent=2), encoding='utf-8')


def encode(args):
    if any(not (args.work / f'{k:04d}.png').is_file() for k in range(len(TICKS))):
        raise RuntimeError('Some frames are missing. Resume without --frames to finish capture.')
    soundtrack(args)
    fade = len(TICKS) / FPS - .40
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-n', '-framerate', str(FPS),
                    '-i', str(args.work / '%04d.png'), '-i', str(args.work / 'sound.wav'),
                    '-af', f'volume=1.40,afade=t=out:st={fade}:d=0.35',
                    '-c:v', 'libx264', '-threads', '6', '-preset', 'medium', '-crf', str(args.crf),
                    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
                    '-movflags', '+faststart', str(args.output)], check=True)
    streams = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_entries',
        'stream=codec_name,width,height,duration,nb_frames,sample_rate,channels',
        '-of', 'json', str(args.output)]))['streams']
    print(json.dumps(streams, indent=2))
    v, a = streams
    if (int(v['nb_frames']) != len(TICKS) or v['width'] != args.width
            or v['height'] != args.width*9//16 or int(a['sample_rate']) != RATE
            or a['channels'] != 2 or any(abs(float(s['duration']) - len(TICKS)/FPS) > .001 for s in streams)):
        raise RuntimeError('Unexpected movie format or duration')


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--html', type=Path)
    p.add_argument('--work', type=Path, required=True)
    p.add_argument('--chromium', default=os.getenv('CHROMIUM'))
    p.add_argument('--width', type=int, choices=[640, 960, 1280, 1600, 1920], default=1280)
    p.add_argument('--hd', action='store_true', help='Require the high-detail models')
    cut = p.add_mutually_exclusive_group()
    cut.add_argument('--skeleton', action='store_true')
    cut.add_argument('--combat', action='store_true')
    cut.add_argument('--balance', action='store_true')
    cut.add_argument('--recovery', action='store_true')
    p.add_argument('--gpu', action='store_true', help='Use default hardware acceleration instead of SwiftShader')
    p.add_argument('--jobs', type=int, default=1, choices=range(1, 5))
    p.add_argument('--crf', type=int, default=16, choices=range(12, 25), help='H.264 quality, lower is sharper')
    p.add_argument('--frames')
    p.add_argument('--output', type=Path)
    p.add_argument('--encode-only', action='store_true')
    args = p.parse_args()
    if args.combat:
        TICKS[:] = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
            "import {battleTicks} from './src/combat-clock.mjs';" +
            f"console.log(JSON.stringify(battleTicks({DURATION},{FPS})))"], cwd=ROOT))
    if args.recovery:
        TICKS[:] = schedule(True)
    if args.frames is None:
        args.frames = f'0:{len(TICKS)}'

    if not args.html:
        args.html = ROOT / ('Living-Chess-HD.html' if args.hd else 'Living-Chess.html')
    if args.encode_only and not args.output:
        p.error('--encode-only requires --output')
    if args.output and (args.output.suffix.lower() != '.mp4' or args.output.exists()):
        p.error('--output must be a new .mp4 path')
    try:
        indices = selection(args.frames)
    except ValueError as e:
        p.error(str(e))
    args.work.mkdir(exist_ok=True, parents=True)
    manifest = args.work / 'take.json'
    record = {'html_sha256': sha256(args.html.read_bytes()).hexdigest(), 'width': args.width,
              'hd': args.hd, 'combat': args.combat, 'skeleton': args.skeleton, 'balance': args.balance, 'recovery': args.recovery, 'gpu': args.gpu, 'fps': FPS, 'ticks': TICKS, 'duration': DURATION}
    if manifest.exists():
        if json.loads(manifest.read_text()) != record:
            p.error('Changed build or options. Use a new --work directory.')
    elif args.encode_only or any(args.work.iterdir()):
        p.error('Use an empty --work directory for a new capture.')
    else:
        manifest.write_text(json.dumps(record), encoding='utf-8')
    if not args.encode_only:
        todo = [i for i in indices if not (args.work / f'{i:04d}.png').is_file()]
        size = (len(todo) + args.jobs - 1) // args.jobs
        with ThreadPoolExecutor(args.jobs) as pool:
            jobs = [pool.submit(capture, args, todo[i*size:(i+1)*size]) for i in range(args.jobs)]
            for job in jobs:
                job.result()
    if args.output:
        encode(args)


if __name__ == '__main__':
    main()
