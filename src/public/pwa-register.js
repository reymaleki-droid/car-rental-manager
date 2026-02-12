/**
 * RentOS PWA Registration & Install Prompt
 * 
 * Loaded in footer.ejs on every authenticated page.
 * Handles:
 * - Service worker registration & update lifecycle
 * - beforeinstallprompt (Android/Desktop)
 * - iOS "Add to Home Screen" instruction banner
 * - SW update notification with auto-reload
 */
(function() {
  'use strict';

  // ─── Feature detection ──────────────────────────────────────────────────────
  if (!('serviceWorker' in navigator)) {
    console.log('[PWA] Service Workers not supported');
    return;
  }

  // ─── Service Worker Registration ────────────────────────────────────────────
  let registration = null;
  let refreshing = false;

  navigator.serviceWorker.register('/sw.js', { scope: '/' })
    .then(function(reg) {
      registration = reg;
      console.log('[PWA] Service Worker registered, scope:', reg.scope);

      // Check for updates on every page load
      reg.update();

      // Listen for new SW waiting
      reg.addEventListener('updatefound', function() {
        const newSW = reg.installing;
        if (!newSW) return;

        newSW.addEventListener('statechange', function() {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            // New SW waiting — show update toast
            showPWAToast('App update available. Refreshing...', 'info');
          }
        });
      });
    })
    .catch(function(err) {
      console.error('[PWA] SW registration failed:', err);
    });

  // Reload page when new SW takes over
  navigator.serviceWorker.addEventListener('controllerchange', function() {
    if (refreshing) return;
    refreshing = true;
    setTimeout(function() { window.location.reload(); }, 1500);
  });

  // ─── Install Prompt (Android / Desktop Chrome & Edge) ───────────────────────
  var deferredPrompt = null;

  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    deferredPrompt = e;
    showInstallButton();
  });

  window.addEventListener('appinstalled', function() {
    deferredPrompt = null;
    hideInstallButton();
    showPWAToast('App installed successfully!', 'success');
  });

  function showInstallButton() {
    var btn = document.getElementById('pwa-install-btn');
    if (btn) {
      btn.classList.remove('hidden');
      btn.addEventListener('click', triggerInstall);
    }
  }

  function hideInstallButton() {
    var btn = document.getElementById('pwa-install-btn');
    if (btn) btn.classList.add('hidden');
  }

  function triggerInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function(result) {
      if (result.outcome === 'accepted') {
        console.log('[PWA] User accepted install');
      }
      deferredPrompt = null;
    });
  }

  // Expose for sidebar install button
  window.pwaTriggerInstall = triggerInstall;

  // ─── iOS "Add to Home Screen" Banner ────────────────────────────────────────
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isInStandaloneMode() {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.navigator.standalone === true;
  }

  if (isIOS() && !isInStandaloneMode()) {
    var dismissCount = parseInt(localStorage.getItem('pwa-ios-dismiss') || '0', 10);
    if (dismissCount < 3) {
      // Show on page load after a brief delay
      setTimeout(function() {
        var banner = document.getElementById('pwa-ios-banner');
        if (banner) {
          banner.classList.remove('hidden');
          var closeBtn = banner.querySelector('[data-pwa-ios-close]');
          if (closeBtn) {
            closeBtn.addEventListener('click', function() {
              banner.classList.add('hidden');
              localStorage.setItem('pwa-ios-dismiss', (dismissCount + 1).toString());
            });
          }
        }
      }, 3000);
    }
  }

  // ─── PWA Toast Helper ──────────────────────────────────────────────────────
  function showPWAToast(message, type) {
    if (typeof showToast === 'function') {
      showToast(message, type);
    } else {
      console.log('[PWA]', message);
    }
  }

})();
