package overlay

// proxyInjectScript keeps the compact map-window chrome and captures the
// current tarkov.dev session ID once. Solo position tracking remains owned by
// tarkov.dev; this script does not open another socket or publish markers.
const proxyInjectScript = `
(function () {
  if (window._tarkovSquadCompanionMapSetup) return;
  window._tarkovSquadCompanionMapSetup = true;

  var style = document.createElement('style');
  style.textContent = '.navigation { display: none !important; } body { padding-top: 0 !important; }';
  (document.head || document.documentElement).appendChild(style);

  (function reportSessionId() {
    var hasConnectionParam = /[?&]connection=/.test(window.location.search);
    if (!hasConnectionParam) {
      var clickPoll = setInterval(function () {
        var label = document.querySelector('.update-label');
        if (!label || !label.textContent || !/Click/i.test(label.textContent)) return;
        var wrapper = label.closest('.id-wrapper') || label.parentElement;
        if (!wrapper) return;
        clearInterval(clickPoll);
        wrapper.click();
      }, 300);
    }

    var sent = false;
    var idPoll = setInterval(function () {
      if (sent) { clearInterval(idPoll); return; }
      var el = document.querySelector('.session-id');
      if (!el) return;
      var id = (el.textContent || '').trim();
      if (!id || id.length < 2 || id.length > 10 || /click|connect/i.test(id)) return;
      sent = true;
      clearInterval(idPoll);
      fetch('/squad-companion/capture-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: id })
      }).catch(function () {});
    }, 500);
  })();

  var mapInstance = null;
  function captureMap(map) {
    if (!mapInstance) mapInstance = map;
  }

  function hookMap() {
    if (!window.L || !window.L.Map) return false;
    window.L.Map.addInitHook(function () { captureMap(this); });
    if (window.map && window.map.getContainer) captureMap(window.map);
    return true;
  }

  if (!hookMap()) {
    var mapPoll = setInterval(function () {
      if (hookMap()) clearInterval(mapPoll);
    }, 100);
  }

  function cookieBannerGone() {
    var el = document.querySelector('.CookieConsent');
    return !el || el.offsetHeight === 0;
  }

  function mapLooksShort() {
    var el = document.getElementById('leaflet-map');
    return !!(el && el.offsetHeight < window.innerHeight - 24);
  }

  function fillMapAfterConsent() {
    window.dispatchEvent(new Event('resize'));
    requestAnimationFrame(function () {
      if (!mapLooksShort()) return;
      var h = window.innerHeight + 'px';
      document.documentElement.style.setProperty('--display-height', h);
      var mapEl = document.getElementById('leaflet-map');
      if (mapEl) mapEl.style.height = h;
      if (mapInstance && mapInstance.invalidateSize) {
        mapInstance.invalidateSize({animate: false});
      }
    });
  }

  function watchCookieBanner() {
    var seen = false;
    var ticks = 0;
    var timer = setInterval(function () {
      ticks++;
      if (!cookieBannerGone()) { seen = true; return; }
      if (seen) {
        clearInterval(timer);
        fillMapAfterConsent();
        fetch('/squad-companion/accept-cookies', {
          method: 'POST',
          headers: { 'X-Squad-Companion-Accept-Cookies': '1' }
        }).catch(function () {});
        return;
      }
      if (ticks >= 10) {
        clearInterval(timer);
        if (mapLooksShort()) fillMapAfterConsent();
      }
    }, 300);
  }
  watchCookieBanner();
})();
`
