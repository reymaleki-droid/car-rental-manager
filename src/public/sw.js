/**
 * RentOS PWA Service Worker
 * 
 * Architecture:
 * - Workbox for caching strategies (CDN import)
 * - Custom offline write queue for form POST interception
 * - Background Sync for replay on reconnect (Android/Chrome)
 * - BroadcastChannel for SW ↔ page communication
 * 
 * Cache versioning: bump CACHE_VERSION on breaking changes.
 * Old caches are pruned in the activate event.
 */

// ─── Workbox CDN Import ───────────────────────────────────────────────────────
importScripts('https://storage.googleapis.com/workbox-cdn/releases/7.0.0/workbox-sw.js');

workbox.setConfig({ debug: false });

const { registerRoute, setCatchHandler, setDefaultHandler } = workbox.routing;
const { NetworkFirst, CacheFirst, StaleWhileRevalidate, NetworkOnly } = workbox.strategies;
const { ExpirationPlugin } = workbox.expiration;
const { CacheableResponsePlugin } = workbox.cacheableResponse;
const { precacheAndRoute } = workbox.precaching;
const { BackgroundSyncPlugin } = workbox.backgroundSync;

// ─── Version & Cache Names ────────────────────────────────────────────────────
const CACHE_VERSION = 'v1';
const CACHE_NAMES = {
  html:    `pwa-html-${CACHE_VERSION}`,
  static:  `pwa-static-${CACHE_VERSION}`,
  cdn:     `pwa-cdn-${CACHE_VERSION}`,
  fonts:   `pwa-fonts-${CACHE_VERSION}`,
  api:     `pwa-api-${CACHE_VERSION}`,
  offline: `pwa-offline-${CACHE_VERSION}`,
};

// BroadcastChannel for communicating with pages
const broadcast = new BroadcastChannel('pwa-channel');

// ─── Precache offline fallback ────────────────────────────────────────────────
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAMES.offline)
      .then(cache => cache.addAll([OFFLINE_URL]))
      .then(() => self.skipWaiting())
  );
});

// ─── Activate: clean old caches, claim clients ───────────────────────────────
self.addEventListener('activate', (event) => {
  const currentCaches = new Set(Object.values(CACHE_NAMES));
  event.waitUntil(
    caches.keys().then(names =>
      Promise.all(
        names
          .filter(name => name.startsWith('pwa-') && !currentCaches.has(name))
          .map(name => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      )
    ).then(() => self.clients.claim())
  );
});

// ─── Routing Rules ────────────────────────────────────────────────────────────

// 1. Login & logout: always network-only (auth must hit server)
registerRoute(
  ({ url }) => url.pathname === '/login' || url.pathname === '/logout',
  new NetworkOnly()
);

// 2. Service worker itself: never cache (handled by server Cache-Control)
registerRoute(
  ({ url }) => url.pathname === '/sw.js',
  new NetworkOnly()
);

// 3. Manifest: network-first, short cache
registerRoute(
  ({ url }) => url.pathname === '/manifest.json',
  new NetworkFirst({ cacheName: CACHE_NAMES.static, networkTimeoutSeconds: 5 })
);

// 4. Static CSS (/style.css) + icons
registerRoute(
  ({ url }) => url.pathname === '/style.css' ||
               url.pathname.startsWith('/icons/'),
  new CacheFirst({
    cacheName: CACHE_NAMES.static,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxAgeSeconds: 30 * 24 * 60 * 60 }), // 30 days
    ],
  })
);

// 5. TailwindCSS CDN
registerRoute(
  ({ url }) => url.hostname === 'cdn.tailwindcss.com',
  new StaleWhileRevalidate({
    cacheName: CACHE_NAMES.cdn,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxAgeSeconds: 7 * 24 * 60 * 60 }), // 7 days
    ],
  })
);

// 6. Google Fonts CSS
registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com',
  new StaleWhileRevalidate({
    cacheName: CACHE_NAMES.cdn,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxAgeSeconds: 30 * 24 * 60 * 60 }),
    ],
  })
);

// 7. Google Fonts files (woff2)
registerRoute(
  ({ url }) => url.hostname === 'fonts.gstatic.com',
  new CacheFirst({
    cacheName: CACHE_NAMES.fonts,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxAgeSeconds: 365 * 24 * 60 * 60, maxEntries: 30 }),
    ],
  })
);

// 8. Internal API GETs (rate calc, booking checks, toll edit)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    (url.pathname.startsWith('/api/') || url.pathname.match(/\/tolls\/\d+\/edit/)),
  new NetworkFirst({
    cacheName: CACHE_NAMES.api,
    networkTimeoutSeconds: 5,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxAgeSeconds: 60 * 60, maxEntries: 100 }), // 1 hour
    ],
  })
);

// 9. Uploaded content
registerRoute(
  ({ url }) => url.pathname.startsWith('/uploads/'),
  new CacheFirst({
    cacheName: CACHE_NAMES.static,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxAgeSeconds: 7 * 24 * 60 * 60, maxEntries: 200 }),
    ],
  })
);

// ─── POST Interception (Offline Write Queue) ─────────────────────────────────

// Map URL patterns to entity types for user-friendly descriptions
function classifyPostRequest(url) {
  const p = url.pathname;
  if (p.includes('/bookings') || p.includes('/booking')) return 'booking';
  if (p.includes('/customers')) return 'customer';
  if (p.includes('/cars')) return 'car';
  if (p.includes('/inspections')) return 'inspection';
  if (p.includes('/maintenance')) return 'maintenance';
  if (p.includes('/fines')) return 'fine';
  if (p.includes('/tolls')) return 'toll';
  if (p.includes('/internal-uses')) return 'internal-use';
  if (p.includes('/branches')) return 'branch';
  if (p.includes('/rates')) return 'rate';
  return 'record';
}

// Derive redirect target from POST URL (simulate PRG)
function getRedirectTarget(url) {
  const p = url.pathname;
  // /entity/add or /entity/new → /entity (list page)
  // /entity/:id/edit → /entity/:id or /entity
  // /entity/:id/status → /booking/:id (detail)
  // /entity/:id/delete → /entity (list)
  if (p.match(/\/booking\/\d+\/(status|damage|generate-contract|sign-contract)/)) {
    return p.replace(/\/(status|damage|generate-contract|sign-contract)$/, '');
  }
  if (p.match(/\/\w+\/\d+\/delete/)) {
    return '/' + p.split('/')[1];
  }
  if (p.match(/\/\w+\/\d+\/edit/)) {
    return '/' + p.split('/')[1];
  }
  if (p.match(/\/\w+\/add$/) || p.match(/\/\w+\/new$/)) {
    return '/' + p.split('/')[1];
  }
  // Default: go to the first path segment
  const base = '/' + p.split('/').filter(Boolean)[0];
  return base || '/dashboard';
}

// Open (or create) IndexedDB for the sync queue
function openSyncDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('pwa-sync-queue', 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('pending-requests')) {
        const store = db.createObjectStore('pending-requests', { keyPath: 'id', autoIncrement: true });
        store.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains('sync-log')) {
        db.createObjectStore('sync-log', { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Save a failed POST request to IndexedDB
async function queueRequest(request, url) {
  try {
    const body = await request.text();
    const db = await openSyncDB();
    const entityType = classifyPostRequest(url);

    // Extract a human-readable description from form body
    const params = new URLSearchParams(body);
    let description = entityType;
    if (params.get('full_name')) description = `${entityType}: ${params.get('full_name')}`;
    else if (params.get('brand') && params.get('model')) description = `${entityType}: ${params.get('brand')} ${params.get('model')}`;
    else if (params.get('plate_number')) description = `${entityType}: ${params.get('plate_number')}`;
    else if (params.get('purpose')) description = `${entityType}: ${params.get('purpose')}`;

    const entry = {
      url: url.href,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body,
      timestamp: Date.now(),
      entityType: entityType,
      description: description,
      status: 'pending',
      retryCount: 0,
      lastError: null,
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction('pending-requests', 'readwrite');
      tx.objectStore('pending-requests').add(entry);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });

    db.close();

    // Register for Background Sync (Chrome/Android)
    if (self.registration.sync) {
      await self.registration.sync.register('pwa-sync-queue');
    }

    // Notify page about new queued item
    broadcast.postMessage({ type: 'queued', entityType, description });

    return true;
  } catch (err) {
    console.error('[SW] Failed to queue request:', err);
    return false;
  }
}

// Intercept POST requests
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only intercept same-origin POST requests, excluding auth routes
  if (request.method !== 'POST') return; // Let GET requests fall through to Workbox
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/login' || url.pathname === '/api/login' || url.pathname === '/api/v1/auth/login') return;

  event.respondWith(
    fetch(request.clone()).catch(async (error) => {
      // Network failed — queue the request for later
      console.log('[SW] POST failed, queuing for sync:', url.pathname);
      const queued = await queueRequest(request, url);

      if (queued) {
        // Return a synthetic redirect to the cached list page
        const redirectTarget = getRedirectTarget(url);
        const redirectUrl = new URL(redirectTarget, self.location.origin);
        redirectUrl.searchParams.set('pwa_queued', '1');

        // Try to serve the cached version of the redirect target
        const cachedResponse = await caches.match(redirectUrl.pathname);
        if (cachedResponse) {
          // Inject queued notification into the cached page
          const html = await cachedResponse.text();
          const modifiedHtml = html.replace(
            '</body>',
            `<script>
              if (typeof showToast === 'function') {
                setTimeout(function() { showToast('Saved offline — will sync when connected', 'info'); }, 300);
              }
            </script></body>`
          );
          return new Response(modifiedHtml, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }

        // No cached page available — show offline page
        const offlineCache = await caches.open(CACHE_NAMES.offline);
        const offlinePage = await offlineCache.match(OFFLINE_URL);
        return offlinePage || new Response('Offline — your changes have been saved and will sync later.', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        });
      }

      // Queuing failed — return error
      return new Response('Network error. Could not save data offline.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain' },
      });
    })
  );
});

// ─── HTML Pages (GET navigation) — NetworkFirst with stale banner injection ──

// This must come AFTER the POST handler but acts as the default for GET navigations
registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    url.pathname !== '/login' &&
    url.pathname !== '/logout',
  new NetworkFirst({
    cacheName: CACHE_NAMES.html,
    networkTimeoutSeconds: 30,
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 7 * 24 * 60 * 60 }),
      {
        // Tag cached responses with a timestamp for stale detection
        cacheWillUpdate: async ({ response }) => {
          if (!response || !response.ok) return response;
          const headers = new Headers(response.headers);
          headers.set('x-sw-cached-at', Date.now().toString());
          return new Response(await response.blob(), {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        },
        // When serving from cache, inject stale data banner
        cachedResponseWillBeUsed: async ({ cachedResponse, request, event }) => {
          if (!cachedResponse) return cachedResponse;

          const cachedAt = cachedResponse.headers.get('x-sw-cached-at');
          if (!cachedAt) return cachedResponse;

          const ageMs = Date.now() - parseInt(cachedAt, 10);
          const ageMinutes = Math.round(ageMs / 60000);
          let ageText;
          if (ageMinutes < 1) ageText = 'just now';
          else if (ageMinutes < 60) ageText = ageMinutes + ' min ago';
          else if (ageMinutes < 1440) ageText = Math.round(ageMinutes / 60) + 'h ago';
          else ageText = Math.round(ageMinutes / 1440) + 'd ago';

          try {
            const html = await cachedResponse.text();
            const banner = `<div id="pwa-stale-banner" style="position:fixed;top:0;left:0;right:0;z-index:9999;background:#fef3cd;color:#856404;text-align:center;padding:8px 16px;font-size:13px;font-family:Inter,system-ui,sans-serif;border-bottom:1px solid #ffc107;display:flex;align-items:center;justify-content:center;gap:8px;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <span>Viewing cached data from ${ageText}</span>
              <button onclick="location.reload()" style="margin-left:8px;background:#856404;color:#fff;border:none;padding:3px 10px;border-radius:4px;font-size:12px;cursor:pointer">Refresh</button>
              <button onclick="this.parentElement.remove()" style="margin-left:4px;background:none;border:none;color:#856404;cursor:pointer;font-size:16px;line-height:1">&times;</button>
            </div>`;
            const modified = html.replace(/<body([^>]*)>/, `<body$1>${banner}`);
            return new Response(modified, {
              status: cachedResponse.status,
              statusText: cachedResponse.statusText,
              headers: cachedResponse.headers,
            });
          } catch (e) {
            return cachedResponse;
          }
        },
      },
    ],
  })
);

// ─── Offline Fallback ─────────────────────────────────────────────────────────
setCatchHandler(async ({ event }) => {
  if (event.request.mode === 'navigate') {
    const cache = await caches.open(CACHE_NAMES.offline);
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
  return Response.error();
});

// ─── Background Sync Handler ─────────────────────────────────────────────────
self.addEventListener('sync', (event) => {
  if (event.tag === 'pwa-sync-queue') {
    event.waitUntil(replayQueue());
  }
});

async function replayQueue() {
  let db;
  try {
    db = await openSyncDB();
  } catch (e) {
    console.error('[SW] Cannot open sync DB:', e);
    return;
  }

  // Get all pending requests
  const pending = await new Promise((resolve, reject) => {
    const tx = db.transaction('pending-requests', 'readonly');
    const store = tx.objectStore('pending-requests');
    const idx = store.index('status');
    const req = idx.getAll('pending');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  if (!pending || pending.length === 0) {
    db.close();
    return;
  }

  console.log(`[SW] Replaying ${pending.length} queued requests`);
  let successCount = 0;
  let failCount = 0;
  let authFailed = false;

  for (const item of pending) {
    if (authFailed) break;

    try {
      // Mark as syncing
      await updateItemStatus(db, item.id, 'syncing');

      const response = await fetch(item.url, {
        method: item.method,
        headers: item.headers,
        body: item.body,
        credentials: 'include',
        redirect: 'follow',
      });

      if (response.ok || response.redirected || response.status === 302 || response.status === 301) {
        // Success — mark completed
        await updateItemStatus(db, item.id, 'completed');
        await logSync(db, item.id, 'sync-success', `HTTP ${response.status}`);
        successCount++;
      } else if (response.status === 401 || response.status === 403) {
        // Auth expired — pause entire queue
        await updateItemStatus(db, item.id, 'pending'); // revert to pending
        authFailed = true;
        broadcast.postMessage({ type: 'auth-expired' });
      } else if (response.status >= 400 && response.status < 500) {
        // Client error — retry up to 3 times, then fail
        item.retryCount = (item.retryCount || 0) + 1;
        if (item.retryCount >= 3) {
          await updateItemStatus(db, item.id, 'failed', `HTTP ${response.status} after 3 retries`);
          await logSync(db, item.id, 'sync-fail', `HTTP ${response.status}`);
          failCount++;
        } else {
          await updateItemRetry(db, item.id, item.retryCount, `HTTP ${response.status}`);
          throw new Error(`Retryable error: ${response.status}`); // Trigger BG Sync retry
        }
      } else {
        // Server error — throw to trigger retry
        await updateItemStatus(db, item.id, 'pending');
        throw new Error(`Server error: ${response.status}`);
      }
    } catch (error) {
      if (error.message && error.message.startsWith('Retryable')) throw error;
      if (error.message && error.message.startsWith('Server')) throw error;

      // Network error — throw to trigger retry
      await updateItemStatus(db, item.id, 'pending');
      throw error;
    }
  }

  db.close();

  // Notify page about sync results
  if (successCount > 0 || failCount > 0) {
    broadcast.postMessage({
      type: 'sync-complete',
      success: successCount,
      failed: failCount,
    });
  }

  if (authFailed) {
    throw new Error('Auth expired, retry later');
  }
}

// Helper: update item status in IndexedDB
function updateItemStatus(db, id, status, error) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pending-requests', 'readwrite');
    const store = tx.objectStore('pending-requests');
    const req = store.get(id);
    req.onsuccess = () => {
      const item = req.result;
      if (item) {
        item.status = status;
        if (error) item.lastError = error;
        store.put(item);
      }
      tx.oncomplete = resolve;
    };
    tx.onerror = () => reject(tx.error);
  });
}

// Helper: update retry count
function updateItemRetry(db, id, retryCount, error) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pending-requests', 'readwrite');
    const store = tx.objectStore('pending-requests');
    const req = store.get(id);
    req.onsuccess = () => {
      const item = req.result;
      if (item) {
        item.retryCount = retryCount;
        item.lastError = error;
        item.status = 'pending';
        store.put(item);
      }
      tx.oncomplete = resolve;
    };
    tx.onerror = () => reject(tx.error);
  });
}

// Helper: log sync event
function logSync(db, requestId, action, details) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('sync-log', 'readwrite');
    tx.objectStore('sync-log').add({
      requestId,
      timestamp: Date.now(),
      action,
      details,
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

// ─── Listen for cache-clear messages (logout) ─────────────────────────────────
broadcast.addEventListener('message', async (event) => {
  if (event.data && event.data.type === 'clear-all') {
    console.log('[SW] Clearing all caches and sync queue');
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames.filter(n => n.startsWith('pwa-')).map(n => caches.delete(n)));
    try {
      const dbs = await indexedDB.databases();
      for (const db of dbs) {
        if (db.name === 'pwa-sync-queue') indexedDB.deleteDatabase(db.name);
      }
    } catch (e) { /* indexedDB.databases() not supported in all browsers */ }
  }
});

// ─── Periodic cleanup: expire old queued items (>24h) ─────────────────────────
async function cleanupExpiredItems() {
  try {
    const db = await openSyncDB();
    const cutoff = Date.now() - (24 * 60 * 60 * 1000);
    const tx = db.transaction('pending-requests', 'readwrite');
    const store = tx.objectStore('pending-requests');
    const all = await new Promise(resolve => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
    });

    for (const item of all) {
      if (item.status === 'pending' && item.timestamp < cutoff) {
        item.status = 'expired';
        store.put(item);
      }
      // Clean up completed/failed/expired items older than 7 days
      if (['completed', 'failed', 'expired'].includes(item.status) && item.timestamp < Date.now() - 7 * 24 * 60 * 60 * 1000) {
        store.delete(item.id);
      }
    }
    db.close();
  } catch (e) { /* silent */ }
}

// Run cleanup on activate and periodically
self.addEventListener('activate', () => { cleanupExpiredItems(); });
