import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** The single-file build has no separate manifest or icon files. */
const dropExternalLinks: Plugin = {
  name: 'drop-external-links',
  transformIndexHtml: (html) => html.replace(/\s*<link rel="(manifest|icon)"[^>]*>/g, ''),
};

/** Writes a service worker that caches every built file, so the app works offline. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html');
      const files = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', ...built.map((f) => `./${f}`)];
      const content = Object.values(bundle).map((b) => ('code' in b ? b.code : String(b.source))).join('');
      const version = createHash('sha256').update(content).digest('hex').slice(0, 10);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'note-trainer-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('note-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});
`,
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), mode === 'single' ? [dropExternalLinks, viteSingleFile()] : serviceWorker()],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    copyPublicDir: mode !== 'single',
    chunkSizeWarningLimit: 2000,
  },
}));
