"""Piano mode end to end: the microphone is replaced by tones the test plays itself."""
import json, pathlib
from playwright.sync_api import sync_playwright
FAKE = """
navigator.mediaDevices.getUserMedia = async () => {
  const ctx = new AudioContext(); const out = ctx.createMediaStreamDestination();
  window.play = (hz) => {
    const t = ctx.currentTime;
    [1, .6, .3].forEach((amp, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz * (i + 1);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2 * amp, t + .005);
      g.gain.exponentialRampToValueAtTime(.0001, t + .6);
      o.connect(g).connect(out); o.start(t); o.stop(t + .65);
    });
    return performance.now();
  };
  await ctx.resume(); return out.stream;
};
"""
HZ = {'E4': 329.63, 'G4': 392.0, 'B4': 493.88, 'D5': 587.33, 'F5': 698.46, 'F#4': 369.99}
LINE = ['E4', 'G4', 'B4', 'D5', 'F5']
fails = []
def check(ok, msg):
    print(('PASS ' if ok else 'FAIL ') + msg); ok or fails.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    page = b.new_page(viewport={'width': 600, 'height': 800}); errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(FAKE)
    page.goto(pathlib.Path('dist-single/index.html').resolve().as_uri())
    page.get_by_role('button', name='Practice', exact=True).click()
    page.get_by_role('button', name='Settings').click()
    page.get_by_role('button', name='My piano (mic)').click()
    page.get_by_role('button', name='Wait for Ready').click()
    page.get_by_role('button', name='Practice').click()
    page.get_by_role('button', name='Start microphone').click()
    page.wait_for_selector("text=Microphone on")
    rows = lambda: json.loads(page.evaluate("localStorage.getItem('note-trainer:v1')"))['rows']
    def ask():
        page.wait_for_timeout(800); page.keyboard.press('Space')
        page.wait_for_selector('.practice.revealed'); page.wait_for_timeout(300)
        idx = page.evaluate("""(() => { const s = document.querySelector('.staff svg');
          const bottom = Math.max(...[...s.querySelectorAll('.vf-stave > path')].slice(0,5).map(p => +p.getAttribute('d').split(/[ L]+/)[1]));
          return Math.floor((bottom - +s.querySelector('.note .vf-notehead text').getAttribute('y') + 2) / 10); })()""")
        return LINE[idx]
    good, lags = True, []
    for i in range(12):
        want = ask()
        t = page.evaluate(f"play({HZ[want]})"); page.wait_for_timeout(500)
        good &= page.locator('.feedback strong').inner_text() == '✓ Correct' and rows()[-1][2] == want
        lags.append(rows()[-1][3])
    check(good, '12 played notes recognised as correct')
    check(all(250 < ms < 450 for ms in lags), f'times end near the strike (~300 ms+): {[round(m) for m in lags]}')
    ask(); page.evaluate(f"play({HZ['F#4']})"); page.wait_for_timeout(500)
    check('heard Fa♯ 4' in page.locator('.feedback strong').inner_text() and rows()[-1][2] == 'F#4', 'black key recorded as wrong')
    n = len(rows()); page.evaluate(f"play({HZ['G4']})"); page.wait_for_timeout(500)
    check(len(rows()) == n, 'playing after the answer records nothing')
    page.wait_for_timeout(500); page.evaluate(f"play({HZ['E4']})"); page.wait_for_timeout(100)
    page.keyboard.press('Space'); page.wait_for_timeout(900)
    check(len(rows()) == n, 'a note already ringing is not taken as the answer')
    page.screenshot(path='/tmp/mic.png')
    check(not errors, f'no page errors {errors}')
    b.close()
raise SystemExit(len(fails))
