(() => {
  'use strict';

  // =========================
  // 1. State & Starter Data
  // =========================
  const DEFAULT_COORDS = [13.7563, 100.5018]; // Bangkok fallback

  const DEFAULT_MUSIC_QUEUE = [
    { id: '4xDzrJKXOOY', title: 'synthwave radio - chill synth / retro beats', artist: 'Lofi Girl' },
    { id: '5qap5aO4i9A', title: 'Chillhop Radio - jazzy & lofi hip hop beats', artist: 'Chillhop Music' },
    { id: 'DWcJFNfaw9c', title: 'Night Drive Synthwave Mix', artist: 'YouTube Music Preset' }
  ];

  const DEFAULT_VIDEO_QUEUE = [
    { id: 'aqz-KE-bpKQ', title: 'Big Buck Bunny (4K Demo)', artist: 'Blender Foundation' },
    { id: 'LXb3EKWsInQ', title: 'COSTA RICA IN 4K 60fps HDR', artist: 'Jacob + Katie Schwarz' }
  ];

  const state = {
    layout: 'split',
    theme: 'dark',
    mapStyle: 'dark',
    mediaMode: 'music', // 'music' | 'video'
    currentPos: null,
    followGps: true,
    ytPlayer: null,
    ytReady: false,
    isPlaying: false,
    currentIndex: 0,
    musicQueue: loadStorage('carplay_music_queue', DEFAULT_MUSIC_QUEUE),
    videoQueue: loadStorage('carplay_video_queue', DEFAULT_VIDEO_QUEUE),
    savedPins: loadStorage('carplay_saved_pins', {
      home: { name: 'บ้าน (ตัวอย่าง - สยาม)', lat: 13.7465, lon: 100.5347 },
      work: { name: 'ที่ทำงาน (ตัวอย่าง - อโศก)', lat: 13.7367, lon: 100.5603 }
    })
  };

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore quota errors
    }
  }

  // =========================
  // 2. Clock & Network Status
  // =========================
  const clockTimeEl = document.getElementById('clock-time');
  const clockDateEl = document.getElementById('clock-date');
  const netBadgeEl = document.getElementById('net-badge');
  const gpsBadgeEl = document.getElementById('gps-badge');
  const gpsTextEl = document.getElementById('gps-text');

  function updateClock() {
    const now = new Date();
    clockTimeEl.textContent = now.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    clockDateEl.textContent = now.toLocaleDateString('th-TH', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  }

  function updateNetworkStatus() {
    if (navigator.onLine) {
      netBadgeEl.className = 'status-pill status-ok';
    } else {
      netBadgeEl.className = 'status-pill status-err';
    }
  }

  updateClock();
  setInterval(updateClock, 1000);
  updateNetworkStatus();
  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);

  // =========================
  // 3. Dock Layout & Theme
  // =========================
  const dockButtons = document.querySelectorAll('.dock-btn[data-layout]');
  dockButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const layout = btn.dataset.layout;
      state.layout = layout;
      document.body.classList.remove('layout-split', 'layout-map', 'layout-media');
      document.body.classList.add(`layout-${layout}`);
      dockButtons.forEach((b) => b.classList.toggle('active', b === btn));
      setTimeout(() => map.invalidateSize(), 120);
    });
  });

  const btnTheme = document.getElementById('btn-theme');
  btnTheme.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.body.classList.toggle('theme-light', state.theme === 'light');
    document.body.classList.toggle('theme-dark', state.theme === 'dark');
    setMapTileStyle(state.theme);
  });

  // Settings Modal
  const settingsModal = document.getElementById('settings-modal');
  document.getElementById('btn-settings').addEventListener('click', () => {
    settingsModal.classList.remove('hidden');
  });
  document.getElementById('btn-close-modal').addEventListener('click', () => {
    settingsModal.classList.add('hidden');
  });
  settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) settingsModal.classList.add('hidden');
  });

  // =========================
  // 4. Leaflet Map & GPS
  // =========================
  const mapEl = document.getElementById('map');
  const gmapEl = document.getElementById('gmap');
  const btnTraffic = document.getElementById('btn-traffic');
  const gmapKeyInput = document.getElementById('gmap-api-key-input');
  const gmapStatusText = document.getElementById('gmap-status-text');
  mapEl.classList.add('map-dark');

  let useGoogleMaps = false;
  let gMap = null;
  let gCarMarker = null;
  let gTrafficLayer = null;
  let gTrafficOn = false;
  let gAutocompleteService = null;
  let gPlacesService = null;
  let gDirectionsService = null;
  let gDirectionsRenderer = null;

  const CARPLAY_GMAP_DARK_STYLE = [
    { elementType: 'geometry', stylers: [{ color: '#141923' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#141923' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8a94a6' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#242c3d' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#33415c' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0c1320' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#162620' }] }
  ];

  const map = L.map('map', {
    zoomControl: false,
    attributionControl: true
  }).setView(DEFAULT_COORDS, 14);

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  function setMapTileStyle(style) {
    state.mapStyle = style;
    mapEl.classList.toggle('map-dark', style === 'dark');
    if (gMap) {
      gMap.setOptions({ styles: style === 'dark' ? CARPLAY_GMAP_DARK_STYLE : null });
    }
  }

  function syncCarMarker(lat, lon) {
    carMarker.setLatLng([lat, lon]);
    if (gCarMarker) {
      gCarMarker.setPosition({ lat, lng: lon });
    }
  }

  function syncMapPan(lat, lon, zoom) {
    map.panTo([lat, lon], { animate: true });
    if (zoom) map.setZoom(zoom);
    if (gMap) {
      gMap.panTo({ lat, lng: lon });
      if (zoom) gMap.setZoom(zoom);
    }
  }

  function loadGoogleMapsEngine(apiKey) {
    if (!apiKey) return;
    if (window.google && window.google.maps && gMap) {
      activateGoogleMapsUI();
      return;
    }
    window.__onGMapLoaded = () => {
      try {
        const center = state.currentPos || DEFAULT_COORDS;
        gMap = new google.maps.Map(gmapEl, {
          center: { lat: center[0], lng: center[1] },
          zoom: 15,
          disableDefaultUI: true,
          styles: state.mapStyle === 'dark' ? CARPLAY_GMAP_DARK_STYLE : null
        });
        gCarMarker = new google.maps.Marker({
          position: { lat: center[0], lng: center[1] },
          map: gMap,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: '#0a84ff',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 3
          }
        });
        gTrafficLayer = new google.maps.TrafficLayer();
        gAutocompleteService = new google.maps.places.AutocompleteService();
        gPlacesService = new google.maps.places.PlacesService(gMap);
        gDirectionsService = new google.maps.DirectionsService();
        gDirectionsRenderer = new google.maps.DirectionsRenderer({
          map: gMap,
          polylineOptions: {
            strokeColor: '#0a84ff',
            strokeWeight: 6,
            strokeOpacity: 0.92
          }
        });
        gMap.addListener('dragstart', () => {
          state.followGps = false;
        });
        activateGoogleMapsUI();
      } catch (err) {
        console.error('Google Maps init error:', err);
        gmapStatusText.textContent = 'สถานะ: API Key ไม่ถูกต้องหรือยังไม่ได้เปิด Maps JS API';
      }
    };
    window.gm_authFailure = () => {
      useGoogleMaps = false;
      mapEl.classList.remove('hidden');
      gmapEl.classList.add('hidden');
      btnTraffic.classList.add('hidden');
      gmapStatusText.textContent = 'สถานะ: Google Maps API Key ถูกปฏิเสธ (ตรวจสอบสิทธิ์/Billing)';
      alert('Google Maps API Key ไม่ผ่านการตรวจสอบ กรุณาเช็กว่าเปิด Maps JavaScript API, Places API, Directions API และผูก Billing แล้วครับ');
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places&language=th&callback=__onGMapLoaded`;
    s.async = true;
    document.head.appendChild(s);
  }

  function activateGoogleMapsUI() {
    useGoogleMaps = true;
    mapEl.classList.add('hidden');
    gmapEl.classList.remove('hidden');
    btnTraffic.classList.remove('hidden');
    gmapStatusText.textContent = 'สถานะปัจจุบัน: เชื่อมต่อ Google Maps API แล้ว (แม่นยำ 100%)';
    if (gMap && state.currentPos) {
      gMap.setCenter({ lat: state.currentPos[0], lng: state.currentPos[1] });
    }
  }

  btnTraffic.addEventListener('click', () => {
    if (!gMap || !gTrafficLayer) return;
    gTrafficOn = !gTrafficOn;
    gTrafficLayer.setMap(gTrafficOn ? gMap : null);
    btnTraffic.classList.toggle('active-ctrl', gTrafficOn);
  });

  const savedGMapKey = localStorage.getItem('carplay_gmap_key') || '';
  if (savedGMapKey) {
    gmapKeyInput.value = savedGMapKey;
    loadGoogleMapsEngine(savedGMapKey);
  }

  document.getElementById('btn-save-gmap-key').addEventListener('click', () => {
    const key = gmapKeyInput.value.trim();
    if (!key) {
      alert('กรุณาวาง Google Maps API Key ก่อนครับ');
      return;
    }
    localStorage.setItem('carplay_gmap_key', key);
    loadGoogleMapsEngine(key);
    settingsModal.classList.add('hidden');
  });

  document.getElementById('btn-clear-gmap-key').addEventListener('click', () => {
    localStorage.removeItem('carplay_gmap_key');
    gmapKeyInput.value = '';
    useGoogleMaps = false;
    gmapEl.classList.add('hidden');
    mapEl.classList.remove('hidden');
    btnTraffic.classList.add('hidden');
    gmapStatusText.textContent = 'สถานะปัจจุบัน: ใช้แผนที่ฟรี (OpenStreetMap + OSRM)';
    setTimeout(() => map.invalidateSize(), 100);
  });

  document.getElementById('btn-map-style').addEventListener('click', () => {
    setMapTileStyle(state.mapStyle === 'dark' ? 'light' : 'dark');
  });

  // Car marker
  const carIcon = L.divIcon({
    className: 'car-marker-wrap',
    html: `<div style="width:20px;height:20px;border-radius:50%;background:#0a84ff;border:3px solid #fff;box-shadow:0 0 14px rgba(10,132,255,0.9);"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });

  const carMarker = L.marker(DEFAULT_COORDS, { icon: carIcon }).addTo(map);
  const accuracyCircle = L.circle(DEFAULT_COORDS, {
    radius: 0,
    color: '#0a84ff',
    fillColor: '#0a84ff',
    fillOpacity: 0.12,
    weight: 1
  }).addTo(map);
  let originMarker = null;
  let destMarker = null;
  let routeLine = null;

  const speedValueEl = document.getElementById('speed-value');

  map.on('dragstart', () => {
    state.followGps = false;
  });

  function applyGpsPosition(pos, recenterIfFirst = false) {
    const { latitude, longitude, speed, accuracy } = pos.coords;
    const isFirstFix = state.currentPos === null;
    state.currentPos = [latitude, longitude];
    syncCarMarker(latitude, longitude);
    if (accuracy && !Number.isNaN(accuracy)) {
      accuracyCircle.setLatLng(state.currentPos).setRadius(Math.min(accuracy, 1500));
    }
    if (state.followGps || (isFirstFix && recenterIfFirst)) {
      syncMapPan(latitude, longitude);
    }
    const kmh = speed !== null && !Number.isNaN(speed) ? Math.round(speed * 3.6) : 0;
    speedValueEl.textContent = String(kmh);
    gpsBadgeEl.className = 'status-pill status-ok';
    gpsTextEl.textContent = accuracy && accuracy < 1000 ? `GPS ±${Math.round(accuracy)}m` : 'GPS OK';
    checkLiveNavigationProgress(latitude, longitude);
  }

  async function fallbackToIpLocation() {
    if (state.currentPos) return;
    try {
      const res = await fetch('https://ipwho.is/');
      const data = await res.json();
      if (data && data.success && data.latitude && data.longitude && !state.currentPos) {
        state.currentPos = [data.latitude, data.longitude];
        syncCarMarker(data.latitude, data.longitude);
        accuracyCircle.setLatLng(state.currentPos).setRadius(2500);
        syncMapPan(data.latitude, data.longitude, 13);
        gpsBadgeEl.className = 'status-pill status-warn';
        gpsTextEl.textContent = 'GPS (IP)';
      }
    } catch {
      // keep default fallback if offline
    }
  }

  function handleGpsError(err, showAlertOnFail = false) {
    gpsBadgeEl.className = err && err.code === 1 ? 'status-pill status-err' : 'status-pill status-warn';
    gpsTextEl.textContent = err && err.code === 1 ? 'GPS ถูกปิด' : 'NO GPS';
    if (err && err.code !== 1) {
      fallbackToIpLocation();
    }
    if (showAlertOnFail) {
      if (err && err.code === 1) {
        alert('ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง (Location) กรุณาเปิดสิทธิ์ Location ใน Windows / Safari Settings ครับ');
      } else {
        alert('อุปกรณ์นี้ยังจับสัญญาณ GPS ไม่ได้ (กำลังใช้ตำแหน่งประมาณจากเครือข่าย/IP หรือแตะบนแผนที่เพื่อตั้งจุดเองได้เลยครับ)');
      }
    }
  }

  function requestGpsFix(showAlertOnFail = false) {
    if (!('geolocation' in navigator)) {
      gpsBadgeEl.className = 'status-pill status-err';
      gpsTextEl.textContent = 'NO GPS';
      fallbackToIpLocation();
      return;
    }
    gpsTextEl.textContent = 'หา GPS...';
    navigator.geolocation.getCurrentPosition(
      (pos) => applyGpsPosition(pos, true),
      (err) => {
        if (err.code === 1) {
          handleGpsError(err, showAlertOnFail);
          return;
        }
        // Fallback to low-accuracy network/Wi-Fi location if high-accuracy timed out
        navigator.geolocation.getCurrentPosition(
          (pos) => applyGpsPosition(pos, true),
          (err2) => handleGpsError(err2, showAlertOnFail),
          { enableHighAccuracy: false, maximumAge: 30000, timeout: 6000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 5000 }
    );
  }

  // Allow clicking on map to set Origin or Destination manually
  map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    const popupEl = document.createElement('div');
    popupEl.style.display = 'flex';
    popupEl.style.flexDirection = 'column';
    popupEl.style.gap = '6px';
    popupEl.innerHTML = `
      <div style="font-weight:700;font-size:13px;">พิกัด ${lat.toFixed(4)}, ${lng.toFixed(4)}</div>
      <button type="button" data-act="origin" style="padding:6px 10px;border:none;border-radius:8px;background:#0a84ff;color:#fff;font-weight:700;cursor:pointer;">📍 ตั้งเป็นจุดเริ่มต้น (ตำแหน่งฉัน)</button>
      <button type="button" data-act="dest" style="padding:6px 10px;border:none;border-radius:8px;background:#ff2d55;color:#fff;font-weight:700;cursor:pointer;">🏁 นำทางมาที่นี่</button>
    `;
    const popup = L.popup().setLatLng([lat, lng]).setContent(popupEl).openOn(map);
    popupEl.querySelector('[data-act="origin"]').addEventListener('click', () => {
      customOrigin = { name: `จุดที่เลือก (${lat.toFixed(3)}, ${lng.toFixed(3)})`, lat, lon: lng };
      originInput.value = customOrigin.name;
      if (originMarker) map.removeLayer(originMarker);
      originMarker = L.marker([lat, lng]).addTo(map).bindPopup('จุดเริ่มต้น');
      map.closePopup(popup);
      if (currentDestination) {
        navigateTo(currentDestination.lat, currentDestination.lon, currentDestination.name);
      }
    });
    popupEl.querySelector('[data-act="dest"]').addEventListener('click', () => {
      map.closePopup(popup);
      navigateTo(lat, lng, `จุดหมาย (${lat.toFixed(3)}, ${lng.toFixed(3)})`);
    });
  });

  document.getElementById('btn-center-gps').addEventListener('click', () => {
    state.followGps = true;
    requestGpsFix(true);
    const target = state.currentPos || DEFAULT_COORDS;
    syncMapPan(target[0], target[1], 16);
  });

  gpsBadgeEl.style.cursor = 'pointer';
  gpsBadgeEl.addEventListener('click', () => requestGpsFix(true));

  if ('geolocation' in navigator) {
    requestGpsFix(false);
    navigator.geolocation.watchPosition(
      (pos) => applyGpsPosition(pos, false),
      handleGpsError,
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
    );
  }

  // =========================
  // 5. Fast Search Autocomplete, Origin/Dest, Pins & Google-style Turn-by-Turn
  // =========================
  const searchForm = document.getElementById('map-search-form');
  const originInput = document.getElementById('map-origin-input');
  const searchInput = document.getElementById('map-search-input');
  const searchResultsEl = document.getElementById('search-results');
  const btnClearSearch = document.getElementById('btn-clear-search');
  const btnUseGpsOrigin = document.getElementById('btn-use-gps-origin');
  const btnSwapPoints = document.getElementById('btn-swap-points');
  const routeBanner = document.getElementById('route-banner');
  const routeDestName = document.getElementById('route-dest-name');
  const routeMeta = document.getElementById('route-meta');
  const turnBanner = document.getElementById('turn-banner');
  const turnIconEl = document.getElementById('turn-icon');
  const turnDistanceEl = document.getElementById('turn-distance');
  const turnInstructionEl = document.getElementById('turn-instruction');
  const turnNextRowEl = document.getElementById('turn-next-row');
  const turnNextTextEl = document.getElementById('turn-next-text');
  const stepsDrawerEl = document.getElementById('steps-drawer');
  const btnStepsToggle = document.getElementById('btn-steps-toggle');
  const btnVoiceToggle = document.getElementById('btn-voice-toggle');
  const btnSimDrive = document.getElementById('btn-sim-drive');
  const quickPinsEl = document.getElementById('quick-pins');
  const savedHomeLabel = document.getElementById('saved-home-label');
  const savedWorkLabel = document.getElementById('saved-work-label');

  const QUICK_THAI_PLACES = [
    { name: 'สยามพารากอน (Siam Paragon)', sub: 'ปทุมวัน, กรุงเทพมหานคร', lat: 13.7462, lon: 100.5347 },
    { name: 'เซ็นทรัลเวิลด์ (CentralWorld)', sub: 'ราชประสงค์, กรุงเทพมหานคร', lat: 13.7466, lon: 100.5393 },
    { name: 'ไอคอนสยาม (ICONSIAM)', sub: 'คลองสาน, กรุงเทพมหานคร', lat: 13.7267, lon: 100.5101 },
    { name: 'เมกาบางนา (Mega Bangna)', sub: 'บางพลี, สมุทรปราการ', lat: 13.6462, lon: 100.6805 },
    { name: 'สนามบินสุวรรณภูมิ', sub: 'บางพลี, สมุทรปราการ', lat: 13.6900, lon: 100.7501 },
    { name: 'สนามบินดอนเมือง', sub: 'ดอนเมือง, กรุงเทพมหานคร', lat: 13.9126, lon: 100.6068 },
    { name: 'อนุสาวรีย์ชัยสมรภูมิ', sub: 'ราชเทวี, กรุงเทพมหานคร', lat: 13.7649, lon: 100.5383 },
    { name: 'สวนจตุจักร / หมอชิต', sub: 'จตุจักร, กรุงเทพมหานคร', lat: 13.8025, lon: 100.5538 },
    { name: 'เซ็นทรัล พระราม 9', sub: 'ห้วยขวาง, กรุงเทพมหานคร', lat: 13.7582, lon: 100.5661 },
    { name: 'เทอร์มินอล 21 อโศก', sub: 'วัฒนา, กรุงเทพมหานคร', lat: 13.7377, lon: 100.5604 }
  ];

  let voiceEnabled = true;
  let navSteps = [];
  let currentStepIndex = 0;
  let simTimer = null;
  let searchDebounce = null;
  let searchAbort = null;
  let activeSearchTarget = 'dest'; // 'origin' | 'dest'
  let customOrigin = null; // { name, lat, lon } | null (null = live GPS)
  let currentDestination = null; // { name, lat, lon } | null
  let recentPlaces = loadStorage('carplay_recent_places', []);

  function updateSavedLabels() {
    if (savedHomeLabel && state.savedPins.home) {
      savedHomeLabel.textContent = `บ้าน: ${state.savedPins.home.name}`;
    }
    if (savedWorkLabel && state.savedPins.work) {
      savedWorkLabel.textContent = `ที่ทำงาน: ${state.savedPins.work.name}`;
    }
  }
  updateSavedLabels();

  // Keep iPad screen awake while dashboard is open
  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        await navigator.wakeLock.request('screen');
      }
    } catch {
      // ignore if browser blocks without gesture
    }
  }
  requestWakeLock();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistanceText(meters) {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} กม.`;
    return `${Math.max(10, Math.round(meters / 10) * 10)} ม.`;
  }

  function speakThai(text) {
    if (!voiceEnabled || !('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'th-TH';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech errors
    }
  }

  btnVoiceToggle.addEventListener('click', () => {
    voiceEnabled = !voiceEnabled;
    btnVoiceToggle.textContent = voiceEnabled ? '🔊' : '🔇';
    if (!voiceEnabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    } else if (voiceEnabled && navSteps[currentStepIndex]) {
      speakThai(navSteps[currentStepIndex].instruction);
    }
  });

  btnStepsToggle.addEventListener('click', () => {
    stepsDrawerEl.classList.toggle('hidden');
  });

  function translateManeuver(step) {
    const { type, modifier } = step.maneuver || {};
    const road = step.name ? `เข้าสู่ ${step.name}` : '';
    let icon = '⬆️';
    let action = 'ตรงไป';

    if (type === 'depart') {
      icon = '🚗';
      action = step.name ? `ออกเดินทางมุ่งหน้า ${step.name}` : 'ออกเดินทางตามเส้นทาง';
      return { icon, text: action };
    }
    if (type === 'arrive') {
      icon = '🏁';
      return { icon, text: 'ถึงจุดหมายปลายทางแล้ว' };
    }
    if (type === 'roundabout' || type === 'rotary') {
      icon = '🔄';
      return { icon, text: `เข้าวงเวียน ${road}`.trim() };
    }

    switch (modifier) {
      case 'left':
        icon = '⬅️';
        action = 'เลี้ยวซ้าย';
        break;
      case 'slight left':
        icon = '↖️';
        action = 'เบี่ยงซ้าย';
        break;
      case 'sharp left':
        icon = '↩️';
        action = 'หักซ้าย';
        break;
      case 'right':
        icon = '➡️';
        action = 'เลี้ยวขวา';
        break;
      case 'slight right':
        icon = '↗️';
        action = 'เบี่ยงขวา';
        break;
      case 'sharp right':
        icon = '↪️';
        action = 'หักขวา';
        break;
      case 'uturn':
        icon = '🔄';
        action = 'กลับรถ';
        break;
      default:
        icon = '⬆️';
        action = 'ตรงไป';
    }

    return { icon, text: `${action} ${road}`.trim() };
  }

  function renderStepsDrawer() {
    stepsDrawerEl.innerHTML = '';
    navSteps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = `step-row ${idx === currentStepIndex ? 'active' : ''}`;
      li.innerHTML = `
        <span>${step.icon}</span>
        <span>${escapeHtml(step.instruction)}</span>
        <span class="step-row-dist">${formatDistanceText(step.distance)}</span>
      `;
      stepsDrawerEl.appendChild(li);
    });
  }

  function updateTurnBanner() {
    const step = navSteps[currentStepIndex];
    if (!step) return;
    turnIconEl.textContent = step.icon;
    turnDistanceEl.textContent = formatDistanceText(step.distance);
    turnInstructionEl.textContent = step.instruction;

    const nextStep = navSteps[currentStepIndex + 1];
    if (nextStep) {
      turnNextTextEl.textContent = `${nextStep.icon} ${nextStep.instruction}`;
      turnNextRowEl.classList.remove('hidden');
    } else {
      turnNextRowEl.classList.add('hidden');
    }
    renderStepsDrawer();
  }

  function checkLiveNavigationProgress(lat, lon) {
    if (!navSteps.length || currentStepIndex >= navSteps.length) return;
    const step = navSteps[currentStepIndex];
    const dist = haversineMeters(lat, lon, step.lat, step.lon);

    turnDistanceEl.textContent = formatDistanceText(dist);

    if (dist <= 200 && dist > 45 && !step.spokenEarly && step.type !== 'arrive') {
      step.spokenEarly = true;
      speakThai(`อีก ${Math.round(dist / 10) * 10} เมตร ${step.instruction}`);
    }

    if (dist <= 45 && !step.spokenNow) {
      step.spokenNow = true;
      speakThai(step.instruction);
      if (currentStepIndex < navSteps.length - 1) {
        currentStepIndex += 1;
        updateTurnBanner();
      }
    }
  }

  // Instant Local + Parallel Network Autocomplete
  function getLocalMatches(query) {
    const q = query.toLowerCase();
    const saved = [
      state.savedPins.home ? { ...state.savedPins.home, sub: 'ที่อยู่บ้านที่บันทึกไว้' } : null,
      state.savedPins.work ? { ...state.savedPins.work, sub: 'ที่ทำงานที่บันทึกไว้' } : null
    ].filter(Boolean);

    const pool = [...saved, ...recentPlaces, ...QUICK_THAI_PLACES];
    const seen = new Set();
    const matched = [];
    for (const item of pool) {
      const hay = `${item.name} ${item.sub || ''}`.toLowerCase();
      if (hay.includes(q) && !seen.has(item.name)) {
        seen.add(item.name);
        matched.push(item);
      }
    }
    return matched.slice(0, 4);
  }

  async function fetchGooglePlaces(query) {
    if (!gAutocompleteService) return [];
    const origin = state.currentPos || DEFAULT_COORDS;
    return new Promise((resolve) => {
      gAutocompleteService.getPlacePredictions(
        {
          input: query,
          location: new google.maps.LatLng(origin[0], origin[1]),
          radius: 50000
        },
        (predictions, status) => {
          if (status !== google.maps.places.PlacesServiceStatus.OK || !predictions) {
            resolve([]);
            return;
          }
          resolve(
            predictions.slice(0, 6).map((p) => ({
              name: p.structured_formatting?.main_text || p.description,
              sub: p.structured_formatting?.secondary_text || '',
              placeId: p.place_id,
              lat: origin[0],
              lon: origin[1]
            }))
          );
        }
      );
    });
  }

  function resolveGooglePlaceDetails(placeId) {
    return new Promise((resolve, reject) => {
      if (!gPlacesService) return reject(new Error('no places service'));
      gPlacesService.getDetails(
        { placeId, fields: ['geometry', 'name', 'formatted_address'] },
        (place, status) => {
          if (status === google.maps.places.PlacesServiceStatus.OK && place?.geometry?.location) {
            resolve({
              name: place.name,
              sub: place.formatted_address || '',
              lat: place.geometry.location.lat(),
              lon: place.geometry.location.lng()
            });
          } else {
            reject(new Error(status));
          }
        }
      );
    });
  }

  async function fetchPlaceSuggestions(query, signal) {
    if (useGoogleMaps && gAutocompleteService) {
      const gItems = await fetchGooglePlaces(query);
      if (gItems.length > 0) return gItems;
    }
    const origin = state.currentPos || DEFAULT_COORDS;

    const queryPhoton = async () => {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
        query
      )}&lat=${origin[0]}&lon=${origin[1]}&limit=6`;
      const res = await fetch(url, { signal });
      const data = await res.json();
      const items = (data.features || []).map((f) => {
        const p = f.properties || {};
        const [lon, lat] = f.geometry.coordinates;
        const subParts = [p.street, p.district, p.city, p.state].filter(Boolean);
        return {
          name: p.name || subParts[0] || query,
          sub: subParts.join(', ') || p.country || '',
          lat,
          lon
        };
      });
      if (!items.length) throw new Error('empty');
      return items;
    };

    const queryNominatim = async () => {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=th,en&q=${encodeURIComponent(
        query
      )}&viewbox=${origin[1] - 0.5},${origin[0] + 0.5},${origin[1] + 0.5},${origin[0] - 0.5}`;
      const res = await fetch(url, { signal });
      const rows = await res.json();
      const items = (rows || []).map((r) => {
        const parts = r.display_name.split(',');
        return {
          name: parts[0].trim(),
          sub: parts.slice(1, 3).join(',').trim(),
          lat: parseFloat(r.lat),
          lon: parseFloat(r.lon)
        };
      });
      if (!items.length) throw new Error('empty');
      return items;
    };

    try {
      return await Promise.any([queryPhoton(), queryNominatim()]);
    } catch {
      return [];
    }
  }

  function saveRecentPlace(item) {
    recentPlaces = [item, ...recentPlaces.filter((p) => p.name !== item.name)].slice(0, 8);
    saveStorage('carplay_recent_places', recentPlaces);
  }

  function renderSearchResults(items, isLoading = false) {
    searchResultsEl.innerHTML = '';

    if (!items.length && !isLoading) {
      searchResultsEl.classList.add('hidden');
      return;
    }

    const origin = customOrigin ? [customOrigin.lat, customOrigin.lon] : state.currentPos || DEFAULT_COORDS;
    items.forEach((item) => {
      const distMeters = haversineMeters(origin[0], origin[1], item.lat, item.lon);
      const li = document.createElement('li');
      li.className = 'search-result-item';
      li.setAttribute('role', 'option');
      li.innerHTML = `
        <div class="search-result-main">
          <div class="search-result-name">${escapeHtml(item.name)}</div>
          <div class="search-result-sub">${escapeHtml(item.sub || '')}</div>
        </div>
        <div class="search-result-actions">
          <span class="result-dist">${formatDistanceText(distMeters)}</span>
          <button type="button" class="btn-set-home" title="ตั้งเป็นที่อยู่ของฉัน (บ้าน)">🏠 ตั้งเป็นบ้าน</button>
        </div>
      `;

      li.querySelector('.search-result-main').addEventListener('click', async () => {
        searchResultsEl.classList.add('hidden');
        let resolved = item;
        if (item.placeId && useGoogleMaps) {
          try {
            resolved = await resolveGooglePlaceDetails(item.placeId);
          } catch {
            return;
          }
        }
        saveRecentPlace(resolved);
        if (activeSearchTarget === 'origin') {
          customOrigin = { name: resolved.name, lat: resolved.lat, lon: resolved.lon };
          originInput.value = resolved.name;
          if (originMarker) map.removeLayer(originMarker);
          originMarker = L.marker([resolved.lat, resolved.lon]).addTo(map).bindPopup(`จุดเริ่มต้น: ${resolved.name}`);
          if (currentDestination) {
            navigateTo(currentDestination.lat, currentDestination.lon, currentDestination.name);
          } else {
            syncMapPan(resolved.lat, resolved.lon, 15);
          }
        } else {
          searchInput.value = resolved.name;
          navigateTo(resolved.lat, resolved.lon, resolved.name);
        }
      });

      li.querySelector('.btn-set-home').addEventListener('click', async (e) => {
        e.stopPropagation();
        let resolved = item;
        if (item.placeId && useGoogleMaps) {
          try {
            resolved = await resolveGooglePlaceDetails(item.placeId);
          } catch {
            return;
          }
        }
        state.savedPins.home = { name: resolved.name, lat: resolved.lat, lon: resolved.lon };
        saveStorage('carplay_saved_pins', state.savedPins);
        updateSavedLabels();
        searchResultsEl.classList.add('hidden');
        speakThai(`บันทึก ${resolved.name} เป็นที่อยู่บ้านแล้ว`);
      });

      searchResultsEl.appendChild(li);
    });

    if (isLoading) {
      const loadingLi = document.createElement('li');
      loadingLi.className = 'search-loading';
      loadingLi.textContent = 'กำลังค้นหาสถานที่เพิ่มเติม...';
      searchResultsEl.appendChild(loadingLi);
    }

    searchResultsEl.classList.remove('hidden');
  }

  function handleAutocompleteInput(target, inputEl) {
    activeSearchTarget = target;
    const q = inputEl.value.trim();
    if (target === 'dest') {
      btnClearSearch.classList.toggle('hidden', q.length === 0);
    }
    clearTimeout(searchDebounce);
    if (searchAbort) searchAbort.abort();

    if (q.length < 2) {
      searchResultsEl.classList.add('hidden');
      return;
    }

    // 1. Show instant local matches immediately (0ms)
    const local = getLocalMatches(q);
    renderSearchResults(local, true);

    // 2. Race Photon & Nominatim in parallel after short 180ms debounce
    searchDebounce = setTimeout(async () => {
      searchAbort = new AbortController();
      const remote = await fetchPlaceSuggestions(q, searchAbort.signal);
      if (inputEl.value.trim() !== q) return;
      const merged = [...local];
      for (const r of remote) {
        if (!merged.some((m) => m.name === r.name)) merged.push(r);
      }
      renderSearchResults(merged.slice(0, 7), false);
    }, 180);
  }

  originInput.addEventListener('input', () => handleAutocompleteInput('origin', originInput));
  searchInput.addEventListener('input', () => handleAutocompleteInput('dest', searchInput));

  btnUseGpsOrigin.addEventListener('click', () => {
    customOrigin = null;
    originInput.value = '';
    if (originMarker) {
      map.removeLayer(originMarker);
      originMarker = null;
    }
    requestGpsFix(true);
    if (currentDestination) {
      navigateTo(currentDestination.lat, currentDestination.lon, currentDestination.name);
    }
  });

  btnSwapPoints.addEventListener('click', () => {
    if (!currentDestination) return;
    const prevOrigin = customOrigin || {
      name: 'ตำแหน่ง GPS ปัจจุบัน',
      lat: (state.currentPos || DEFAULT_COORDS)[0],
      lon: (state.currentPos || DEFAULT_COORDS)[1]
    };
    const prevDest = { ...currentDestination };
    customOrigin = { name: prevDest.name, lat: prevDest.lat, lon: prevDest.lon };
    originInput.value = prevDest.name;
    searchInput.value = prevOrigin.name;
    navigateTo(prevOrigin.lat, prevOrigin.lon, prevOrigin.name);
  });

  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    btnClearSearch.classList.add('hidden');
    searchResultsEl.classList.add('hidden');
    searchInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrapper')) {
      searchResultsEl.classList.add('hidden');
    }
  });

  async function searchAndRoute(query) {
    if (!query.trim()) return;
    searchResultsEl.classList.add('hidden');
    const local = getLocalMatches(query);
    if (local.length > 0) {
      await navigateTo(local[0].lat, local[0].lon, local[0].name);
      return;
    }
    const controller = new AbortController();
    const results = await fetchPlaceSuggestions(query, controller.signal);
    if (!results.length) {
      alert('ไม่พบสถานที่ที่ค้นหา ลองระบุชื่อให้ชัดเจนขึ้นครับ');
      return;
    }
    const place = results[0];
    saveRecentPlace(place);
    await navigateTo(place.lat, place.lon, place.name);
  }

  function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function mapGoogleManeuverIcon(maneuver) {
    if (!maneuver) return '⬆️';
    if (maneuver.includes('left')) return '⬅️';
    if (maneuver.includes('right')) return '➡️';
    if (maneuver.includes('uturn')) return '🔄';
    if (maneuver.includes('roundabout')) return '🔄';
    return '⬆️';
  }

  async function navigateWithGoogleDirections(origin, destLat, destLon, label) {
    return new Promise((resolve) => {
      gDirectionsService.route(
        {
          origin: { lat: origin[0], lng: origin[1] },
          destination: { lat: destLat, lng: destLon },
          travelMode: google.maps.TravelMode.DRIVING,
          drivingOptions: {
            departureTime: new Date(),
            trafficModel: 'bestguess'
          }
        },
        (result, status) => {
          if (status !== google.maps.DirectionsStatus.OK || !result?.routes?.length) {
            resolve(false);
            return;
          }
          gDirectionsRenderer.setDirections(result);
          const leg = result.routes[0].legs[0];
          const distMeters = leg.distance?.value || 0;
          const durSec = leg.duration_in_traffic?.value || leg.duration?.value || 0;
          const km = (distMeters / 1000).toFixed(1);
          const mins = Math.max(1, Math.round(durSec / 60));
          routeDestName.textContent = label;
          routeMeta.textContent = `${km} กม. • ประมาณ ${mins} นาที (Google)`;
          routeBanner.classList.remove('hidden');

          navSteps = (leg.steps || []).map((s) => ({
            icon: mapGoogleManeuverIcon(s.maneuver),
            instruction: stripHtml(s.instructions),
            distance: s.distance?.value || 0,
            type: 'turn',
            lat: s.start_location.lat(),
            lon: s.start_location.lng(),
            spokenEarly: false,
            spokenNow: false
          }));
          navSteps.push({
            icon: '🏁',
            instruction: 'ถึงจุดหมายปลายทางแล้ว',
            distance: 0,
            type: 'arrive',
            lat: destLat,
            lon: destLon,
            spokenEarly: false,
            spokenNow: false
          });
          currentStepIndex = 0;

          turnBanner.classList.remove('hidden');
          stepsDrawerEl.classList.add('hidden');
          quickPinsEl.classList.add('hidden');
          updateTurnBanner();
          speakThai(`เริ่มนำทางไปยัง ${label} ระยะทาง ${km} กิโลเมตร ${navSteps[0].instruction}`);
          resolve(true);
        }
      );
    });
  }

  async function navigateTo(destLat, destLon, label) {
    const origin = customOrigin
      ? [customOrigin.lat, customOrigin.lon]
      : state.currentPos || DEFAULT_COORDS;
    currentDestination = { name: label, lat: destLat, lon: destLon };
    stopSimDrive();

    if (useGoogleMaps && gDirectionsService) {
      const ok = await navigateWithGoogleDirections(origin, destLat, destLon, label);
      if (ok) return;
    }

    if (destMarker) map.removeLayer(destMarker);
    if (routeLine) map.removeLayer(routeLine);

    destMarker = L.marker([destLat, destLon]).addTo(map).bindPopup(label).openPopup();
    state.followGps = false;

    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin[1]},${origin[0]};${destLon},${destLat}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(osrmUrl);
      const data = await res.json();

      if (data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const coords = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
        routeLine = L.polyline(coords, {
          color: '#0a84ff',
          weight: 6,
          opacity: 0.92
        }).addTo(map);
        map.fitBounds(routeLine.getBounds(), {
          paddingTopLeft: [40, 210],
          paddingBottomRight: [40, 110]
        });

        const km = (route.distance / 1000).toFixed(1);
        const mins = Math.max(1, Math.round(route.duration / 60));
        routeDestName.textContent = label;
        routeMeta.textContent = `${km} กม. • ประมาณ ${mins} นาที`;
        routeBanner.classList.remove('hidden');

        // Build Turn-by-Turn steps
        const rawSteps = (route.legs && route.legs[0] && route.legs[0].steps) || [];
        navSteps = rawSteps.map((s) => {
          const { icon, text } = translateManeuver(s);
          const [lon, lat] = s.maneuver.location;
          return {
            icon,
            instruction: text,
            distance: s.distance || 0,
            type: s.maneuver.type,
            lat,
            lon,
            spokenEarly: false,
            spokenNow: false
          };
        });
        currentStepIndex = 0;

        if (navSteps.length > 0) {
          turnBanner.classList.remove('hidden');
          stepsDrawerEl.classList.add('hidden');
          quickPinsEl.classList.add('hidden');
          updateTurnBanner();
          speakThai(`เริ่มนำทางไปยัง ${label} ระยะทาง ${km} กิโลเมตร ${navSteps[0].instruction}`);
        }
      }
    } catch (err) {
      console.error(err);
      map.flyTo([destLat, destLon], 14);
    }
  }

  function stopSimDrive() {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
      btnSimDrive.textContent = '▶️';
    }
  }

  btnSimDrive.addEventListener('click', () => {
    if (simTimer) {
      stopSimDrive();
      return;
    }
    if (!navSteps.length) return;
    btnSimDrive.textContent = '⏹️';
    state.followGps = true;

    simTimer = setInterval(() => {
      if (currentStepIndex >= navSteps.length) {
        stopSimDrive();
        return;
      }
      const step = navSteps[currentStepIndex];
      carMarker.setLatLng([step.lat, step.lon]);
      map.panTo([step.lat, step.lon], { animate: true });
      step.spokenNow = true;
      updateTurnBanner();
      speakThai(step.instruction);
      currentStepIndex += 1;
      if (currentStepIndex < navSteps.length) {
        setTimeout(updateTurnBanner, 900);
      } else {
        stopSimDrive();
      }
    }, 3200);
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    searchAndRoute(searchInput.value);
  });

  document.getElementById('btn-clear-route').addEventListener('click', () => {
    stopSimDrive();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (destMarker) map.removeLayer(destMarker);
    if (routeLine) map.removeLayer(routeLine);
    if (gDirectionsRenderer) gDirectionsRenderer.setDirections({ routes: [] });
    destMarker = null;
    routeLine = null;
    currentDestination = null;
    navSteps = [];
    currentStepIndex = 0;
    routeBanner.classList.add('hidden');
    turnBanner.classList.add('hidden');
    stepsDrawerEl.classList.add('hidden');
    quickPinsEl.classList.remove('hidden');
    state.followGps = true;
    map.flyTo(state.currentPos || DEFAULT_COORDS, 15);
  });

  document.querySelectorAll('.pin-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const type = chip.dataset.pin;
      if (type === 'home' || type === 'work') {
        const pin = state.savedPins[type];
        navigateTo(pin.lat, pin.lon, pin.name);
      } else if (type === 'gas') {
        searchAndRoute('ปั๊มน้ำมัน');
      } else if (type === 'cafe') {
        searchAndRoute('คาเฟ่');
      }
    });
  });

  document.getElementById('btn-save-home').addEventListener('click', () => {
    const pos = state.currentPos || DEFAULT_COORDS;
    state.savedPins.home = { name: 'บ้าน (ตำแหน่งที่บันทึก)', lat: pos[0], lon: pos[1] };
    saveStorage('carplay_saved_pins', state.savedPins);
    updateSavedLabels();
    alert('บันทึกตำแหน่งปัจจุบันเป็น "บ้าน" แล้ว!');
  });

  document.getElementById('btn-save-work').addEventListener('click', () => {
    const pos = state.currentPos || DEFAULT_COORDS;
    state.savedPins.work = { name: 'ที่ทำงาน (ตำแหน่งที่บันทึก)', lat: pos[0], lon: pos[1] };
    saveStorage('carplay_saved_pins', state.savedPins);
    updateSavedLabels();
    alert('บันทึกตำแหน่งปัจจุบันเป็น "ที่ทำงาน" แล้ว!');
  });

  // =========================
  // 6. YouTube & YT Music Player
  // =========================
  const btnModeMusic = document.getElementById('mode-yt-music');
  const btnModeVideo = document.getElementById('mode-yt-video');
  const playerStage = document.getElementById('player-stage');
  const queueTitleEl = document.getElementById('queue-title');
  const queueCountEl = document.getElementById('queue-count');
  const mediaQueueEl = document.getElementById('media-queue');
  const musicThumbEl = document.getElementById('music-thumb');
  const trackTitleEl = document.getElementById('track-title');
  const trackArtistEl = document.getElementById('track-artist');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');

  function getActiveQueue() {
    return state.mediaMode === 'music' ? state.musicQueue : state.videoQueue;
  }

  function setMediaMode(mode) {
    state.mediaMode = mode;
    const isMusic = mode === 'music';
    btnModeMusic.classList.toggle('active', isMusic);
    btnModeVideo.classList.toggle('active', !isMusic);
    btnModeMusic.setAttribute('aria-selected', String(isMusic));
    btnModeVideo.setAttribute('aria-selected', String(!isMusic));
    playerStage.classList.toggle('mode-music', isMusic);
    playerStage.classList.toggle('mode-video', !isMusic);
    queueTitleEl.textContent = isMusic ? 'เพลย์ลิสต์เพลง (YouTube Music Mode)' : 'รายการวิดีโอ (YouTube)';
    state.currentIndex = 0;
    renderQueue();
    loadTrack(0, false);
  }

  btnModeMusic.addEventListener('click', () => setMediaMode('music'));
  btnModeVideo.addEventListener('click', () => setMediaMode('video'));

  function renderQueue() {
    const queue = getActiveQueue();
    queueCountEl.textContent = `${queue.length} รายการ`;
    mediaQueueEl.innerHTML = '';

    queue.forEach((item, idx) => {
      const li = document.createElement('li');
      li.className = `queue-item ${idx === state.currentIndex ? 'active' : ''}`;
      li.innerHTML = `
        <img class="queue-thumb" src="https://i.ytimg.com/vi/${item.id}/mqdefault.jpg" alt="" />
        <div class="queue-info">
          <div class="queue-name">${escapeHtml(item.title)}</div>
          <div class="queue-sub">${escapeHtml(item.artist)}</div>
        </div>
      `;
      li.addEventListener('click', () => loadTrack(idx, true));
      mediaQueueEl.appendChild(li);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function updateNowPlayingUI(item) {
    if (!item) return;
    trackTitleEl.textContent = item.title;
    trackArtistEl.textContent = item.artist;
    musicThumbEl.src = `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`;
  }

  function loadTrack(index, autoplay = true) {
    const queue = getActiveQueue();
    if (!queue.length) return;
    state.currentIndex = (index + queue.length) % queue.length;
    const item = queue[state.currentIndex];
    updateNowPlayingUI(item);
    renderQueue();

    if (state.ytReady && state.ytPlayer) {
      if (autoplay) {
        state.ytPlayer.loadVideoById(item.id);
      } else {
        state.ytPlayer.cueVideoById(item.id);
      }
    }
  }

  function setPlayPauseIcon(playing) {
    state.isPlaying = playing;
    iconPlay.classList.toggle('hidden', playing);
    iconPause.classList.toggle('hidden', !playing);
  }

  document.getElementById('btn-play-pause').addEventListener('click', () => {
    if (!state.ytReady || !state.ytPlayer) return;
    if (state.isPlaying) {
      state.ytPlayer.pauseVideo();
    } else {
      state.ytPlayer.playVideo();
    }
  });

  document.getElementById('btn-prev').addEventListener('click', () => {
    loadTrack(state.currentIndex - 1, true);
  });

  document.getElementById('btn-next').addEventListener('click', () => {
    loadTrack(state.currentIndex + 1, true);
  });

  // Add custom YouTube / YT Music link
  const mediaUrlForm = document.getElementById('media-url-form');
  const mediaUrlInput = document.getElementById('media-url-input');
  document.getElementById('btn-add-media').addEventListener('click', () => {
    mediaUrlForm.classList.toggle('hidden');
    if (!mediaUrlForm.classList.contains('hidden')) mediaUrlInput.focus();
  });

  function extractYouTubeId(input) {
    const trimmed = input.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed);
      if (url.hostname.includes('youtu.be')) {
        return url.pathname.slice(1, 12);
      }
      const v = url.searchParams.get('v');
      if (v) return v.slice(0, 11);
    } catch {
      // ignore invalid URL
    }
    return null;
  }

  mediaUrlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const videoId = extractYouTubeId(mediaUrlInput.value);
    if (!videoId) {
      alert('ลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ YouTube / YouTube Music หรือ Video ID 11 หลัก');
      return;
    }

    const newItem = {
      id: videoId,
      title: `Custom Track (${videoId})`,
      artist: state.mediaMode === 'music' ? 'YouTube Music' : 'YouTube'
    };

    const queue = getActiveQueue();
    queue.unshift(newItem);
    saveStorage(
      state.mediaMode === 'music' ? 'carplay_music_queue' : 'carplay_video_queue',
      queue
    );

    mediaUrlInput.value = '';
    mediaUrlForm.classList.add('hidden');
    loadTrack(0, true);
  });

  // Load YouTube IFrame Player API
  window.onYouTubeIframeAPIReady = function () {
    const firstItem = getActiveQueue()[0];
    state.ytPlayer = new YT.Player('yt-player', {
      width: '100%',
      height: '100%',
      videoId: firstItem ? firstItem.id : '4xDzrJKXOOY',
      playerVars: {
        playsinline: 1,
        rel: 0,
        modestbranding: 1
      },
      events: {
        onReady: () => {
          state.ytReady = true;
          updateNowPlayingUI(getActiveQueue()[state.currentIndex]);
        },
        onStateChange: (event) => {
          if (event.data === YT.PlayerState.PLAYING) {
            setPlayPauseIcon(true);
            const data = state.ytPlayer.getVideoData();
            if (data && data.title) {
              const queue = getActiveQueue();
              if (queue[state.currentIndex]) {
                queue[state.currentIndex].title = data.title;
                if (data.author) queue[state.currentIndex].artist = data.author;
                updateNowPlayingUI(queue[state.currentIndex]);
                renderQueue();
              }
            }
          } else if (
            event.data === YT.PlayerState.PAUSED ||
            event.data === YT.PlayerState.CUED
          ) {
            setPlayPauseIcon(false);
          } else if (event.data === YT.PlayerState.ENDED) {
            loadTrack(state.currentIndex + 1, true);
          }
        }
      }
    });
  };

  const ytScript = document.createElement('script');
  ytScript.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(ytScript);

  // Initial render
  renderQueue();
  updateNowPlayingUI(getActiveQueue()[0]);
})();
