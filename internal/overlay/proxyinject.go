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

  var mapInstance = window.__tarkovSquadCompanionLeafletMap || null;
  function captureMap(map) {
    if (map && mapInstance !== map) {
      mapInstance = map;
      window.__tarkovSquadCompanionLeafletMap = map;
      map.on('moveend zoomend', scheduleViewportSave);
    }
  }

  if (mapInstance) captureMap(mapInstance);
  document.addEventListener('sc-leaflet-map-ready', function () {
    captureMap(window.__tarkovSquadCompanionLeafletMap);
  });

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

  // Map preferences are owned by the companion process. The proxy page only
  // adapts tarkov.dev's controls and sends user changes across postMessage.
  var preferenceSource = 'tarkov-squad-companion';
  var parentOrigin = '';
  try { parentOrigin = new URL(document.referrer).origin; } catch (_) {}
  var activeMapName = '';
  var activePreferences = null;
  var searchTimer = 0;
  var viewportTimer = 0;
  var filterTimer = 0;
  var syncingPreferences = false;

  function reportMapTextFocus() {
    var active = document.activeElement;
    var focused = !!(active && active.matches && active.matches('input:not([type="range"]), textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]'));
    window.parent.postMessage({ source: preferenceSource, type: 'map-text-focus', focused: focused }, parentOrigin || '*');
  }
  document.addEventListener('focusin', reportMapTextFocus, true);
  document.addEventListener('focusout', function () { setTimeout(reportMapTextFocus, 0); }, true);
  reportMapTextFocus();

  function currentMapName() {
    var match = window.location.pathname.match(/^\/map\/([a-z0-9_-]+)\/?$/i);
    return match ? match[1].toLowerCase() : '';
  }

  function arraysMatch(a, b) {
    a = Array.isArray(a) ? a.slice().sort() : [];
    b = Array.isArray(b) ? b.slice().sort() : [];
    return a.length === b.length && a.every(function (v, i) { return v === b[i]; });
  }

  function readProviderFilters() {
    try {
      var settings = JSON.parse(localStorage.getItem('savedMapSettings') || '{}');
      return {
        hiddenGroups: Array.isArray(settings.hiddenGroups) ? settings.hiddenGroups : [],
        hiddenLayers: Array.isArray(settings.hiddenLayers) ? settings.hiddenLayers : [],
        hiddenTasks: Array.isArray(settings.hiddenTasks) ? settings.hiddenTasks : [],
        collapsedGroups: Array.isArray(settings.collapsedGroups) ? settings.collapsedGroups : [],
        hasFilterFlags: true,
        showOnlyActiveTasks: settings.showOnlyActiveTasks === true,
        alwaysShowSnipers: settings.alwaysShowSnipers !== false,
        alwaysShowExtracts: settings.alwaysShowExtracts === true,
        alwaysShowHazardBounds: settings.alwaysShowHazardBounds === true
      };
    } catch (_) {
      return { hiddenGroups: [], hiddenLayers: [], hiddenTasks: [], collapsedGroups: [], hasFilterFlags: true,
        showOnlyActiveTasks: false, alwaysShowSnipers: true, alwaysShowExtracts: false, alwaysShowHazardBounds: false };
    }
  }

  function filtersMatch(a, b) {
    return arraysMatch(a.hiddenGroups, b.hiddenGroups) &&
      arraysMatch(a.hiddenLayers, b.hiddenLayers) &&
      arraysMatch(a.hiddenTasks, b.hiddenTasks) &&
      arraysMatch(a.collapsedGroups, b.collapsedGroups) &&
      a.showOnlyActiveTasks === b.showOnlyActiveTasks &&
      a.alwaysShowSnipers === b.alwaysShowSnipers &&
      a.alwaysShowExtracts === b.alwaysShowExtracts &&
      a.alwaysShowHazardBounds === b.alwaysShowHazardBounds;
  }

  function applySearch(query) {
    var input = document.querySelector('.maps-search-wrapper-search-bar');
    if (!input) return false;
    var value = typeof query === 'string' ? query.slice(0, 256) : '';
    if (input.value !== value) {
      var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }

  function applyViewport(viewport) {
    if (!mapInstance || !viewport || !Number.isFinite(viewport.lat) ||
        !Number.isFinite(viewport.lng) || !Number.isFinite(viewport.zoom)) return false;
    mapInstance.setView([viewport.lat, viewport.lng], viewport.zoom, { animate: false });
    return true;
  }

  function scheduleFilterSave() {
    if (syncingPreferences || !activeMapName) return;
    clearTimeout(filterTimer);
    filterTimer = setTimeout(function () {
      window.parent.postMessage({
        source: preferenceSource,
        type: 'map-filters-changed',
        mapName: activeMapName,
        filters: readProviderFilters()
      }, parentOrigin);
    }, 120);
  }

  function scheduleSearchSave() {
    if (syncingPreferences) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      var input = document.querySelector('.maps-search-wrapper-search-bar');
      if (!input) return;
      window.parent.postMessage({
        source: preferenceSource, type: 'map-search-changed', query: input.value.slice(0, 256)
      }, parentOrigin);
    }, 350);
  }

  function scheduleViewportSave() {
    if (syncingPreferences || !mapInstance || !activeMapName) return;
    var routeMap = currentMapName();
    if (routeMap && routeMap !== activeMapName) {
      activeMapName = '';
      window.parent.postMessage({ source: preferenceSource, type: 'map-changed', mapName: routeMap }, parentOrigin);
      return;
    }
    clearTimeout(viewportTimer);
    viewportTimer = setTimeout(function () {
      if (!mapInstance) return;
      var center = mapInstance.getCenter();
      window.parent.postMessage({
        source: preferenceSource,
        type: 'map-viewport-changed',
        mapName: activeMapName,
        viewport: { lat: center.lat, lng: center.lng, zoom: mapInstance.getZoom() }
      }, parentOrigin);
    }, 700);
  }

  function handlePreferenceRestore(message) {
    var mapName = currentMapName();
    if (!mapName || message.mapName !== mapName) return;
    activeMapName = mapName;
    activePreferences = message.preferences || {};
    var byMap = activePreferences.filtersByMap || {};
    var hasMapFilters = Object.prototype.hasOwnProperty.call(byMap, mapName);
    var filtersConfigured = hasMapFilters || activePreferences.hasGlobalFilters === true;
    var wanted = hasMapFilters ? byMap[mapName] : (activePreferences.globalFilters || {});
    var current = readProviderFilters();
    var normalized = {
      hiddenGroups: Array.isArray(wanted.hiddenGroups) ? wanted.hiddenGroups : [],
      hiddenLayers: Array.isArray(wanted.hiddenLayers) ? wanted.hiddenLayers : [],
      hiddenTasks: Array.isArray(wanted.hiddenTasks) ? wanted.hiddenTasks : [],
      collapsedGroups: Array.isArray(wanted.collapsedGroups) ? wanted.collapsedGroups : [],
      showOnlyActiveTasks: wanted.hasFilterFlags ? wanted.showOnlyActiveTasks === true : false,
      alwaysShowSnipers: wanted.hasFilterFlags ? wanted.alwaysShowSnipers === true : true,
      alwaysShowExtracts: wanted.hasFilterFlags ? wanted.alwaysShowExtracts === true : false,
      alwaysShowHazardBounds: wanted.hasFilterFlags ? wanted.alwaysShowHazardBounds === true : false
    };

    if (!filtersConfigured) {
      // Preserve and adopt pre-existing tarkov.dev choices on the first run.
      window.parent.postMessage({
        source: preferenceSource, type: 'map-filters-defaults-imported', mapName: mapName, filters: current
      }, parentOrigin);
    } else if (!filtersMatch(current, normalized)) {
      try {
        var settings = JSON.parse(localStorage.getItem('savedMapSettings') || '{}');
        settings.hiddenGroups = normalized.hiddenGroups;
        settings.hiddenLayers = normalized.hiddenLayers;
        settings.hiddenTasks = normalized.hiddenTasks;
        settings.collapsedGroups = normalized.collapsedGroups;
        settings.showOnlyActiveTasks = normalized.showOnlyActiveTasks;
        settings.alwaysShowSnipers = normalized.alwaysShowSnipers;
        settings.alwaysShowExtracts = normalized.alwaysShowExtracts;
        settings.alwaysShowHazardBounds = normalized.alwaysShowHazardBounds;
        syncingPreferences = true;
        localStorage.setItem('savedMapSettings', JSON.stringify(settings));
        // tarkov.dev reads this key while constructing Leaflet controls. Reload
        // once so its own renderer applies our saved state through its contract.
        window.location.reload();
        return;
      } catch (error) {
        console.error('Could not restore companion map filters:', error);
      }
    }

    var query = typeof activePreferences.lastSearch === 'string' ? activePreferences.lastSearch : '';
    var tries = 0;
    var applyWhenReady = setInterval(function () {
      tries++;
      var searchReady = applySearch(query);
      var viewport = (activePreferences.viewports || {})[mapName];
      var viewportReady = !viewport || applyViewport(viewport);
      if ((searchReady && viewportReady) || tries >= 100) {
        clearInterval(applyWhenReady);
        syncingPreferences = false;
        window.parent.postMessage({ source: preferenceSource, type: 'map-preferences-ready', mapName: mapName }, parentOrigin);
        scheduleViewportSave();
      }
    }, 100);
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    if (!parentOrigin) parentOrigin = event.origin;
    if (event.origin !== parentOrigin) return;
    var message = event.data;
    if (!message || message.source !== preferenceSource) return;
    if (message.type === 'reset-map-view') {
      syncingPreferences = true;
      window.location.reload();
      return;
    }
    if (message.type !== 'restore-map-preferences') return;
    handlePreferenceRestore(message);
  });

  document.addEventListener('change', function (event) {
    if (event.target && event.target.matches('input[type="checkbox"]')) scheduleFilterSave();
  }, true);
  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest ? event.target.closest('.leaflet-control-layers') : null;
    if (!target) return;
    if (event.target.matches('input[type="checkbox"]') ||
        (event.target.closest('button') && /^(all|none)$/i.test(event.target.closest('button').textContent.trim()))) {
      scheduleFilterSave();
    }
  }, true);
  document.addEventListener('input', function (event) {
    if (event.target && event.target.matches('.maps-search-wrapper-search-bar')) scheduleSearchSave();
  }, true);

  function flushMapPreferences() {
    if (!activeMapName || syncingPreferences) return;
    clearTimeout(filterTimer);
    clearTimeout(searchTimer);
    clearTimeout(viewportTimer);
    window.parent.postMessage({
      source: preferenceSource, type: 'map-filters-changed', mapName: activeMapName, filters: readProviderFilters()
    }, parentOrigin);
    var search = document.querySelector('.maps-search-wrapper-search-bar');
    if (search) window.parent.postMessage({
      source: preferenceSource, type: 'map-search-changed', query: search.value.slice(0, 256)
    }, parentOrigin);
    if (mapInstance) {
      var center = mapInstance.getCenter();
      window.parent.postMessage({
        source: preferenceSource,
        type: 'map-viewport-changed',
        mapName: activeMapName,
        viewport: { lat: center.lat, lng: center.lng, zoom: mapInstance.getZoom() }
      }, parentOrigin);
    }
  }
  window.addEventListener('pagehide', flushMapPreferences);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushMapPreferences();
  });

  // The map can change without replacing the outer Wails window.
  var observedMap = currentMapName();
  function checkMapRoute() {
    var nextMap = currentMapName();
    if (nextMap && nextMap !== observedMap) {
      observedMap = nextMap;
      activeMapName = '';
      window.parent.postMessage({ source: preferenceSource, type: 'map-changed', mapName: nextMap }, parentOrigin);
    }
  }
  var originalPushState = history.pushState;
  history.pushState = function () {
    var result = originalPushState.apply(this, arguments);
    setTimeout(checkMapRoute, 0);
    return result;
  };
  var originalReplaceState = history.replaceState;
  history.replaceState = function () {
    var result = originalReplaceState.apply(this, arguments);
    setTimeout(checkMapRoute, 0);
    return result;
  };
  window.addEventListener('popstate', checkMapRoute);
  setInterval(function () {
    checkMapRoute();
  }, 500);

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

// proxyPreloadScript runs before tarkov.dev's bundled scripts so the Leaflet
// instance can be observed when it is created. It never changes Leaflet APIs
// or the provider's filter behavior.
const proxyPreloadScript = `
(function () {
  var installed = false;
  function hook(value) {
    if (installed || !value || !value.Map || !value.Map.addInitHook) return;
    installed = true;
    value.Map.addInitHook(function () {
      if (!window.__tarkovSquadCompanionLeafletMap) {
        window.__tarkovSquadCompanionLeafletMap = this;
        document.dispatchEvent(new Event('sc-leaflet-map-ready'));
      }
    });
  }
  try {
    var descriptor = Object.getOwnPropertyDescriptor(window, 'L');
    if (!descriptor || descriptor.configurable) {
      var current = window.L;
      Object.defineProperty(window, 'L', {
        configurable: true,
        enumerable: true,
        get: function () { return current; },
        set: function (value) { current = value; hook(value); }
      });
      hook(current);
    } else {
      hook(window.L);
    }
  } catch (_) { hook(window.L); }
})();
`
