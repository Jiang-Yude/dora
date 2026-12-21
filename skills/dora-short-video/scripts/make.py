#!/usr/bin/env python3
"""朵拉短影音：直式 1080x1920，朵拉風格固定版型。只需要 python3、ffmpeg、Chrome 或 Chromium。

用法：python3 make.py <spec.json> [--still]      產出 spec 同資料夾的 clip.mp4、clip.srt、cover.jpg
--still 只出每一段的畫面（stills/），先看版面再轉影片。

spec = {"tag": "朵拉實測｜聲音複製", "title": ["LuxTTS", "聲音複製實測"], "source": "GitHub ysharma3501/LuxTTS",
        "foot": "複製的聲音是 AI 生成", "jiang": "江江圖像路徑（可省略）",
        "segs": [{"who": "dora|jiang|out", "wav": "...", "label": "中文", "text": "字幕", "start": 0, "end": 4}]}
who：dora＝朵拉講話；jiang＝江江原音（放江江圖像）；out＝播放成品（朵拉聽音樂律動）。
"""
import array, base64, html, json, math, os, re, shutil, subprocess, sys, tempfile, wave
from pathlib import Path

HERE = Path(__file__).resolve().parent; A = HERE.parent / 'assets'
FPS = 24; LUFS = -17.5; DORA_SPEED = 1.2
NAVY, ORANGE, BLUE = '#1f3a73', '#ec6a1c', '#4a90d9'


def run(*a, lim=400):
    r = subprocess.run([str(x) for x in a], capture_output=True, text=True, timeout=lim, stdin=subprocess.DEVNULL)
    if r.returncode: raise RuntimeError(f'{Path(str(a[0])).name}：{r.stderr[-400:]}')
    return r.stderr


def chrome():
    for c in (os.environ.get('CHROME'), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium', 'chromium-browser'):
        if c and (Path(c).exists() or shutil.which(c)): return c
    raise RuntimeError('找不到 Chrome，請設環境變數 CHROME')


def uri(p):
    p = Path(p); kind = {'.png': 'png', '.webp': 'webp', '.jpg': 'jpeg', '.jpeg': 'jpeg'}[p.suffix.lower()]
    return f'data:image/{kind};base64,' + base64.b64encode(p.read_bytes()).decode()


def fit(x, big): return min(big, int(980 / max(1, sum(1 if ord(c) > 255 else .6 for c in str(x)))))      # 長標題縮字，不換行


def page(s, g):
    e = lambda x: html.escape(str(x or '')).replace('\n', '<br>')
    who = g['who']; n = len(g['text']); wide = max(sum(1 if ord(c) > 255 else .55 for c in x) for x in g['text'].splitlines() or [''])
    if g.get('pair'):      # 第一頁上下對照：上面本人原音、下面 AI 複製，輪到誰講誰的框亮
        on = 0 if who == 'jiang' else 1
        me = f'<img class=pm src="{uri(s["jiang"])}">' if s.get('jiang') else '<div class=pa>本人</div>'
        two = ''.join(f'<div class="pb {"on" + str(i) if i == on else ""}" style="top:{556 + i * 380}px">{l}<div class=pt>{e(a)}<i style="font-size:{min(50, int(510 / max(1, sum(1 if ord(c) > 255 else .6 for c in b))))}px">{e(b)}</i></div></div>'
                      for i, (l, a, b) in enumerate([(me, '江江教練本人', '原音'), ('<div class=pa>AI</div><div class=pn>AI 生成，本人同意</div>', 'AI 複製的聲音', s['title'][0] + ' 生成')]))
        body, pill = '', ''
    elif who == 'jiang':
        body = (f'<img class=me src="{uri(s["jiang"])}">' if s.get('jiang') else '') + f'<div class="cap l" style="font-size:{min(50, int(414 / max(wide, 1)))if wide <= 12 else 42}px"><span>{e(g["text"])}</span></div>'
        pill = '江江教練 原音'
    elif who == 'out':
        body = f'<div class=play>▶ 播放中　{e(g.get("label"))}</div><div class="cap b" style="font-size:{46 if n > 46 else 54}px"><span>{e(g["text"])}</span></div>'; pill = s['source']
    else:
        body = f'<div class="cap m" style="font-size:{min(58, max(40, int(820 / max(wide, 1))), int(300 / max(1, g['text'].count(chr(10)) + 1)) + 6)}px"><span>{e(g["text"])}</span></div>'; pill = '朵拉'
    t = s['title']
    return f'''<!doctype html><meta charset=utf-8><style>*{{box-sizing:border-box;margin:0}}
html,body{{width:1080px;height:1920px;overflow:hidden}}body{{background:#fdfbf8;position:relative;color:{NAVY};font-family:"Yuanti TC","PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif}}
.t{{position:absolute;top:0;left:0;width:1080px}}.b0{{position:absolute;bottom:0;left:0;width:1080px}}.sig{{position:absolute;top:118px;left:340px;width:400px}}
.tag{{position:absolute;top:226px;left:0;width:1080px;text-align:center}}.tag b{{background:rgba(74,144,217,.14);color:{BLUE};border-radius:40px;padding:10px 34px;font-size:36px}}
h1{{position:absolute;top:306px;left:0;width:1080px;text-align:center;font-size:84px;font-weight:900;line-height:1.16}}h1 i{{font-style:normal;color:{ORANGE};font-size:104px;display:block}}
.box{{position:absolute;left:70px;top:590px;width:940px;height:590px;background:#fff;border:7px solid {NAVY};border-radius:34px 26px 38px 24px}}
.pill{{position:absolute;left:36px;top:-34px;background:{NAVY};color:#fff;border-radius:34px;padding:10px 30px;font-size:34px;font-weight:700}}
.cap{{position:absolute;left:40px;right:40px;text-align:center;font-size:58px;font-weight:800;line-height:1.42;text-wrap:balance}}
.m{{top:24px;height:430px;display:flex;align-items:center;justify-content:center}}.b{{top:270px;height:290px;display:flex;align-items:center;justify-content:center}}
.l{{left:480px;right:26px;top:70px;font-size:50px;text-align:left}}.play{{position:absolute;top:50px;left:0;width:100%;text-align:center;font-size:44px;font-weight:800;color:{ORANGE}}}
.me{{position:absolute;left:6px;bottom:0;height:500px;width:460px;object-fit:cover;object-position:50% 0}}
.pb{{position:absolute;left:70px;width:940px;height:356px;background:#fff;border:5px solid #b9c3d3;border-radius:34px 26px 38px 24px}}.on0{{border:10px solid {ORANGE}}}.on1{{border:10px solid {NAVY}}}
.pm{{position:absolute;left:40px;bottom:0;height:336px;width:330px;object-fit:cover;object-position:50% 0}}.pa{{position:absolute;left:40px;top:70px;width:330px;text-align:center;font-size:150px;line-height:1;font-weight:900;color:{BLUE}}}.pn{{position:absolute;left:40px;top:270px;width:330px;text-align:center;font-size:28px;color:#6b7a90}}
.pt{{position:absolute;left:390px;right:20px;top:36px;text-align:center;font-size:70px;font-weight:900;white-space:nowrap}}.pt i{{display:block;font-style:normal;font-size:50px;color:{ORANGE}}}.ps{{position:absolute;left:0;width:1080px;top:1316px;text-align:center;font-size:52px;font-weight:800}}.ps span{{background:{NAVY};color:#fff;border-radius:20px;padding:10px 32px}}
.f{{position:absolute;left:0;width:1080px;top:1206px;text-align:center;font-size:28px;color:#6b7a90}}</style>
<img class=t src="{uri(A / 'band-top.png')}"><img class=b0 src="{uri(A / 'band-bot.png')}"><img class=sig src="{uri(A / 'signature-cutout.png')}">
<div class=tag><b>{e(s['tag'])}</b></div><h1 style="font-size:{fit(t[0], 84)}px">{e(t[0])}<i style="font-size:{fit(t[1], 104)}px">{e(t[1])}</i></h1>{two + f'<div class=ps><span>{e(g["text"])}</span></div>' if g.get('pair') else f'<div class=box><div class=pill>{e(pill)}</div>{body}</div><div class=f>{e(s["foot"])}</div>'}'''


def shot(s, g, out, tmp):
    h = tmp / 'p.html'; h.write_text(page(s, g), encoding='utf-8')
    run(chrome(), '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1080,2100',
        f'--user-data-dir={tmp / "chrome"}', '--virtual-time-budget=2500', f'--screenshot={tmp / "raw.png"}', h.as_uri(), lim=60)
    run('ffmpeg', '-v', 'error', '-y', '-i', tmp / 'raw.png', '-vf', 'crop=1080:1920:0:0', '-frames:v', '1', out)


def loud(p): return float(re.findall(r'I:\s*(-?[\d.]+) LUFS', run('ffmpeg', '-hide_banner', '-i', p, '-af', 'ebur128', '-f', 'null', '-'))[-1])


def voice(g, out, tmp):
    src = Path(g['wav']); a = tmp / 'a.wav'
    if g.get('end') and g['end'] <= g.get('start', 0): raise RuntimeError('end 要大於 start')
    f = f"atrim=start={g.get('start', 0)}" + (f":end={g['end']}" if g.get('end') else '') + ",asetpts=PTS-STARTPTS," + (f'atempo={DORA_SPEED},' if g['who'] == 'dora' else '')
    run('ffmpeg', '-y', '-f', src.suffix[1:], '-i', src, '-af', f + 'aresample=48000,aformat=channel_layouts=mono', a)
    run('ffmpeg', '-y', '-i', a, '-af', f'volume={LUFS - loud(a):.2f}dB,alimiter=limit=0.84:level=disabled,adelay=200,apad=pad_dur=0.35', '-c:a', 'pcm_s16le', out)
    with wave.open(str(out)) as w: return w.getnframes() / w.getframerate()


def mouth(wav, n):
    """照音量選閉嘴、半開、張嘴。"""
    with wave.open(str(wav)) as w: d = array.array('h', w.readframes(w.getnframes())); r = w.getframerate()
    lv = []
    for i in range(n):
        x = d[int(i * r / FPS):int((i + 1) * r / FPS)]; lv.append(math.sqrt(sum(v * v for v in x[::8]) / max(1, len(x[::8]))))
    top = sorted(lv)[int(len(lv) * .92)] or 1
    return ['talkE-open' if v > top * .55 else 'talkE-half' if v > top * .2 else 'talkE' for v in lv]


def build(spec, still=False):
    spec = Path(spec).resolve(); w = spec.parent; s = json.loads(spec.read_text(encoding='utf-8')); parts, srt, at = [], [], 0.0
    s['foot'] = s.get('foot') or ''
    if 'AI 生成' not in s['foot']: s['foot'] = ('朵拉與成品聲音是 AI 生成　' + s['foot']).strip()      # 一定要標
    for g in s['segs']: g['wav'] = str(w / g['wav'])              # 相對路徑從 spec 所在資料夾算起，絕對路徑照舊
    if s.get('jiang'): s['jiang'] = str(w / s['jiang'])
    (w / 'stills').mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        def conv(p, o): run('ffmpeg', '-v', 'error', '-y', '-i', p, '-frames:v', '1', o); return o
        talk = {k: conv(A / f'talk/{k}.webp', tmp / f'{k}.png') for k in ('talkE', 'talkE-half', 'talkE-open')}
        gro = sorted((A / 'groove').glob('*.webp'))
        for i, g in enumerate(s['segs']):
            bg = tmp / f'bg{i}.png'; shot(s, g, bg, tmp); size, x, y = ('250:375', 415, 1364) if g.get('pair') else ('430:645', 325, 1180)
            if still:
                d = talk['talkE-open'] if g['who'] == 'dora' else gro[30]
                run('ffmpeg', '-v', 'error', '-y', '-i', bg, '-i', d, '-filter_complex', f'[1]scale={size}[d];[0][d]overlay={x}:{y + 56}', '-frames:v', '1', w / f'stills/{i + 1:02d}.png'); continue
            wav = tmp / f'v{i}.wav'; sec = voice(g, wav, tmp); n = math.ceil(sec * FPS); seq = tmp / f's{i}'; seq.mkdir()
            names = [talk[m] for m in mouth(wav, n)] if g['who'] == 'dora' else [gro[k % len(gro)] for k in range(n)]
            for k, p in enumerate(names): os.symlink(p, seq / f'{k:05d}{p.suffix}')
            ext = names[0].suffix; col = {'dora': BLUE, 'jiang': ORANGE, 'out': NAVY}[g['who']].replace('#', '0x')
            wx, wy, ww = (540, 1010, 430) if g['who'] == 'jiang' else (190, 1050, 700) if g['who'] == 'dora' else (190, 730, 700)
            if g.get('pair'): wx, wy, ww = 480, 786 if g['who'] == 'jiang' else 1166, 500
            run('ffmpeg', '-y', '-loop', '1', '-framerate', FPS, '-i', bg, '-framerate', FPS, '-i', seq / f'%05d{ext}', '-i', wav, '-filter_complex',
                f'[1:v]scale={size}[d];[2:a]asplit[a][b];[a]showwaves=s={ww}x110:mode=cline:rate={FPS}:colors={col}:scale=sqrt,format=rgba,colorkey=black:0.1:0.1[v1];'
                f'[0:v][v1]overlay={wx}:{wy}[q];[q][d]overlay={x}:{y + 56},format=yuv420p[v]', '-map', '[v]', '-map', '[b]', '-t', f'{n / FPS:.3f}',
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', FPS, '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', tmp / f'p{i}.mp4')
            parts.append(f"file 'p{i}.mp4'"); f = lambda z: '%02d:%02d:%02d,%03d' % (z // 3600, z // 60 % 60, z % 60, int(z % 1 * 1000))
            srt.append(f'{i + 1}\n{f(at + .2)} --> {f(at + n / FPS - .2)}\n{g["text"]}\n'); at += n / FPS
        if still: return w / 'stills'
        (tmp / 'l.txt').write_text('\n'.join(parts))
        run('ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', tmp / 'l.txt', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', w / 'clip.mp4')
    (w / 'clip.srt').write_text('\n'.join(srt), encoding='utf-8')
    run('ffmpeg', '-v', 'error', '-y', '-i', w / 'clip.mp4', '-frames:v', '1', '-q:v', '2', w / 'cover.jpg')
    return w / 'clip.mp4'


if __name__ == '__main__':
    print(build(sys.argv[1], '--still' in sys.argv))
