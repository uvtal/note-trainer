"""Every level and automatic mode, on the single-file build."""
import json, pathlib
from playwright.sync_api import sync_playwright
LET = 'CDEFGAB'
def pitch(step):  # half-spaces above the bottom line (E4)
    n = 4 * 7 + 2 + step
    return f'{LET[n % 7]}{n // 7}'
WANT = {'Lines': {0, 2, 4, 6, 8}, 'Spaces': {1, 3, 5, 7}, 'Lines + Spaces': set(range(9)), 'Extended': set(range(-2, 11))}
STEP = """(() => { const s = document.querySelector('.staff svg');
  const bottom = Math.max(...[...s.querySelectorAll('.vf-stave > path')].slice(0,5).map(p => +p.getAttribute('d').split(/[ L]+/)[1]));
  return Math.round((bottom - +s.querySelector('.note .vf-notehead text').getAttribute('y')) / 5); })()"""
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg); ok or fails.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch(); page = b.new_page(viewport={'width': 600, 'height': 800}, color_scheme='dark'); errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(pathlib.Path('dist-single/index.html').resolve().as_uri())
    page.get_by_role('button', name='Practice', exact=True).click()
    page.wait_for_selector('.ready:not([disabled])')
    rows = lambda: len(json.loads(page.evaluate("localStorage.getItem('note-trainer:v1')") or '{"rows":[]}')['rows'])
    def setting(*names):
        page.get_by_role('button', name='Settings').click()
        for n in names: page.get_by_role('button', name=n, exact=True).click()
        page.get_by_role('button', name='Practice').click()

    for level, want in WANT.items():
        setting(level)
        page.locator('.ready').click()
        seen, good = set(), True
        for i in range(200):
            page.wait_for_selector('.practice.revealed .answer, .practice.revealed .key:enabled')
            page.wait_for_function("document.querySelector('.key:enabled')")
            step = page.evaluate(STEP); seen.add(step)
            page.locator(f'.key[data-pitch="{pitch(step)}"]').click()
            good &= page.locator('.feedback strong').inner_text() == '✓ Correct'
            if step in (-2, 10): page.screenshot(path=f'/tmp/ledger{step}.png')
            if seen >= want: break
            page.wait_for_function("document.querySelector('.key:enabled')", timeout=3000)
        check(seen == want and good, f'{level}: positions {sorted(seen)} all scored correctly')
        page.locator('.ready').click()   # Stop
        n = rows(); page.wait_for_timeout(1600)
        check(page.locator('.key:enabled').count() == 0 and rows() == n, f'{level}: Stop stops')

    # automatic timing, also after a wrong answer
    setting('Lines'); page.locator('.ready').click()
    for wrong in (False, True):
        page.wait_for_function("document.querySelector('.practice.revealed') && document.querySelector('.key:enabled')")
        page.wait_for_timeout(150)   # let the clock start
        key = pitch(page.evaluate(STEP))
        gap = page.evaluate("""([key]) => new Promise(done => {
          const k = document.querySelector(`.key[data-pitch="${key}"]`); const t = performance.now();
          k.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, isPrimary: true, button: 0}));
          setTimeout(() => { const poll = () => document.querySelector('.key:enabled') ? done(performance.now() - t) : requestAnimationFrame(poll); poll(); }, 100);
        })""", ['C4' if wrong else key])
        check(950 < gap < 1150, f"next note {gap:.0f} ms after a {'wrong' if wrong else 'right'} answer")
    page.keyboard.press('Space'); page.wait_for_timeout(100)
    check(page.locator('.ready').inner_text() == 'Start', 'Space stops')

    # ledger lines must not give the note away before the reveal
    setting('Extended', 'Wait for Ready')
    leaked = False
    for i in range(40):
        page.wait_for_timeout(330)
        leaked |= page.evaluate("""() => new Promise(done => { document.querySelector('.ready').click();
          queueMicrotask(() => setTimeout(() => { if (document.querySelector('.practice.revealed')) return done(false);
            const visible = [...document.querySelectorAll('.staff svg path, .staff svg text, .staff svg rect')]
              .filter(e => !e.closest('.vf-stave, .vf-clef') && getComputedStyle(e).visibility === 'visible');
            done(visible.length > 0 && visible.some(e => e.closest('.vf-stavenote'))); }, 0)); })""")
        page.wait_for_function("document.querySelector('.key:enabled')")
        step = page.evaluate(STEP)
        hidden_ok = page.evaluate("[...document.querySelectorAll('.staff svg path')].filter(e => !e.closest('.vf-stave')).every(e => e.closest('.note') || e.closest('.vf-clef'))")
        leaked |= not hidden_ok
        page.locator(f'.key[data-pitch="{pitch(step)}"]').click()
    check(not leaked, 'ledger lines are hidden together with the note')

    for level, count in (('Spaces', 4), ('Extended', 7), ('Lines', 5)):
        setting(level, 'Name buttons')
        for w, h in ((600, 800), (360, 640)):
            page.set_viewport_size({'width': w, 'height': h}); page.wait_for_timeout(330); page.locator('.ready').click(); page.wait_for_timeout(100)
            fit = page.evaluate("document.documentElement.scrollHeight <= innerHeight && document.querySelector('.ready').getBoundingClientRect().bottom <= innerHeight")
            check(page.locator('.answer').count() == count and fit, f'{level} name buttons: {count}, fits {w}x{h}')
            page.screenshot(path=f'/tmp/btn{count}-{w}.png')
            page.locator('.answer').first.click()
    check(not errors, f'no page errors {errors}')
    b.close()
print(len(fails), 'failures')
