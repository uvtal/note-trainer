"""Songs tab with a simulated piano. Run while `npm run preview` is running (or pass another URL).
Usage: python tests/songs_test.py [url] [screenshot_dir]   (set BROWSER_CHANNEL=msedge to use an installed Edge)"""
import os, sys, pathlib
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else 'tests/out')
OUT.mkdir(parents=True, exist_ok=True)
FAKE = """
const input = { name: 'Fake', state: 'connected', onmidimessage: null };
const access = { inputs: new Map([['1', input]]), onstatechange: null };
navigator.requestMIDIAccess = async () => access;
window.send = (...data) => input.onmidimessage?.({ data, timeStamp: performance.now() });
"""
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg)
    if not ok: fails.append(msg)

with sync_playwright() as p:
    channel = os.environ.get('BROWSER_CHANNEL')
    b = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
    page = b.new_page(viewport={'width': 390, 'height': 800}, device_scale_factor=2)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.add_init_script(FAKE)
    page.goto(URL)
    page.wait_for_function("[...document.fonts].some(f => f.family.includes('Bravura') && f.status === 'loaded')", timeout=15000)

    page.get_by_role('button', name='Songs', exact=True).click()
    page.screenshot(path=str(OUT / '1-list.png'))
    check(page.locator('.songrow').count() == 33, 'list shows 33 passages (fugue 5 x 3, rag 6 x 3)')

    page.locator('.songrow').nth(5).get_by_role('button', name='Start').click()  # fugue, left hand, bars 1-4
    page.get_by_role('button', name='Connect piano').click()
    page.wait_for_selector('.songstaff svg')
    heads = lambda: page.locator('.songstaff .vf-notehead').count()
    check(heads() == 8, f'part 1 at level 1 shows 8 notes ({heads()})')
    page.screenshot(path=str(OUT / '2-level1.png'))
    check(page.locator('nav').count() == 0, 'tabs hidden during a session')

    def play(*keys):
        for k in keys:
            page.evaluate(f'send(0x90,{k},70)'); page.evaluate(f'send(0x80,{k},0)')
            page.wait_for_timeout(60)  # a real piano never repeats a key within 30 ms

    PART1 = [69, 67, 69, 65, 69, 64, 69, 62]
    play(*PART1)
    page.wait_for_function("document.querySelectorAll('.songstaff .vf-notehead').length === 6", timeout=5000)
    check(True, 'after a clean round 2 notes fade (6 left)')
    page.screenshot(path=str(OUT / '3-level2.png'))

    # a wrong note reveals its step
    page.wait_for_timeout(1000)
    play(69, 60)  # first right, second wrong (G4 expected)
    msg = page.locator('.feedback').inner_text()
    check('Wrong note' in msg, f'wrong note message: {msg!r}')
    page.screenshot(path=str(OUT / '4-wrong.png'))
    red = page.locator('.songstaff [fill="#e53935"], .songstaff [style*="e53935"]').count()
    check(red > 0, f'revealed note is red ({red} elements)')

    # finish this round with the right notes; one mistake keeps the level
    play(*PART1[1:])
    page.wait_for_timeout(1300)
    check(heads() == 6, f'one mistake keeps level 2 ({heads()} notes)')

    # climb to the end: always clean from here
    for _ in range(8):
        if page.get_by_role('button', name='Next: Part 2').count(): break
        play(*PART1)
        page.wait_for_timeout(1100)
    check(page.get_by_role('button', name='Next: Part 2').count() == 1, 'part 1 completes from memory')
    page.screenshot(path=str(OUT / '5-done.png'))
    saved = page.evaluate("JSON.parse(localStorage.getItem('note-trainer:v1')).songs")
    check(saved.get('bach-fugue/lh-1-4', {}).get('done') == 1, f'progress saved: {saved}')

    page.get_by_role('button', name='Next: Part 2').click()
    check(page.locator('.lessonbar small').inner_text().startswith('Part 2'), 'part 2 starts')

    # Maple Leaf Rag right hand: accidentals and chords draw
    page.get_by_role('button', name='Exit').click()
    page.locator('.songrow').nth(15).get_by_role('button', name='Start').click()  # rag, right hand, bars 1-8
    page.wait_for_selector('.songstaff svg')
    check(heads() >= 5, f'rag right hand draws ({heads()} noteheads)')
    page.screenshot(path=str(OUT / '6-rag-right.png'))
    page.get_by_role('button', name='Exit').click()
    page.locator('.songrow').nth(21).get_by_role('button', name='Start').click()  # rag, left hand, bars 1-8
    page.wait_for_selector('.songstaff svg')
    page.screenshot(path=str(OUT / '7-rag-left.png'))
    check(heads() >= 4, f'rag left hand draws ({heads()} noteheads)')

    # Both hands together: rag bars 1-8 on a grand staff
    page.get_by_role('button', name='Exit').click()
    page.locator('.songrow').nth(27).get_by_role('button', name='Start').click()  # rag, both hands, bars 1-8
    page.wait_for_selector('.songstaff svg')
    page.screenshot(path=str(OUT / '8-both-hands.png'))
    # noteheads of the top and the bottom staff, as (x, y)
    marks = page.evaluate("""[...document.querySelectorAll('.songstaff .vf-notehead')].map(n => { const r = n.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })""")
    mid = page.evaluate("(() => { const r = document.querySelector('.songstaff svg').getBoundingClientRect(); return r.y + r.height * 125 / 230; })()")
    top = {x for x, y in marks if y < mid}; bottom = {x for x, y in marks if y >= mid}
    check(len(top) > 0 and len(bottom) > 0, f'both clefs have notes ({len(top)} columns above, {len(bottom)} below)')
    check(any(abs(a - b) <= 2 for a in top for b in bottom), 'notes of the two hands line up in the same column')
    # first step: left hand Eb2 + Eb3 (MIDI 39, 51), pressed in the "wrong" order
    play(51, 39)
    page.wait_for_timeout(150)
    check(page.locator('progress').get_attribute('value') == '1', 'a two-note step is done when both keys are played, in any order')
    page.screenshot(path=str(OUT / '9-both-hands-step2.png'))
    # a long chain draws several rows without errors
    page.get_by_role('button', name='Exit').click()
    check(not errors, f'no page errors {errors}')
    b.close()
print(len(fails), 'failures')
sys.exit(1 if fails else 0)





