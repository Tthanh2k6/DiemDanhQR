"""Browser check of the phone app and the card page, with a stand-in for Google Sheets. Run: python tests/app_check.py"""
import json, re, subprocess, sys, threading, http.server
from pathlib import Path
from urllib.parse import urlparse, parse_qs, quote
import cv2, numpy as np
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent; W = ROOT / 'tests' / '.out'; W.mkdir(exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Q); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = sys.argv[1] if len(sys.argv) > 1 else f'http://localhost:{srv.server_port}/'
KEY = 'k' * 20; EXEC = 'https://script.google.com/macros/s/AB/exec?key=' + KEY
PEOPLE = [['HS001', 'Nguyễn Minh Anh', 'Toán 7'], ['HS002', 'Trần Gia Bảo', 'Toán 7'], ['HS003', '<i>Lê</i> Linh', '']] + [[f'HS{i:03}', f'Học sinh số {i}', 'Toán 7'] for i in range(4, 25)]
bad = []; asked = []
def check(n, ok, i=''):
    print(('ok   ' if ok else 'FAIL ') + n, i)
    if not ok: bad.append(n)
def gas(r):
    q = {k: v[0] for k, v in parse_qs(urlparse(r.request.url).query).items()}; asked.append(q)
    names = {p[0]: p[1] for p in PEOPLE}
    if q.get('key') != KEY: o = {'result': 'ERROR: Sai khoá kết nối'}
    elif q.get('list'): o = {'result': 'SUCCESS: LIST', 'people': PEOPLE}
    elif q.get('scannedId') == 'TEST_CONN': o = {'result': 'SUCCESS: CONNECTION_OK'}
    elif q.get('scannedId') in names: o = {'result': 'SUCCESS: ' + names[q['scannedId']]}
    else: o = {'result': 'ERROR: Không tìm thấy ID ' + q.get('scannedId', '')}
    r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(o))
with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def ctx(br, **k):
        c = br.new_context(locale='vi-VN', service_workers='block', **k); c.route('https://script.google.com/**', gas); c.on('weberror', lambda e: errs.append(str(e.error))); return c
    # cards
    g = ctx(b, viewport={'width': 1100, 'height': 900}).new_page(); g.goto(B + 'the.html#ket-noi=' + quote(EXEC, safe='')); g.wait_for_selector('.the svg')
    check('cards load from the sheet', g.locator('.the').count() == 24, g.inner_text('#msg'))
    check('key is gone from the address bar', KEY not in g.url, g.url)
    check('names are plain text', g.locator('.the i').count() == 0)
    d = cv2.QRCodeDetector(); got = []
    for i in range(3):
        im = cv2.imdecode(np.frombuffer(g.locator('.the svg').nth(i).screenshot(), np.uint8), 1); got.append(d.detectAndDecode(cv2.resize(im, None, fx=2, fy=2))[0])
    check('printed codes decode to the right ids', got == ['HS001', 'HS002', 'HS003'], got)
    g.pdf(path=str(W / 'the.pdf'), prefer_css_page_size=True); n = len(re.findall(rb'/Type\s*/Page[^s]', (W / 'the.pdf').read_bytes()))
    check('24 cards print on 2 or 3 A4 pages', 1 < n <= 3, n)
    g.emulate_media(media='print'); g.screenshot(path=str(W / 'the.png'))
    g.emulate_media(media='screen'); g.fill('#list', 'HS1, An\nHS1, Bình'); check('duplicate codes are called out', 'trùng: HS1' in g.inner_text('#msg'), g.inner_text('#msg'))
    g.fill('#list', 'Mã\tTên\nGT01\tAn, Bình\tLớp 1'); check('pasted cells keep commas in names', g.inner_text('.the b') == 'An, Bình' and g.locator('.the').count() == 1)
    g.fill('#list', ''); check('empty list cannot print', g.is_disabled('#print'))
    m = ctx(b, viewport={'width': 390, 'height': 800}).new_page(); m.goto(B + 'the.html'); check('card page fits a phone', m.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    # app, fed by a fake camera that shows a real printed card
    c2 = b.new_page(viewport={'width': 720, 'height': 960}); c2.goto(B + 'the.html'); c2.fill('#list', 'HS002, Trần Gia Bảo'); c2.add_style_tag(content='.bar{display:none}body{background:#8d7a66;display:grid;place-items:center;height:960px}.sheet{width:300px;display:block}'); c2.screenshot(path=str(W / 'cam.png'))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', str(W / 'cam.png'), '-t', '4', '-r', '15', '-pix_fmt', 'yuvj420p', '-q:v', '3', str(W / 'cam.mjpeg')], check=True)
    f = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={W / "cam.mjpeg"}'])
    a = ctx(f, viewport={'width': 390, 'height': 800}, permissions=['camera']).new_page(); a.goto(B + '#ket-noi=' + quote(EXEC, safe='')); a.wait_for_function("document.getElementById('connStatusText').textContent.includes('Đã kết nối')", timeout=10000)
    check('one scan of the setup code connects the phone', KEY not in a.url, a.inner_text('#connStatusText'))
    a.click('#btnStartCamera'); a.wait_for_function("document.getElementById('logList').textContent.includes('Trần Gia Bảo')", timeout=20000)
    last = [q for q in asked if q.get('scannedId') == 'HS002'][-1]
    check('scanning a printed card sends key, id and day', last.get('key') == KEY and re.match(r'\d{4}-\d\d-\d\d$', last['selectedDate']), last['selectedDate'])
    a.screenshot(path=str(W / 'app.png'))
    w = ctx(b, viewport={'width': 390, 'height': 800}).new_page(); w.goto(B + '#ket-noi=' + quote(EXEC.replace('kkk', 'zzz', 1), safe='')); w.wait_for_function("/Sai khoá/.test(document.getElementById('connStatusText').textContent)", timeout=10000); check('an old key shows what to do', True, w.inner_text('#connStatusText'))
    w.goto('about:blank'); w.goto(B + '#ket-noi=' + quote('https://evil.example/exec?key=1', safe='')); w.wait_for_timeout(500); check('a link to another site is ignored', 'evil' not in (w.evaluate("localStorage.getItem('qr_attendance_gas_url')") or ''))
    check('no script errors', not errs, errs[:3]); f.close(); b.close()
print('PASS' if not bad else f'FAIL {bad}'); sys.exit(bool(bad))
