"""End-to-end check in an emulated Android phone. Run `npm run build && npm run preview` first."""
import json, re, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else '/tmp/shots'
import os; os.makedirs(SHOTS, exist_ok=True)
NAMES = {'E': 'Mi', 'G': 'Sol', 'B': 'Si', 'D': 'Re', 'F': 'Fa'}
LINE = {'E': 1, 'G': 2, 'B': 3, 'D': 4, 'F': 5}
KEY = 'note-trainer:v1'
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)

# Which note is drawn, read from SVG geometry only (not from app state).
GEOMETRY = """() => {
  const svg = document.querySelector('.staff svg');
  const lines = [...svg.querySelectorAll('path')].map(p => p.getAttribute('d').match(/^M\\s*([\\d.]+)[ ,]+([\\d.]+)\\s*L\\s*([\\d.]+)[ ,]+([\\d.]+)$/))
    .filter(m => m && m[2] === m[4] && m[3] - m[1] > 100).map(m => +m[2]);
  const ys = [...new Set(lines)].sort((a, b) => b - a);   // bottom line first
  const heads = [...svg.querySelectorAll('.note .vf-notehead text')];
  return { ys, headYs: heads.map(t => +t.getAttribute('y')), visible: heads[0] ? getComputedStyle(heads[0]).visibility : null };
}"""

def stored(page):
    raw = page.evaluate(f"localStorage.getItem('{KEY}')")
    return json.loads(raw) if raw else None

def ask(page):
    page.wait_for_timeout(330)
    page.locator('.ready').click()
    page.wait_for_function("document.querySelector('.ready').textContent === '…' && document.querySelector('.practice.revealed')")
    page.wait_for_timeout(80)
    g = page.evaluate(GEOMETRY)
    idx = min(range(5), key=lambda i: abs(g['ys'][i] - g['headYs'][0]))
    letter = {v: k for k, v in LINE.items()}[idx + 1]
    check_ok = len(g['ys']) == 5 and len(g['headYs']) == 1 and abs(g['ys'][idx] - g['headYs'][0]) <= 0.51 and g['visible'] == 'visible'
    return letter, check_ok, g

def tap(page, letter):
    page.locator(f'.answer[data-letter="{letter}"]').tap()

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(**{**p.devices['Pixel 7'], 'color_scheme': 'light'})
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.goto(URL)
    page.get_by_role('button', name='Practice', exact=True).click()
    page.wait_for_selector('.ready:not([disabled])')
    page.get_by_role('button', name='Settings').click()
    page.get_by_role('button', name='Wait for Ready').click()
    page.get_by_role('button', name='Practice').click()

    # keyboard (default): the key matching the drawn note, by SVG geometry, is correct
    PITCH = {'E': 'E4', 'G': 'G4', 'B': 'B4', 'D': 'D5', 'F': 'F5'}
    check(page.locator('.key').count() == 14, 'keyboard shows two octaves')
    got, good = set(), True
    for _ in range(40):
        letter, _ok, _g = ask(page)
        page.locator(f'.key[data-pitch="{PITCH[letter]}"]').click()
        good &= page.locator('.feedback strong').inner_text() == '✓ Correct'
        got.add(letter)
        if len(got) == 5: break
    check(good and len(got) == 5, 'keyboard: exact key for all five notes is correct')
    page.screenshot(path=f'{SHOTS}/kb-correct.png')
    letter, _ok, _g = ask(page)
    other = PITCH[letter][0] + ('5' if PITCH[letter][1] == '4' else '4')
    page.locator(f'.key[data-pitch="{other}"]').click()
    check('wrong octave' in page.locator('.feedback strong').inner_text() and stored(page)['rows'][-1][2] == other, 'keyboard: same name in other octave is wrong')
    page.screenshot(path=f'{SHOTS}/kb-wrong.png')
    for w, h in ((480, 900), (600, 650), (360, 640)):
        page.set_viewport_size({'width': w, 'height': h})
        m = page.evaluate("[document.documentElement.scrollHeight, document.querySelector('.ready').getBoundingClientRect().bottom]")
        check(m[0] <= h and m[1] <= h, f'keyboard layout {w}x{h} does not scroll')
        page.screenshot(path=f'{SHOTS}/kb-{w}x{h}.png')
    page.set_viewport_size({'width': 412, 'height': 839})

    # switch to name buttons and start clean for the remaining checks
    page.get_by_role('button', name='Settings').click()
    page.get_by_role('button', name='Name buttons').click()
    page.get_by_role('button', name='Reset statistics').click()
    page.locator('dialog').get_by_role('button', name='Delete').click()
    page.get_by_role('button', name='Practice').click()

    check(page.evaluate(GEOMETRY)['headYs'] == [], 'no note before Ready')
    check(all(page.locator('.answer').nth(i).is_disabled() for i in range(5)), 'answers disabled before Ready')
    page.screenshot(path=f'{SHOTS}/1-start.png')

    # every position: keep asking until all five were seen, verify geometry + app's own verdict
    seen, geo_ok, name_ok, orders, sequence = {}, True, True, set(), []
    for i in range(60):
        letter, ok, g = ask(page)
        geo_ok &= ok; sequence.append(letter)
        orders.add(tuple(page.locator('.answer').all_inner_texts()))
        tap(page, letter)
        name_ok &= page.locator('.feedback strong').inner_text() == '✓ Correct'
        if letter not in seen:
            seen[letter] = True
            page.screenshot(path=f'{SHOTS}/note-{LINE[letter]}-{NAMES[letter]}.png')
        if len(seen) == 5 and i >= 11: break
    check(len(seen) == 5 and geo_ok, f'all five notes drawn exactly on a line ({sorted(seen)})')
    check(name_ok, 'note read from SVG geometry is the one the app scores as correct (E G B D F = lines 1-5)')
    check(len(orders) > 1, 'answer order is randomized')
    check(all(a != b for a, b in zip(sequence, sequence[1:])), 'no immediate repeats')
    n = len(sequence)
    check(len(stored(page)['rows']) == n, f'{n} answers stored')
    check(page.get_by_test_id('s-total').inner_text() == str(n), 'session counter')

    # no auto-advance
    page.wait_for_timeout(1500)
    check(page.locator('.ready').inner_text() == 'Ready for next note?', 'no automatic next note')

    # timer accuracy: schedule a tap a known delay after the clock starts, inside the page
    for delay in (400, 1200):
        page.wait_for_timeout(330)
        measured = page.evaluate("""(delay) => new Promise(done => {
          const root = document.querySelector('.practice');
          document.querySelector('.ready').click();
          const wait = () => {
            if (!root.classList.contains('revealed')) return requestAnimationFrame(wait);
            const t0 = performance.now();
            setTimeout(() => {
              const t1 = performance.now();
              document.querySelector('.answer').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, isPrimary: true, button: 0}));
              setTimeout(() => done({ actual: t1 - t0 }), 50);
            }, delay);
          };
          requestAnimationFrame(wait);
        })""", delay)
        ms = stored(page)['rows'][-1][3]
        check(abs(ms - measured['actual']) < 40, f"timer: recorded {ms:.1f} ms, independently measured {measured['actual']:.1f} ms")
        shown = float(page.locator('.feedback .time').inner_text().split()[0])
        check(abs(shown - ms / 1000) <= 0.0051, f'displayed {shown:.2f} sec matches stored')
        page.wait_for_timeout(300)
        check(float(page.locator('.feedback .time').inner_text().split()[0]) == shown, 'time frozen after answer')

    # wrong answer + double tap
    before = len(stored(page)['rows'])
    letter, _, _ = ask(page)
    wrong = next(l for l in NAMES if l != letter)
    box = page.locator(f'.answer[data-letter="{wrong}"]').bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    page.touchscreen.tap(x, y); page.touchscreen.tap(x, y)
    other = page.locator(f'.answer[data-letter="{letter}"]').bounding_box()
    page.touchscreen.tap(other['x'] + 10, other['y'] + 10)
    rows = stored(page)['rows']
    check(len(rows) == before + 1 and rows[-1][2] == wrong, 'double tap / second answer ignored, first answer kept')
    check(page.locator('.feedback strong').inner_text() == f'✗ Wrong — correct answer: {NAMES[letter]}', 'wrong-answer feedback')
    page.screenshot(path=f'{SHOTS}/2-wrong.png')

    # two synchronous events in the same task
    letter, _, _ = ask(page); before = len(stored(page)['rows'])
    page.evaluate("""() => { const b = document.querySelector('.answer');
      for (let i = 0; i < 3; i++) b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, isPrimary: true, button: 0})); }""")
    page.wait_for_timeout(100)
    check(len(stored(page)['rows']) == before + 1, 'same-instant triple event counts once')

    # layout: no scrolling, large targets, on several phone sizes
    for w, h in ((412, 839), (360, 800), (360, 640), (393, 700)):
        page.set_viewport_size({'width': w, 'height': h})
        m = page.evaluate("""() => ({ sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth,
          bottom: document.querySelector('.ready').getBoundingClientRect().bottom,
          minH: Math.min(...[...document.querySelectorAll('.answer')].map(b => b.getBoundingClientRect().height)),
          staff: document.querySelector('.staff svg').getBoundingClientRect().height,
          staffW: document.querySelector('.staff svg g.vf-stave').getBoundingClientRect().width })""")
        check(m['sh'] <= h and m['sw'] <= w and m['bottom'] <= h and m['minH'] >= 48 and m['staffW'] > 0.7 * w,
              f"layout {w}x{h}: no scroll, buttons {m['minH']:.0f}px, staff {m['staffW']:.0f}px wide")
        page.screenshot(path=f'{SHOTS}/layout-{w}x{h}.png')
    page.set_viewport_size({'width': 412, 'height': 839})

    # statistics screen
    total = len(stored(page)['rows'])
    page.get_by_role('button', name='Statistics').click()
    text = page.locator('.card', has_text='Total questions').inner_text()
    wrongs = len(stored(page)['rows']) - int(re.search(r'\nCorrect\s+(\d+)', text).group(1))
    check(re.search(rf'Total questions\s+{total}\b', text) is not None and re.search(rf'Incorrect\s+{wrongs}\b', text) is not None, 'overall statistics')
    page.screenshot(path=f'{SHOTS}/3-stats.png')

    # settings: letters, then reload
    page.get_by_role('button', name='Settings').click()
    page.screenshot(path=f'{SHOTS}/4-settings.png', full_page=True)
    page.get_by_role('button', name='Letter names').click()
    page.get_by_role('button', name='Fixed').click()
    page.get_by_role('button', name='Dark').click()
    page.get_by_role('button', name='Increase target time').click()
    page.reload(); page.get_by_role('button', name='Practice', exact=True).click(); page.wait_for_selector('.ready:not([disabled])')
    s = stored(page)
    check(len(s['rows']) == total and s['settings']['naming'] == 'letters' and s['settings']['targetSec'] == 1.1, 'data and settings survive reload')
    letter, _, _ = ask(page)
    check(page.locator('.answer').all_inner_texts() == ['E', 'G', 'B', 'D', 'F'], 'letter names, fixed order')
    page.screenshot(path=f'{SHOTS}/5-dark-letters.png')

    # switching away mid-question records nothing
    page.get_by_role('button', name='Settings').click()
    page.get_by_role('button', name='Practice').click()
    check(len(stored(page)['rows']) == total, 'abandoned question not recorded')

    # new session / reset, with confirmation
    def settings_action(name, confirm):
        page.get_by_role('button', name='Settings').click()
        page.get_by_role('button', name=name).click()
        page.locator('dialog').get_by_role('button', name=confirm).click()
    settings_action('Start new session', 'Start')
    s = stored(page); check(s['sessionStart'] == total and len(s['rows']) == total, 'new session keeps lifetime data')
    settings_action('Reset statistics', 'Cancel')
    check(len(stored(page)['rows']) == total, 'reset cancelled keeps data')
    settings_action('Reset statistics', 'Delete')
    s = stored(page); check(s['rows'] == [] and s['settings']['naming'] == 'letters', 'reset deletes history, keeps settings')

    # offline (PWA)
    if URL.startswith('http'):  # not for the single-file build opened from disk
        page.evaluate('navigator.serviceWorker.ready.then(() => 1)')
        page.reload(); ctx.set_offline(True); page.reload()
        page.wait_for_selector('.ready:not([disabled])')
        check(True, 'loads and renders offline')
        cdp = ctx.new_cdp_session(page)
        ctx.set_offline(False); page.reload()
        m = cdp.send('Page.getAppManifest'); inst = cdp.send('Page.getInstallabilityErrors')
        check(not m['errors'], f"manifest valid; installability errors: {[e['errorId'] for e in inst['installabilityErrors']]}")

    check(not errors, f'no console errors {errors}')
    browser.close()
print(f'\n{len(fails)} failures')
sys.exit(1 if fails else 0)
