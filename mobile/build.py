"""Build the phone-only Sera site from the existing tracker interface."""

from hashlib import sha256
from pathlib import Path
import argparse
import json


ROOT = Path(__file__).resolve().parent
STATIC = ROOT.parent / "sera" / "static"
DIST = ROOT / "dist"

VOICE_FORM = """            <form id="describe-form" class="stack composer voice-composer">
              <div class="tracker-actions voice-lead-actions">
                <button id="speak-plan" class="primary action-save" type="button" data-dictate="tracker-description" aria-pressed="false" aria-describedby="describe-hint" hidden>
                  <span id="speak-plan-label">Speak to build</span>
                </button>
                <button id="try-telugu-plan" class="text-button" type="button">Try a Telugu example</button>
              </div>
              <label for="tracker-description">What do you want to track?</label>
              <textarea id="tracker-description" rows="3" maxlength="2000" placeholder="Example: Make a tailoring orders tracker with customer, garment, due date, and amount paid." aria-describedby="describe-hint" required></textarea>
              <p id="describe-hint" class="muted">Speak in Telugu, English, or another supported language. Online AI processes your recording or description. You can edit the results before saving.</p>
              <div class="tracker-actions voice-plan-actions">
                <label for="plan-language">Sheet labels
                  <select id="plan-language">
                    <option value="auto">Match my description</option>
                    <option value="en">English</option>
                    <option value="te">Telugu</option>
                  </select>
                </label>
                <button id="suggest-tracker" class="secondary" type="submit">Generate with AI</button>
                <button class="text-button" type="button" data-audio-picker="tracker-description" hidden>Use audio file</button>
              </div>
              <p id="plan-feedback" class="muted" role="status" aria-live="polite"></p>
            </form>"""

SETTINGS = """  <dialog id="voice-settings" class="install-guide" aria-labelledby="voice-settings-title">
    <form id="voice-settings-form" class="stack" autocomplete="off">
      <h2 id="voice-settings-title">Voice settings</h2>
      <label for="speech-language">Phone dictation language</label>
      <select id="speech-language">
        <option value="en-IN">English (India)</option>
        <option value="te-IN">Telugu</option>
      </select>
      <details class="phone-details">
        <summary>Advanced transcription</summary>
        <label for="groq-key">Groq API key</label>
        <input type="password" id="groq-key" maxlength="200" autocomplete="new-password" spellcheck="false">
        <p class="muted">A key enables Groq transcription and AI extraction. Audio and prompts go directly to Groq while the key is active. The key clears when you reload.</p>
        <p class="muted" id="key-status" role="status">Phone dictation is selected.</p>
        <button type="button" class="text-button" id="remove-groq-key">Clear key</button>
      </details>
      <div class="tracker-actions">
        <button type="submit" class="primary action-save">Done</button>
      </div>
    </form>
  </dialog>"""

WORKER = """const CACHE = "sera-phone-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("sera-phone-") && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(CACHE)).match("/")));
  } else if (FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then(cached => cached || fetch(event.request)));
  }
});
"""


def build(demo=False):
    dist = ROOT / "demo-dist" if demo else DIST
    dist_static = dist / "static"
    dist_static.mkdir(parents=True, exist_ok=True)
    source = {
        STATIC: ["sera.css", "trackers.css", "trackers.js", "pwa.js",
                 "sera-192.png", "sera-512.png", "apple-touch-icon.png"],
        ROOT: ["phone.js", "excel.js", "quick-rows.js", "phone.css"],
    }
    assets = {}
    for directory, filenames in source.items():
        for filename in filenames:
            path = directory / filename
            content = path.read_bytes()
            if filename == "trackers.js":
                content = content.replace(b'"Save row to Excel"', b'"Save row"')
            fingerprint = sha256(content).hexdigest()[:12]
            output = f"{path.stem}.{fingerprint}{path.suffix}" if path.suffix in {".css", ".js"} else filename
            (dist_static / output).write_bytes(content)
            assets[filename] = output
            if output != filename:
                (dist_static / filename).unlink(missing_ok=True)
                for older in dist_static.glob(f"{path.stem}.????????????{path.suffix}"):
                    if older.name != output:
                        older.unlink()
    (dist / "manifest.webmanifest").write_bytes((STATIC / "manifest.webmanifest").read_bytes())

    page = (STATIC / "trackers.html").read_text(encoding="utf-8")
    start = page.index('        <a class="masthead-link" href="/catering"')
    end = page.index("\n", start)
    page = page[:start] + '        <button type="button" id="voice-settings-open" class="masthead-link">Voice settings</button>' + page[end:]
    start = page.index('        <button type="button" id="install-app"')
    end = page.index("\n", start)
    install = page[start:end].strip().replace("masthead-link", "text-button")
    page = page[:start] + page[end + 1:]
    page = page.replace('<title>Sera | Voice to Excel</title>', """<title>Sera Mobile | Voice to Excel</title>
  <meta name="description" content="Speak or type to add a row to Excel. Pick a tracker and start right away.">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' https://api.groq.com; object-src 'none'; base-uri 'self'; form-action 'self'">""")
    page = page.replace('  <script src="/static/trackers.js"', """  <script src="/static/excel.js" defer></script>
  <script src="/static/quick-rows.js" defer></script>
  <script src="/static/phone.js" defer></script>
  <script src="/static/trackers.js" """.rstrip())
    page = page.replace('  <link rel="stylesheet" href="/static/trackers.css">', '''  <link rel="stylesheet" href="/static/trackers.css">
  <link rel="stylesheet" href="/static/phone.css">''')
    page = page.replace('class="tracker-app"', 'class="tracker-app phone-ui phone-demo"' if demo
                        else 'class="tracker-app phone-ui"')
    page = page.replace('<aside class="card tracker-sidebar"', '<aside id="tracker-sidebar" class="card tracker-sidebar" hidden')
    page = page.replace("You're offline. Reconnect to the Sera server before saving.",
                        "You’re offline. You can still enter rows and download Excel.")
    page = page.replace("Speak it into Excel.", "Turn your voice into Excel.")
    page = page.replace("Describe the sheet you need. Sera suggests the columns, and you decide what goes into Excel.",
                        "Tell Sera what you track. It drafts the workbook name, worksheet name, and columns.")
    start = page.index('            <form id="describe-form"')
    end = page.index("</form>", start) + len("</form>")
    page = page[:start] + VOICE_FORM + page[end:]
    page = page.replace("Speak or type in any order. You can also enter one column and value per line.",
                        "Use the microphone or type a row. You can check the fields before saving.")
    page = page.replace("Describe one row", "What would you like to add?")
    page = page.replace("Extract row details", "Review row")
    page = page.replace("Record row", "Speak a row")
    page = page.replace("Enter values by column", "Enter fields")
    page = page.replace('                <button id="edit-row"', '''                <button id="try-example" class="text-button" type="button" hidden>Try an example</button>
                <button id="edit-row"''')
    page = page.replace('id="tracker-history" class=', 'id="tracker-history" hidden class=')
    page = page.replace("Save row to Excel", "Save row")
    page = page.replace('            </div>\n          </section>\n          <form id="plan-form"', """              <button class="template-card" type="button" data-template="catering">
                <span class="template-icon retail-icon" aria-hidden="true">+</span>
                <strong>Catering bookings</strong><small>Dates, locations, guests, advances</small>
              </button>
            </div>
          </section>
          <form id="plan-form" """.rstrip())
    start = page.index('          <form id="plan-form"')
    end = page.index("</form>", start) + len("</form>")
    builder = page[start:end]
    page = page[:start] + page[end:]
    page = page.replace('          <section class="starter-area"', builder + '\n          <section class="starter-area"', 1)
    page = page.replace("</main>", f'''  <footer class="phone-footer">
      <p>Trackers are saved on this device.</p>
      {install}
    </footer>
  </main>''')
    page = page.replace("</body>", SETTINGS + "\n</body>")
    if demo:
        page = page.replace("Generate with AI", "Build tracker")
        page = page.replace("Speak in Telugu, English, or another supported language. Online AI processes your recording or description. You can edit the results before saving.",
                            "Prototype demo. Speak a tracker name and columns, or try the Telugu tailoring example. You can edit the results before saving.")
        page = page.replace("Use the microphone or type a row. You can check the fields before saving.",
                            "Speak or type a row, or try a sample. You can check the fields before saving.")
    for filename, output in assets.items():
        page = page.replace(f"/static/{filename}", f"/static/{output}")
    (dist / "index.html").write_text(page, encoding="utf-8")

    paths = ["/", "/manifest.webmanifest"] + ["/static/" + asset for asset in assets.values()]
    digest = sha256()
    for path in paths:
        digest.update((dist / (path[1:] or "index.html")).read_bytes())
    worker = WORKER.replace("__FILES__", json.dumps(paths)).replace("__VERSION__", digest.hexdigest()[:12])
    (dist / "sw.js").write_text(worker, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--demo", action="store_true", help="Build the video demo without hosted AI.")
    build(parser.parse_args().demo)
