"""Lessons, stages, bass clef and backup, with a simulated cable piano. Lessons shortened to 60 s."""
import json, pathlib
from playwright.sync_api import sync_playwright
FAKE = """
const input = { name: 'Fake', state: 'connected', onmidimessage: null };
const access = { inputs: new Map([['1', input]]), onstatechange: null };
navigator.requestMIDIAccess = async () => access;
// Reads the drawn clef and note position, then "plays" it.
window.drawn = () => {
  const s = document.querySelector('.staff svg');
  const bottom = Math.max(...[...s.querySelectorAll('.vf-stave > path')].slice(0,5).map(p => +p.getAttribute('d').split(/[ L]+/)[1]));
  const step = Math.round((bottom - +s.querySelector('.note .vf-notehead text').getAttribute('y')) / 5);
  const bass = s.querySelector('.vf-clef text').textContent.codePointAt(0) === 0xE062;
  const n = (bass ? 2 * 7 + 4 : 4 * 7 + 2) + step;
  return { bass, step, midi: 12 * (Math.floor(n / 7) + 1) + [0,2,4,5,7,9,11][n % 7] };
};
window.seen = {};
window.autoplay = (wrongEvery) => {
  let count = 0, answered = false;
  clearInterval(window.player);
  window.player = setInterval(() => {
    const live = document.querySelector('.mic')?.textContent.includes('play the note');
    if (!live) { answered = false; return; }
    if (answered) return;
    answered = true; count++;
    const d = drawn(); window.seen[(d.bass ? 'b' : 't') + d.step] = true;
    setTimeout(() => input.onmidimessage({ data: [0x90, d.midi + (wrongEvery && count % wrongEvery === 0 ? 1 : 0), 70], timeStamp: performance.now() }), 60);
  }, 30);
};
"""
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg, flush=True); ok or fails.append(msg)
URL = pathlib.Path('dist-single/index.html').resolve().as_uri() + '?lesson=60'
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 600, 'height': 800}, accept_downloads=True)
    page = ctx.new_page(); errors = []
    page.on('pageerror', lambda e: errors.append(str(e))); page.add_init_script(FAKE)
    page.goto(URL)
    data = lambda: json.loads(page.evaluate("localStorage.getItem('note-trainer:v1')"))
    tab = lambda n: page.get_by_role('button', name=n, exact=True).click()
    tab('Settings'); tab('My piano (cable)'); tab('Lessons')
    check(page.locator('.stages button').count() == 7 and page.locator('.stages button:enabled').count() == 1, 'only stage 1 open at start')
    page.screenshot(path='/tmp/s2-home.png')

    def lesson(wrong_every=0, shot=None):
        page.get_by_role('button', name='Connect piano').count() and tab('Connect piano')
        page.wait_for_selector('text=Piano connected')
        page.evaluate(f'autoplay({wrong_every})')
        page.locator('.ready').click()
        if shot: page.wait_for_timeout(4000); page.screenshot(path=shot)
        page.wait_for_selector('[data-testid=summary]', timeout=90000)
        return page.inner_text('[data-testid=summary]')

    # a lesson with many mistakes does not pass
    page.locator('.stages button').first.click()
    check(page.locator('nav').count() == 0, 'tabs hidden during a lesson')
    text = lesson(wrong_every=3, shot='/tmp/s2-lesson.png')
    check('you still need' in text and '90% correct' in text and data()['lessons'][-1]['passed'] is False, 'inaccurate lesson does not pass')
    tab('Done for now')
    check(page.locator('.stages button:enabled').count() == 1, 'stage 2 still locked')

    # pause stops the clock
    page.locator('.stages button').first.click(); page.wait_for_selector('text=Piano connected')
    page.evaluate('autoplay(0)'); page.locator('.ready').click(); page.wait_for_timeout(5000)
    page.locator('.ready').click(); page.wait_for_timeout(600); a = page.inner_text('.lessonbar span'); page.wait_for_timeout(4000)
    print('    after pause', a, page.inner_text('.lessonbar span'), page.inner_text('.ready'))
    check(page.inner_text('.lessonbar span') == a and page.inner_text('.ready') == 'Resume', f'pause freezes the clock at {a}')
    n = len(data()['lessons']); tab('End lesson')
    page.wait_for_selector('nav', timeout=3000)
    print('    lessons', n, len(data()['lessons']), 'nav', page.locator('nav').count())
    check(len(data()['lessons']) == n and page.locator('nav').count() == 1, 'ended lesson is not counted')

    if '--short' in __import__('sys').argv: raise SystemExit(len(fails))
    # pass all seven stages
    for stage in range(1, 8):
        if stage == 1: page.locator('.stages button').first.click()
        passed = False
        for attempt in range(4):
            text = lesson(shot='/tmp/s2-mixed.png' if stage == 7 and attempt == 0 else None)
            passed = data()['lessons'][-1]['passed']
            if passed: break
            print('   ', stage, attempt, text.split('you still need:')[-1].split('\n')[0]); tab('Another lesson')
        check(passed and data()['lessons'][-1]['stage'] == stage, f'stage {stage} passed after {attempt + 1} lesson(s)')
        if stage == 1: page.screenshot(path='/tmp/s2-summary.png')
        if stage < 7: page.locator('.wide.ready').click()
    seen = page.evaluate('Object.keys(seen)')
    check(len(seen) == 26, f'all 26 notes of both clefs drawn and accepted by cable ({len(seen)})')
    wrong = [r for r in data()['rows'] if r[1].startswith('bass') and r[1] == 'bass-line-1' and r[2] == 'G2']
    check(bool(wrong), 'bass bottom line is Sol 2')
    tab('Done for now'); page.screenshot(path='/tmp/s2-home-done.png')
    tab('Statistics'); page.screenshot(path='/tmp/s2-stats.png')
    check(page.locator('.chart').count() == 2, 'progress charts')

    # backup, reset, restore
    tab('Settings'); total = (len(data()['rows']), len(data()['lessons']))
    with page.expect_download() as dl: tab('Save backup file')
    path = '/tmp/backup.json'; dl.value.save_as(path)
    tab('Reset statistics'); page.locator('dialog').get_by_role('button', name='Delete').click()
    check((len(data()['rows']), len(data()['lessons'])) == (0, 0), 'reset clears lessons too')
    page.locator('input[type=file]').set_input_files(path)
    page.locator('dialog').get_by_role('button', name='Restore').click(); page.wait_for_timeout(200)
    check((len(data()['rows']), len(data()['lessons'])) == total, f'restore brings back {total}')
    pathlib.Path('/tmp/bad.json').write_text('hello')
    page.locator('input[type=file]').set_input_files('/tmp/bad.json')
    page.wait_for_selector('text=not a Note Trainer backup')
    check((len(data()['rows']), len(data()['lessons'])) == total, 'bad file changes nothing')
    check(not errors, f'no page errors {errors}')
    b.close()
print(len(fails), 'failures')
