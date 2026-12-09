"""Cable (MIDI) mode with a simulated piano."""
import json, pathlib
from playwright.sync_api import sync_playwright
FAKE = """
const input = { name: 'Fake', state: 'connected', onmidimessage: null };
const access = { inputs: new Map([['1', input]]), onstatechange: null };
navigator.requestMIDIAccess = async () => access;
window.send = (...data) => input.onmidimessage?.({ data, timeStamp: performance.now() });
window.plug = (on) => { input.state = on ? 'connected' : 'disconnected'; access.onstatechange?.(); };
"""
KEY = [64, 67, 71, 74, 77]  # treble lines
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg); ok or fails.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={'width': 600, 'height': 800}); errors = []
    page.on('pageerror', lambda e: errors.append(str(e))); page.add_init_script(FAKE)
    page.goto(pathlib.Path('dist-single/index.html').resolve().as_uri())
    page.get_by_role('button', name='Practice', exact=True).click()
    page.get_by_role('button', name='Settings').click()
    page.get_by_role('button', name='My piano (cable)').click()
    page.get_by_role('button', name='Practice').click()
    page.get_by_role('button', name='Connect piano').click()
    page.wait_for_selector('text=Piano connected')
    rows = lambda: json.loads(page.evaluate("localStorage.getItem('note-trainer:v1')") or '{"rows":[]}').get('rows', [])
    def question():
        page.wait_for_selector('text=play the note')
        return page.evaluate("""(() => { const s = document.querySelector('.staff svg');
          const bottom = Math.max(...[...s.querySelectorAll('.vf-stave > path')].slice(0,5).map(p => +p.getAttribute('d').split(/[ L]+/)[1]));
          return Math.round((bottom - +s.querySelector('.note .vf-notehead text').getAttribute('y')) / 10); })()""")
    page.locator('.ready').click()
    good, stamps = True, []
    for i in range(10):
        key = KEY[question()]
        # press 300 ms from now, timed inside the page (test-runner delays must not count)
        actual = page.evaluate("""(key) => new Promise(done => { const t = performance.now();
            setTimeout(() => { const d = performance.now() - t; send(0x90, key, 70); done(d); }, 300); })""", key)
        page.wait_for_selector('.feedback strong')
        ms = rows()[-1][3]   # includes the part of the question that ran before t
        good &= page.locator('.feedback strong').inner_text() == '✓ Correct' and actual - 1 <= ms < actual + 700
        stamps.append(page.evaluate("(m) => m", ms) - actual)
        page.evaluate(f'send(0x80,{key},0)')
    check(good and len(rows()) == 10, '10 answers by cable: correct, timed, next note automatic')
    page.wait_for_timeout(1300); page.locator('.ready').click()  # stop
    page.get_by_role('button', name='Settings').click(); page.get_by_role('button', name='Wait for Ready').click()
    page.get_by_role('button', name='Practice').click(); page.get_by_role('button', name='Connect piano').count() and page.get_by_role('button', name='Connect piano').click()
    page.wait_for_selector('text=Piano connected'); n0 = len(rows())
    actual = page.evaluate("""() => new Promise(done => { document.querySelector('.ready').click();
        const wait = () => { if (!document.querySelector('.mic').textContent.includes('play the note')) return requestAnimationFrame(wait);
          const t = performance.now(); setTimeout(() => { const d = performance.now() - t; send(0x90, 64, 70); done(d); }, 500); };
        wait(); })""")
    page.wait_for_timeout(100)
    check(len(rows()) == n0 + 1 and abs(rows()[-1][3] - actual) < 40, f'timing: recorded {rows()[-1][3]:.1f} ms, measured {actual:.1f} ms')
    page.wait_for_timeout(400); page.locator('.ready').click()
    key = KEY[question()]; page.wait_for_timeout(100)
    page.evaluate(f'send(0x80,{key},0); send(0x90,{key},0); send(0xB0,64,127)')
    check(len(rows()) == n0 + 1, 'key release and pedal are not answers')
    page.evaluate(f'send(0x90,{key - 12},70); send(0x90,{key},70)')
    page.wait_for_timeout(100)
    check(len(rows()) == n0 + 2 and 'you played' in page.locator('.feedback strong').inner_text(), 'wrong octave is wrong; only first key of a chord counts')
    page.wait_for_timeout(400); page.locator('.ready').click(); question(); page.evaluate('plug(false)'); page.wait_for_timeout(200)
    check('No piano found' in page.inner_text('.mic') and len(rows()) == n0 + 2 and page.inner_text('.ready') == 'Connect piano', 'unplugging drops the question')
    page.evaluate('plug(true)'); page.wait_for_selector('text=Piano connected')
    check(page.inner_text('.ready') == 'Ready', 'replug recovers')
    check(not errors, f'no page errors {errors}')
    b.close()
print(len(fails), 'failures')
