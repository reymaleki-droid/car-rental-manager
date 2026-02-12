/**
 * RentOS PWA Sync Client
 * 
 * Loaded in footer.ejs on every authenticated page.
 * Handles:
 * - Offline detection banner
 * - Pending sync badge count in sidebar
 * - iOS fallback replay (page-context sync when Background Sync unavailable)
 * - BroadcastChannel messages from SW (sync complete, auth expired)
 * - Connectivity heartbeat
 */
(function() {
  'use strict';

  // ─── IndexedDB helper ──────────────────────────────────────────────────────
  function openSyncDB() {
    return new Promise(function(resolve, reject) {
      var req = indexedDB.open('pwa-sync-queue', 1);
      req.onupgradeneeded = function(e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('pending-requests')) {
          var store = db.createObjectStore('pending-requests', { keyPath: 'id', autoIncrement: true });
          store.createIndex('status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains('sync-log')) {
          db.createObjectStore('sync-log', { keyPath: 'id', autoIncrement: true });
        }
      };
      req.onsuccess = function() { resolve(req.result); };
      req.onerror = function() { reject(req.error); };
    });
  }

  function getPendingCount() {
    return openSyncDB().then(function(db) {
      return new Promise(function(resolve) {
        var tx = db.transaction('pending-requests', 'readonly');
        var store = tx.objectStore('pending-requests');
        var idx = store.index('status');
        var req = idx.count('pending');
        req.onsuccess = function() { resolve(req.result); };
        req.onerror = function() { resolve(0); };
        tx.oncomplete = function() { db.close(); };
      });
    }).catch(function() { return 0; });
  }

  function getPendingItems() {
    return openSyncDB().then(function(db) {
      return new Promise(function(resolve) {
        var tx = db.transaction('pending-requests', 'readonly');
        var idx = tx.objectStore('pending-requests').index('status');
        var req = idx.getAll('pending');
        req.onsuccess = function() { resolve(req.result || []); };
        req.onerror = function() { resolve([]); };
        tx.oncomplete = function() { db.close(); };
      });
    }).catch(function() { return []; });
  }

  function updateItemStatus(id, status, error) {
    return openSyncDB().then(function(db) {
      return new Promise(function(resolve) {
        var tx = db.transaction('pending-requests', 'readwrite');
        var store = tx.objectStore('pending-requests');
        var req = store.get(id);
        req.onsuccess = function() {
          var item = req.result;
          if (item) {
            item.status = status;
            if (error) item.lastError = error;
            store.put(item);
          }
        };
        tx.oncomplete = function() { db.close(); resolve(); };
        tx.onerror = function() { db.close(); resolve(); };
      });
    });
  }

  // ─── Offline detection ──────────────────────────────────────────────────────
  var isOnline = navigator.onLine;
  var heartbeatInterval = null;

  function updateOnlineStatus(online) {
    isOnline = online;
    var bar = document.getElementById('pwa-offline-bar');
    if (!bar) return;

    if (online) {
      bar.classList.add('hidden');
      // Trigger sync when coming back online
      tryPageSync();
    } else {
      bar.classList.remove('hidden');
      updateOfflineBarCount();
    }
  }

  window.addEventListener('online', function() { updateOnlineStatus(true); });
  window.addEventListener('offline', function() { updateOnlineStatus(false); });

  // Heartbeat: navigator.onLine is unreliable on mobile
  function startHeartbeat() {
    if (heartbeatInterval) return;
    heartbeatInterval = setInterval(function() {
      if (!navigator.onLine) {
        updateOnlineStatus(false);
        return;
      }
      // Lightweight connectivity check
      fetch('/manifest.json', { method: 'HEAD', cache: 'no-store' })
        .then(function() { updateOnlineStatus(true); })
        .catch(function() { updateOnlineStatus(false); });
    }, 30000); // every 30 seconds
  }

  function updateOfflineBarCount() {
    getPendingCount().then(function(count) {
      var countEl = document.getElementById('pwa-offline-count');
      if (countEl) {
        countEl.textContent = count > 0 ? (' \u2022 ' + count + ' change' + (count !== 1 ? 's' : '') + ' pending') : '';
      }
    });
  }

  // ─── Sidebar sync badge ────────────────────────────────────────────────────
  function updateSyncBadge() {
    getPendingCount().then(function(count) {
      var badge = document.getElementById('pwa-sync-badge');
      if (!badge) return;
      if (count > 0) {
        badge.textContent = count;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }
      // Also update offline bar if visible
      updateOfflineBarCount();
    });
  }

  // ─── BroadcastChannel listener ─────────────────────────────────────────────
  var channel;
  try {
    channel = new BroadcastChannel('pwa-channel');
    channel.addEventListener('message', function(event) {
      var data = event.data;
      if (!data) return;

      switch (data.type) {
        case 'queued':
          updateSyncBadge();
          break;

        case 'sync-complete':
          var msg = data.success + ' change' + (data.success !== 1 ? 's' : '') + ' synced';
          if (data.failed > 0) {
            msg += ', ' + data.failed + ' failed';
          }
          if (typeof showToast === 'function') showToast(msg, data.failed > 0 ? 'error' : 'success');
          updateSyncBadge();
          // Reload to show fresh data
          if (data.success > 0) {
            setTimeout(function() { location.reload(); }, 2000);
          }
          break;

        case 'auth-expired':
          if (typeof showToast === 'function') {
            showToast('Session expired. Please log in to sync pending changes.', 'error');
          }
          break;
      }
    });
  } catch (e) {
    // BroadcastChannel not supported — fallback to polling
  }

  // ─── iOS Fallback: Page-level sync replay ─────────────────────────────────
  // iOS Safari does not support Background Sync API.
  // This runs in the page context on every load + on 'online' events.
  var syncInProgress = false;

  function tryPageSync() {
    if (syncInProgress || !navigator.onLine) return;

    // Check if Background Sync is available — if so, let SW handle it
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then(function(reg) {
        if (reg.sync) {
          // Background Sync available — register and let SW handle
          reg.sync.register('pwa-sync-queue').catch(function() {
            // sync.register failed — fallback to page-level
            doPageSync();
          });
        } else {
          // No Background Sync — do page-level replay
          doPageSync();
        }
      });
    } else {
      doPageSync();
    }
  }

  function doPageSync() {
    if (syncInProgress) return;
    syncInProgress = true;

    getPendingItems().then(function(items) {
      if (items.length === 0) {
        syncInProgress = false;
        return;
      }

      console.log('[PWA Sync] Replaying ' + items.length + ' items from page context');
      var successCount = 0;
      var failCount = 0;

      // Process sequentially
      var chain = Promise.resolve();
      items.forEach(function(item) {
        chain = chain.then(function() {
          return fetch(item.url, {
            method: item.method,
            headers: item.headers,
            body: item.body,
            credentials: 'include',
            redirect: 'follow',
          }).then(function(response) {
            if (response.ok || response.redirected || response.status === 302 || response.status === 301) {
              return updateItemStatus(item.id, 'completed').then(function() { successCount++; });
            } else if (response.status === 401 || response.status === 403) {
              if (typeof showToast === 'function') {
                showToast('Session expired. Please log in to sync.', 'error');
              }
              throw new Error('auth-expired');
            } else {
              item.retryCount = (item.retryCount || 0) + 1;
              if (item.retryCount >= 3) {
                return updateItemStatus(item.id, 'failed', 'HTTP ' + response.status).then(function() { failCount++; });
              }
              // Leave as pending for next attempt
            }
          }).catch(function(err) {
            if (err.message === 'auth-expired') throw err;
            // Network error — stop processing
            console.log('[PWA Sync] Network error during replay:', err.message);
            throw err;
          });
        });
      });

      chain.then(function() {
        if (successCount > 0 || failCount > 0) {
          var msg = successCount + ' change' + (successCount !== 1 ? 's' : '') + ' synced';
          if (failCount > 0) msg += ', ' + failCount + ' failed';
          if (typeof showToast === 'function') showToast(msg, failCount > 0 ? 'error' : 'success');
          updateSyncBadge();
          if (successCount > 0) {
            setTimeout(function() { location.reload(); }, 2000);
          }
        }
      }).catch(function() {
        // Partial failure — update badge
        updateSyncBadge();
      }).finally(function() {
        syncInProgress = false;
      });
    }).catch(function() {
      syncInProgress = false;
    });
  }

  // ─── Initialize on page load ───────────────────────────────────────────────
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  function init() {
    // Set initial offline bar state
    if (!navigator.onLine) {
      var bar = document.getElementById('pwa-offline-bar');
      if (bar) bar.classList.remove('hidden');
    }

    // Update sync badge
    updateSyncBadge();

    // Start heartbeat
    startHeartbeat();

    // Attempt page-level sync on load (for iOS)
    if (navigator.onLine) {
      setTimeout(tryPageSync, 2000);
    }
  }

})();
