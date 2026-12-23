import react from '@vitejs/plugin-react';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

function collectDistFiles(dir: string, baseDir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDistFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      // Keep tenant configs/assets out of global precache so each TV box only caches its own client
      if (rel === 'sw.js' || rel.endsWith('.map') || rel.startsWith('tenants/')) continue;
      results.push('/' + rel);
    }
  }
  return results.sort();
}

function offlineServiceWorkerPlugin(): Plugin {
  let outDir = '';
  let rootDir = '';
  let isBuild = false;

  return {
    name: 'offline-service-worker',
    configResolved(config) {
      isBuild = config.command === 'build';
      rootDir = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      // Mirror Vercel production behavior: return real 404 for missing /tenants/* files in dev
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0];
        if (rawUrl.startsWith('/tenants/')) {
          const publicPath = path.resolve(rootDir, 'public', rawUrl.slice(1));
          const tenantsRoot = path.resolve(rootDir, 'public', 'tenants');
          if (!publicPath.startsWith(tenantsRoot + path.sep) || !fs.existsSync(publicPath)) {
            res.statusCode = 404;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({error: 'Tenant resource not found'}));
            return;
          }
        }
        next();
      });
    },
    closeBundle() {
      if (!isBuild || !outDir || !fs.existsSync(outDir)) return;

      const urls = collectDistFiles(outDir, outDir);
      const hash = crypto.createHash('sha256');
      for (const url of urls) {
        const filePath = path.join(outDir, url.slice(1));
        hash.update(url);
        hash.update(fs.readFileSync(filePath));
      }
      const cacheName = `qms-offline-${hash.digest('hex').slice(0, 12)}`;

      // Classic ES5 syntax for maximum compatibility with legacy Android WebViews (Chromium < 95)
      const swSource = [
        '/* Auto-generated offline cache Service Worker */',
        "var CACHE_PREFIX = 'qms-offline-';",
        `var CACHE_NAME = ${JSON.stringify(cacheName)};`,
        `var PRECACHE_URLS = ${JSON.stringify(urls, null, 2)};`,
        'var NAV_TIMEOUT_MS = 3000;',
        '',
        'function fetchFresh(url) {',
        '  var req;',
        '  try {',
        "    req = new Request(url, { cache: 'reload' });",
        '  } catch (e) {',
        '    req = url;',
        '  }',
        '  return fetch(req);',
        '}',
        '',
        'function networkWithTimeout(request, timeoutMs) {',
        '  return new Promise(function (resolve, reject) {',
        '    var settled = false;',
        '    var timer = setTimeout(function () {',
        '      if (!settled) {',
        '        settled = true;',
        "        reject(new Error('Network timeout'));",
        '      }',
        '    }, timeoutMs);',
        '',
        '    fetch(request).then(',
        '      function (response) {',
        '        clearTimeout(timer);',
        '        if (!settled) {',
        '          settled = true;',
        '          resolve(response);',
        '        }',
        '      },',
        '      function (err) {',
        '        clearTimeout(timer);',
        '        if (!settled) {',
        '          settled = true;',
        '          reject(err);',
        '        }',
        '      }',
        '    );',
        '  });',
        '}',
        '',
        "self.addEventListener('install', function (event) {",
        '  event.waitUntil(',
        '    caches',
        '      .open(CACHE_NAME)',
        '      .then(function (cache) {',
        '        return Promise.all(',
        '          PRECACHE_URLS.map(function (url) {',
        '            return fetchFresh(url).then(function (response) {',
        '              if (!response || !response.ok) {',
        "                throw new Error('Precache failed: ' + url);",
        '              }',
        '              return cache.put(url, response);',
        '            });',
        '          })',
        '        );',
        '      })',
        '      .then(function () {',
        '        return self.skipWaiting();',
        '      })',
        '  );',
        '});',
        '',
        "self.addEventListener('activate', function (event) {",
        '  event.waitUntil(',
        '    caches',
        '      .keys()',
        '      .then(function (keys) {',
        '        return Promise.all(',
        '          keys.map(function (key) {',
        '            if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {',
        '              return caches.delete(key);',
        '            }',
        '            return Promise.resolve();',
        '          })',
        '        );',
        '      })',
        '      .then(function () {',
        '        return self.clients.claim();',
        '      })',
        '  );',
        '});',
        '',
        "self.addEventListener('fetch', function (event) {",
        '  var request = event.request;',
        "  if (request.method !== 'GET') return;",
        '',
        '  var url = new URL(request.url);',
        '  if (url.origin !== self.location.origin) return;',
        "  if (url.pathname === '/sw.js' || url.pathname.indexOf('/api/') === 0) return;",
        '',
        '  // Navigation requests: network-first (with 3s timeout), fallback to cached /index.html',
        "  if (request.mode === 'navigate') {",
        '    event.respondWith(',
        '      networkWithTimeout(request, NAV_TIMEOUT_MS)',
        '        .then(function (response) {',
        "          if (response && response.ok && response.type === 'basic') {",
        '            var copy = response.clone();',
        '            caches.open(CACHE_NAME).then(function (cache) {',
        "              cache.put('/index.html', copy);",
        '            });',
        '            return response;',
        '          }',
        "          return caches.match('/index.html').then(function (cached) {",
        '            return cached || response;',
        '          });',
        '        })',
        '        .catch(function () {',
        "          return caches.match('/index.html');",
        '        })',
        '    );',
        '    return;',
        '  }',
        '',
        '  // Tenant config.json: network-first (with 3s timeout), fallback to cached config when offline',
        "  if (url.pathname.indexOf('/tenants/') === 0 && url.pathname.slice(-12) === '/config.json') {",
        '    event.respondWith(',
        '      networkWithTimeout(request, NAV_TIMEOUT_MS)',
        '        .then(function (response) {',
        "          if (response && response.ok && response.type === 'basic') {",
        '            var copy = response.clone();',
        '            caches.open(CACHE_NAME).then(function (cache) {',
        '              cache.put(url.pathname, copy);',
        '            });',
        '          }',
        '          return response;',
        '        })',
        '        .catch(function () {',
        '          return caches.match(url.pathname);',
        '        })',
        '    );',
        '    return;',
        '  }',
        '',
        '  // Static assets, tenant logos & slides: cache-first, fallback to network and cache per tenant',
        '  event.respondWith(',
        '    caches.match(url.pathname).then(function (cached) {',
        '      if (cached) return cached;',
        '      return fetch(request).then(function (response) {',
        "        if (response && response.ok && response.type === 'basic') {",
        '          var copy = response.clone();',
        '          caches.open(CACHE_NAME).then(function (cache) {',
        '            cache.put(url.pathname, copy);',
        '          });',
        '        }',
        '        return response;',
        '      });',
        '    })',
        '  );',
        '});',
        '',
      ].join('\n');

      fs.writeFileSync(path.join(outDir, 'sw.js'), swSource, 'utf-8');
    },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), offlineServiceWorkerPlugin()],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
