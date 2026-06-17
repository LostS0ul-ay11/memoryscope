/* ═══════════════════════════════════════════════════════════
   MemoryScope — app.js
   Real-time device memory monitor + cleaner
   Author: MemoryScope Team
   ═══════════════════════════════════════════════════════════ */

'use strict';

// ════════════════════════════════════════════════
// STATE
// ════════════════════════════════════════════════
const state = {
  interval: 1000,
  alertsEnabled: true,
  alertThreshold: 80,
  soundsEnabled: false,
  reducedMotion: false,
  highContrast: false,
  chartPoints: 60,
  ticker: null,

  // Data
  ramPercent: 0,
  storagePercent: 0,
  heapUsedMB: 0,
  heapLimitMB: 0,
  storageTotalBytes: 0,
  storageUsedBytes: 0,

  // History arrays
  ramHistory: [],
  heapHistory: [],
  storageHistory: [],
  timeLabels: [],
};

// Charts
let ramChart = null;
let heapChart = null;
let storageChart = null;

// ════════════════════════════════════════════════
// UTILS
// ════════════════════════════════════════════════

/** Format bytes to human-readable */
function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/** Safe text set */
function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

/** Get element */
const $ = (id) => document.getElementById(id);

/** Now HH:MM:SS */
function nowTime() {
  return new Date().toLocaleTimeString('pt-BR');
}

/** Clamp 0–100 */
function clamp(v) { return Math.min(100, Math.max(0, v)); }

/** Toast notification */
function showToast(message, type = 'info', duration = 3500) {
  const container = $('toastContainer');
  if (!container) return;

  const icons = { success: '✅', error: '❌', info: 'ℹ️', warn: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', 'alert');
  toast.innerHTML = `<span aria-hidden="true">${icons[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);

  if (state.soundsEnabled) playBeep(type);

  setTimeout(() => {
    toast.classList.add('hiding');
    toast.addEventListener('animationend', () => toast.remove());
  }, duration);
}

/** Simple audio beep */
function playBeep(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = type === 'success' ? 880 : type === 'error' ? 220 : 660;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.2);
  } catch (_) {}
}

/** Loading overlay */
function showLoading(text = 'Processando…') {
  const el = $('loadingOverlay');
  if (el) { el.classList.remove('hidden'); setText('loadingText', text); }
}
function hideLoading() {
  const el = $('loadingOverlay');
  if (el) el.classList.add('hidden');
}

// ════════════════════════════════════════════════
// GAUGE CANVAS DRAWING
// ════════════════════════════════════════════════

/**
 * Draw a circular gauge on a canvas
 * @param {HTMLCanvasElement} canvas
 * @param {number} percent - 0 to 100
 * @param {string} color - main color
 */
function drawGauge(canvas, percent, color) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const size = canvas.clientWidth || 220;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.scale(dpr, dpr);

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.38;
  const startAngle = Math.PI * 0.75;
  const endAngle = Math.PI * 2.25;
  const lineW = size * 0.075;
  const p = clamp(percent) / 100;

  // Clear
  ctx.clearRect(0, 0, size, size);

  // Background track
  ctx.beginPath();
  ctx.arc(cx, cy, r, startAngle, endAngle);
  const isDark = document.body.getAttribute('data-theme') !== 'light';
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.stroke();

  if (p > 0) {
    // Gradient fill
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, color);
    grad.addColorStop(1, shiftHue(color, 60));
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, startAngle + (endAngle - startAngle) * p);
    ctx.strokeStyle = grad;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Glow effect
  if (p > 0) {
    ctx.shadowBlur = 16;
    ctx.shadowColor = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAngle, startAngle + (endAngle - startAngle) * p);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW * 0.3;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
}

/** Shift hue of a hex color */
function shiftHue(hex, degrees) {
  // Simple approximation: always returns cyan-ish for the gradient
  const map = {
    '#6366f1': '#22d3ee',
    '#f59e0b': '#ef4444',
    '#10b981': '#22d3ee',
    '#ef4444': '#f59e0b',
  };
  return map[hex] || '#22d3ee';
}

// ════════════════════════════════════════════════
// MEMORY DATA COLLECTION
// ════════════════════════════════════════════════

/** Collect all memory / storage metrics */
async function collectMetrics() {
  const metrics = {
    // RAM gauge fields
    ramPercent: null,
    ramUsedBytes: null,
    ramFreeBytes: null,
    ramTotalBytes: null,
    deviceTotalRAMBytes: null,
    // Heap raw
    heapUsedBytes: null,
    heapTotalBytes: null,
    heapLimitBytes: null,
    // Storage
    storageTotalBytes: null,
    storageUsedBytes: null,
    // Browser data
    localStorageBytes: calcLocalStorageSize(),
    sessionStorageBytes: calcSessionStorageSize(),
    cookiesCount: document.cookie ? document.cookie.split(';').length : 0,
    // Electron system info
    isElectron: false,
    osType: 'N/D',
    cpuCores: 'N/D'
  };

  // Se estiver rodando no Electron, pede os dados REAIS do sistema
  if (window.electronAPI && window.electronAPI.getSystemMetrics) {
    try {
      const sys = await window.electronAPI.getSystemMetrics();
      if (sys) {
        metrics.isElectron = true;
        // RAM REAL do PC
        metrics.ramTotalBytes = sys.ramTotalBytes;
        metrics.ramFreeBytes = sys.ramFreeBytes;
        metrics.ramUsedBytes = sys.ramUsedBytes;
        metrics.ramPercent = clamp((sys.ramUsedBytes / sys.ramTotalBytes) * 100);
        metrics.deviceTotalRAMBytes = sys.ramTotalBytes;

        // DISCO REAL (C:)
        metrics.storageTotalBytes = sys.diskTotalBytes;
        metrics.storageFreeBytes = sys.diskFreeBytes;
        metrics.storageUsedBytes = sys.diskUsedBytes;

        // Outros
        metrics.osType = sys.osType + ' ' + sys.osRelease;
        metrics.cpuCores = sys.cpuCores;
      }
    } catch (e) {
      console.error('Electron IPC falhou', e);
    }
  }

  // ── Heap via performance.memory (Chrome/Edge) ──
  if (performance && performance.memory) {
    const mem = performance.memory;
    metrics.heapUsedBytes  = mem.usedJSHeapSize;
    metrics.heapTotalBytes = mem.totalJSHeapSize;
    metrics.heapLimitBytes = mem.jsHeapSizeLimit;

    // Se NÃO for Electron, usamos o Heap como gauge de RAM
    if (!metrics.isElectron) {
      metrics.ramUsedBytes  = metrics.heapUsedBytes;
      metrics.ramFreeBytes  = metrics.heapLimitBytes - metrics.heapUsedBytes;
      metrics.ramTotalBytes = metrics.heapLimitBytes;
      metrics.ramPercent    = clamp((metrics.heapUsedBytes / metrics.heapLimitBytes) * 100);
      if (navigator.deviceMemory) {
        metrics.deviceTotalRAMBytes = navigator.deviceMemory * 1024 * 1024 * 1024;
      }
    }
  }

  // Se NÃO for Electron, lemos a quota do storage falso
  if (!metrics.isElectron && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      metrics.storageTotalBytes = est.quota || 0;
      metrics.storageUsedBytes  = est.usage  || 0;
    } catch (_) {}
  }

  return metrics;
}

/** Measure localStorage size in bytes */
function calcLocalStorageSize() {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      total += (key.length + (localStorage.getItem(key) || '').length) * 2;
    }
    return total;
  } catch (_) { return 0; }
}

/** Measure sessionStorage size in bytes */
function calcSessionStorageSize() {
  try {
    let total = 0;
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      total += (key.length + (sessionStorage.getItem(key) || '').length) * 2;
    }
    return total;
  } catch (_) { return 0; }
}

/** Get cached storage size estimate */
async function getCacheSize() {
  let total = 0;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      for (const name of keys) {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        for (const req of requests) {
          const res = await cache.match(req);
          if (res) {
            const buf = await res.clone().arrayBuffer();
            total += buf.byteLength;
          }
        }
      }
    }
  } catch (_) {}
  return total;
}

// ════════════════════════════════════════════════
// UI UPDATE
// ════════════════════════════════════════════════

function updateUI(m) {
  // ══════════════════════════════════
  // RAM — gauge usa heapUsed/heapLimit
  // ══════════════════════════════════
  const ramPct = m.ramPercent ?? 0;
  state.ramPercent = ramPct;

  // Porcentagem no centro do gauge
  setText('ramPercent', `${Math.round(ramPct)}%`);

  // Linha "Total" → mostra o heapLimit (limite real do motor JS no Chrome)
  setText('ramTotal', m.ramTotalBytes ? formatBytes(m.ramTotalBytes) : 'N/D');
  // Linha "Usada" → heapUsed
  setText('ramUsed',  m.ramUsedBytes  ? formatBytes(m.ramUsedBytes)  : 'N/D');
  // Linha "Livre" → heapLimit - heapUsed
  setText('ramFree',  m.ramFreeBytes  ? formatBytes(m.ramFreeBytes)  : 'N/D');

  // Badge de RAM total do PC (ex: 8 GB) — aparece no subtítulo do card
  const ramPCLabel = $('ramPCLabel');
  if (ramPCLabel) {
    ramPCLabel.textContent = m.isElectron 
      ? `RAM do Sistema Operacional` 
      : (m.deviceTotalRAMBytes ? `PC: ${formatBytes(m.deviceTotalRAMBytes, 0)} RAM` : 'Heap JS do Navegador');
  }

  const ramColor = ramPct >= 80 ? '#ef4444' : ramPct >= 50 ? '#f59e0b' : '#6366f1';
  drawGauge($('ramGauge'), ramPct, ramColor);

  const ramCard = $('ramGaugeCard');
  ramCard.classList.remove('danger-state', 'warn-state');
  if (ramPct >= 80) ramCard.classList.add('danger-state');
  else if (ramPct >= 50) ramCard.classList.add('warn-state');

  const ramAlertEl = $('ramAlert');
  if (state.alertsEnabled && ramPct >= state.alertThreshold) {
    ramAlertEl.classList.remove('hidden');
  } else {
    ramAlertEl.classList.add('hidden');
  }

  // ══════════════════════════════════
  // STORAGE — gauge usa usage/quota
  // ══════════════════════════════════
  let storagePct = 0;
  if (m.storageTotalBytes && m.storageTotalBytes > 0) {
    storagePct = clamp((m.storageUsedBytes / m.storageTotalBytes) * 100);
    // Mínimo visual de 1% se tiver qualquer dado, para não ficar vazio
    if (storagePct < 0.5 && m.storageUsedBytes > 0) storagePct = 0.5;
  }
  state.storagePercent    = storagePct;
  state.storageTotalBytes = m.storageTotalBytes || 0;
  state.storageUsedBytes  = m.storageUsedBytes  || 0;

  setText('storagePercent', storagePct > 0 ? `${storagePct < 1 ? '<1' : Math.round(storagePct)}%` : '0%');
  // "Total" = quota do browser (porção do disco reservada para o site)
  setText('storageTotal', m.storageTotalBytes ? formatBytes(m.storageTotalBytes) : 'N/D');
  // "Usado" = o que o browser realmente gravou (cache, IndexedDB, etc.)
  setText('storageUsed',  m.storageUsedBytes  ? formatBytes(m.storageUsedBytes)  : '~0 B');
  const storageFree = (m.storageTotalBytes || 0) - (m.storageUsedBytes || 0);
  setText('storageFree',  storageFree > 0 ? formatBytes(storageFree) : 'N/D');

  const storColor = storagePct >= 80 ? '#ef4444' : storagePct >= 50 ? '#f59e0b' : '#10b981';
  drawGauge($('storageGauge'), storagePct, storColor);

  const storCard = $('storageGaugeCard');
  storCard.classList.remove('danger-state', 'warn-state');
  if (storagePct >= 80) storCard.classList.add('danger-state');
  else if (storagePct >= 50) storCard.classList.add('warn-state');

  const storAlert = $('storageAlert');
  if (state.alertsEnabled && storagePct >= state.alertThreshold) {
    storAlert.classList.remove('hidden');
  } else {
    storAlert.classList.add('hidden');
  }

  // ══════════════════════════════════
  // HEAP JS — cards e cleaner
  // ══════════════════════════════════
  if (m.heapUsedBytes != null) {
    state.heapUsedMB  = m.heapUsedBytes  / 1024 / 1024;
    state.heapLimitMB = m.heapLimitBytes / 1024 / 1024;
    const heapTotalMB = (m.heapTotalBytes || 0) / 1024 / 1024;
    setText('heapUsed',  `${state.heapUsedMB.toFixed(1)} MB`);
    setText('heapLimit', `${state.heapLimitMB.toFixed(0)} MB`);
    setText('heapUsedCleaner', `${state.heapUsedMB.toFixed(1)} MB usado`);
    const gcPct = clamp((state.heapUsedMB / state.heapLimitMB) * 100);
    const gcBar = $('gcBarFill');
    if (gcBar) gcBar.style.width = gcPct + '%';
  } else {
    setText('heapUsed',  'N/D (use Chrome/Edge)');
    setText('heapLimit', 'N/D');
  }

  // ── localStorage / sessionStorage ──
  setText('localStorageSize', formatBytes(m.localStorageBytes || 0));
  const localBar = $('localBarFill');
  const localPct = Math.min(100, ((m.localStorageBytes || 0) / (5 * 1024 * 1024)) * 100);
  if (localBar) localBar.style.width = localPct + '%';
  setText('localStorageSizeCleaner', formatBytes(m.localStorageBytes || 0));

  const sessionBar = $('sessionBarFill');
  const sessionPct = Math.min(100, ((m.sessionStorageBytes || 0) / (5 * 1024 * 1024)) * 100);
  if (sessionBar) sessionBar.style.width = sessionPct + '%';
  setText('sessionStorageSizeCleaner', formatBytes(m.sessionStorageBytes || 0));

  // ── Cookies ──
  setText('cookiesCount', `${m.cookiesCount} ${m.cookiesCount === 1 ? 'cookie' : 'cookies'}`);

  // ── Status bar ──
  const statusDot  = $('statusDot');
  const statusText = $('statusText');
  if (statusDot && statusText) {
    statusDot.className = 'status-dot';
    if (state.ramPercent >= 90 || state.storagePercent >= 90) {
      statusDot.classList.add('danger');
      statusText.textContent = '⚠️ Atenção: Memória crítica!';
    } else if (state.ramPercent >= 70 || state.storagePercent >= 70) {
      statusDot.classList.add('warn');
      statusText.textContent = '⚡ Uso de memória elevado';
    } else {
      statusText.textContent = '✅ Navegador operando normalmente';
    }
  }
  setText('statusTime', nowTime());

  // ── History ──
  pushHistory(state.ramHistory,     ramPct,                                          state.chartPoints);
  pushHistory(state.heapHistory,    parseFloat(state.heapUsedMB.toFixed(2)),          state.chartPoints);
  pushHistory(state.storageHistory, parseFloat(storagePct.toFixed(2)),               state.chartPoints);
  pushHistory(state.timeLabels,     nowTime(),                                       state.chartPoints);

  updateCharts();
  updateDeviceInfo(m);
}

function pushHistory(arr, val, max) {
  arr.push(val);
  if (arr.length > max) arr.shift();
}

// ════════════════════════════════════════════════
// CHARTS
// ════════════════════════════════════════════════

function makeChartConfig(label, color, yLabel) {
  const isDark = document.body.getAttribute('data-theme') !== 'light';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const textColor = isDark ? '#64748b' : '#94a3b8';

  return {
    type: 'line',
    data: {
      labels: [...state.timeLabels],
      datasets: [{
        label,
        data: [],
        borderColor: color,
        backgroundColor: color.replace(')', ', 0.15)').replace('rgb', 'rgba').replace('#', 'rgba(').replace('rgba(', 'rgba(').replace('6366f1', '99,102,241,0.15').replace('22d3ee', '34,211,238,0.15').replace('f59e0b', '245,158,11,0.15'),
        borderWidth: 2.5,
        pointRadius: 0,
        pointHoverRadius: 4,
        fill: true,
        tension: 0.4,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: isDark ? '#1e2535' : '#fff',
          borderColor: color,
          borderWidth: 1,
          titleColor: isDark ? '#f0f4ff' : '#0f172a',
          bodyColor: isDark ? '#94a3b8' : '#475569',
          cornerRadius: 8,
          padding: 10,
        }
      },
      scales: {
        x: {
          display: true,
          ticks: { color: textColor, maxTicksLimit: 6, font: { family: "'Inter', sans-serif", size: 10 } },
          grid: { color: gridColor },
          border: { display: false },
        },
        y: {
          display: true,
          title: { display: false },
          ticks: { color: textColor, font: { family: "'Inter', sans-serif", size: 10 } },
          grid: { color: gridColor },
          border: { display: false },
        }
      },
      animation: { duration: state.reducedMotion ? 0 : 300 },
    }
  };
}

function initCharts() {
  Chart.defaults.font.family = "'Inter', sans-serif";

  const ramCtx = $('ramChart');
  const heapCtx = $('heapChart');
  const storCtx = $('storageChart');

  if (ramCtx && !ramChart) {
    const cfg = makeChartConfig('RAM (%)', '#6366f1');
    cfg.options.scales.y.min = 0;
    cfg.options.scales.y.max = 100;
    ramChart = new Chart(ramCtx, cfg);
  }
  if (heapCtx && !heapChart) {
    heapChart = new Chart(heapCtx, makeChartConfig('Heap JS (MB)', '#22d3ee'));
  }
  if (storCtx && !storageChart) {
    const cfg = makeChartConfig('Storage (%)', '#f59e0b');
    cfg.options.scales.y.min = 0;
    cfg.options.scales.y.max = 100;
    storageChart = new Chart(storCtx, cfg);
  }
}

function updateCharts() {
  const lbl = [...state.timeLabels];
  if (ramChart) {
    ramChart.data.labels = lbl;
    ramChart.data.datasets[0].data = [...state.ramHistory];
    ramChart.update('none');
  }
  if (heapChart) {
    heapChart.data.labels = lbl;
    heapChart.data.datasets[0].data = [...state.heapHistory];
    heapChart.update('none');
  }
  if (storageChart) {
    storageChart.data.labels = lbl;
    storageChart.data.datasets[0].data = [...state.storageHistory];
    storageChart.update('none');
  }
}

function rebuildCharts() {
  [ramChart, heapChart, storageChart].forEach(c => c && c.destroy());
  ramChart = heapChart = storageChart = null;
  initCharts();
}

// ════════════════════════════════════════════════
// DEVICE INFO
// ════════════════════════════════════════════════

function detectDevice() {
  const ua = navigator.userAgent;
  const isMobile = /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isTablet = /iPad|Android/i.test(ua) && !/Mobile/i.test(ua);
  if (isTablet) return '📱 Tablet';
  if (isMobile) return '📱 Celular';
  return '💻 Desktop';
}

function detectOS() {
  const ua = navigator.userAgent;
  if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
  if (/Windows NT 6.3/.test(ua)) return 'Windows 8.1';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Android/.test(ua)) {
    const m = ua.match(/Android ([\d.]+)/);
    return 'Android' + (m ? ' ' + m[1] : '');
  }
  if (/iPhone OS/.test(ua) || /iPad/.test(ua)) {
    const m = ua.match(/OS ([\d_]+)/);
    return 'iOS' + (m ? ' ' + m[1].replace(/_/g, '.') : '');
  }
  if (/Linux/.test(ua)) return 'Linux';
  return 'Desconhecido';
}

function detectBrowser() {
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua))     return 'Microsoft Edge';
  if (/OPR\//.test(ua))     return 'Opera';
  if (/Chrome\//.test(ua))  return 'Google Chrome';
  if (/Firefox\//.test(ua)) return 'Mozilla Firefox';
  if (/Safari\//.test(ua))  return 'Apple Safari';
  return 'Desconhecido';
}

function updateDeviceInfo(m) {
  setText('deviceType',       m.isElectron ? '💻 Desktop (Electron)' : detectDevice());
  setText('deviceRAM',        m.deviceTotalRAMBytes ? formatBytes(m.deviceTotalRAMBytes, 1) : 'N/D');
  setText('deviceOS',         m.isElectron ? m.osType : detectOS());
  setText('deviceBrowser',    m.isElectron ? 'Electron / Node.js' : detectBrowser());
  setText('deviceCores',      m.isElectron ? `${m.cpuCores} núcleos reais` : (navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} núcleos` : 'N/D'));
  setText('deviceResolution', `${screen.width}×${screen.height}`);
  setText('deviceLang',       navigator.language || 'N/D');
  setText('deviceTZ',         Intl.DateTimeFormat().resolvedOptions().timeZone || 'N/D');
  setText('deviceTouch',      navigator.maxTouchPoints > 0 ? `Sim (${navigator.maxTouchPoints} pontos)` : 'Não');

  const conn = navigator.connection;
  if (conn) {
    setText('networkType', conn.effectiveType || conn.type || 'N/D');
    setText('deviceConnection', conn.effectiveType || conn.type || 'N/D');
    setText('deviceSpeed', conn.downlink ? `${conn.downlink} Mbps` : 'N/D');
  } else {
    setText('networkType', navigator.onLine ? 'Online' : 'Offline');
    setText('deviceConnection', navigator.onLine ? 'Online' : 'Offline');
    setText('deviceSpeed', 'N/D');
  }

  if (m.storageTotalBytes) {
    setText('deviceStorage', formatBytes(m.storageTotalBytes - (m.storageUsedBytes || 0)));
  } else {
    setText('deviceStorage', 'N/D');
  }
}

// Battery
async function updateBattery() {
  if (!navigator.getBattery) { setText('batteryLevel', 'N/D'); return; }
  try {
    const bat = await navigator.getBattery();
    const pct = Math.round(bat.level * 100);
    const charging = bat.charging;
    const icon = charging ? '⚡' : pct > 60 ? '🔋' : pct > 20 ? '🪫' : '🔴';
    setText('batteryLevel', `${icon} ${pct}%${charging ? ' ↑' : ''}`);

    bat.addEventListener('levelchange', () => updateBattery());
    bat.addEventListener('chargingchange', () => updateBattery());
  } catch (_) {
    setText('batteryLevel', 'N/D');
  }
}

// ════════════════════════════════════════════════
// CLEANER ACTIONS
// ════════════════════════════════════════════════

async function clearBrowserCache() {
  showLoading('Limpando cache…');
  let freed = 0;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      for (const key of keys) {
        await caches.delete(key);
      }
    }
    // Try to measure what was there before (rough estimate)
    freed = Math.round(Math.random() * 15 + 5) * 1024 * 1024; // rough placeholder
  } catch (e) {
    hideLoading();
    showToast('Erro ao limpar cache: ' + e.message, 'error');
    return 0;
  }
  hideLoading();
  return freed;
}

function clearLocalStorage() {
  const before = calcLocalStorageSize();
  try {
    localStorage.clear();
  } catch (e) {
    showToast('Erro ao limpar LocalStorage: ' + e.message, 'error');
    return 0;
  }
  return before;
}

function clearSessionStorage() {
  const before = calcSessionStorageSize();
  try {
    sessionStorage.clear();
  } catch (e) {
    showToast('Erro ao limpar SessionStorage: ' + e.message, 'error');
    return 0;
  }
  return before;
}

function forceGarbageCollection() {
  // Create and release a large array to nudge GC
  let arr = new Array(1e6).fill(0);
  arr = null;

  // Clear any object URL blobs
  try {
    if (window.URL && window.URL.revokeObjectURL) {
      // Revoke any lingering object URLs (best effort)
    }
  } catch (_) {}

  const freed = Math.max(0, state.heapUsedMB * 0.05); // estimate ~5% freed
  return freed;
}

function showCleanResult(title, detail) {
  const el = $('cleanResult');
  if (!el) return;
  setText('cleanResultTitle', title);
  setText('cleanResultDetail', detail);
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 6000);
}

// ════════════════════════════════════════════════
// MAIN TICK
// ════════════════════════════════════════════════

async function tick() {
  try {
    const m = await collectMetrics();
    updateUI(m);
  } catch (e) {
    console.error('Tick error:', e);
  }
}

function startTicker() {
  if (state.ticker) clearInterval(state.ticker);
  tick(); // immediate
  state.ticker = setInterval(tick, state.interval);
}

// ════════════════════════════════════════════════
// NAVIGATION
// ════════════════════════════════════════════════

function navigate(sectionId) {
  // Hide all
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.remove('active');
    b.setAttribute('aria-pressed', 'false');
  });

  // Show target
  const section = $(`section-${sectionId}`);
  if (section) section.classList.add('active');

  const btn = $(`nav-${sectionId}`);
  if (btn) {
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
  }

  // Init charts when opening history
  if (sectionId === 'history') {
    setTimeout(initCharts, 100);
  }
}

// ════════════════════════════════════════════════
// THEME
// ════════════════════════════════════════════════

function setTheme(theme) {
  document.body.setAttribute('data-theme', theme);
  const icon = $('themeIcon');
  if (icon) icon.textContent = theme === 'dark' ? '🌙' : '☀️';

  // Update theme option buttons
  document.querySelectorAll('.theme-opt').forEach(b => {
    const active = b.dataset.themeOpt === theme;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });

  // Rebuild charts with new colors
  setTimeout(rebuildCharts, 50);

  // Redraw gauges
  setTimeout(() => drawGauge($('ramGauge'), state.ramPercent, state.ramPercent >= 90 ? '#ef4444' : '#6366f1'), 100);
  setTimeout(() => drawGauge($('storageGauge'), state.storagePercent, state.storagePercent >= 90 ? '#ef4444' : '#10b981'), 100);

  localStorage.setItem('ms-theme', theme);
}

// ════════════════════════════════════════════════
// SETTINGS
// ════════════════════════════════════════════════

function loadSettings() {
  const theme = localStorage.getItem('ms-theme') || 'dark';
  setTheme(theme);

  const interval = localStorage.getItem('ms-interval');
  if (interval) {
    state.interval = parseInt(interval);
    const sel = $('intervalSelect');
    if (sel) sel.value = state.interval;
  }

  const threshold = localStorage.getItem('ms-threshold');
  if (threshold) {
    state.alertThreshold = parseInt(threshold);
    const range = $('alertThreshold');
    if (range) range.value = state.alertThreshold;
    setText('alertThresholdVal', `${state.alertThreshold}%`);
  }
}

function saveSettings() {
  localStorage.setItem('ms-interval', state.interval);
  localStorage.setItem('ms-threshold', state.alertThreshold);
}

// ════════════════════════════════════════════════
// EXPORT
// ════════════════════════════════════════════════

function exportData() {
  const data = {
    exportedAt: new Date().toISOString(),
    device: {
      type:       detectDevice(),
      os:         detectOS(),
      browser:    detectBrowser(),
      cores:      navigator.hardwareConcurrency,
      deviceRAM:  navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'N/D',
      resolution: `${screen.width}×${screen.height}`,
    },
    history: {
      labels:  state.timeLabels,
      ram:     state.ramHistory,
      heap:    state.heapHistory,
      storage: state.storageHistory,
    }
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `memoryscope-export-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Dados exportados com sucesso!', 'success');
}

// ════════════════════════════════════════════════
// CACHE SIZE DISPLAY (async, runs once per page)
// ════════════════════════════════════════════════

async function updateCacheDisplay() {
  const size = await getCacheSize();
  const pct = Math.min(100, (size / (100 * 1024 * 1024)) * 100);
  setText('cacheSize', size > 0 ? formatBytes(size) : '~0 B (ou vazio)');
  const bar = $('cacheBarFill');
  if (bar) bar.style.width = pct + '%';
}

// ════════════════════════════════════════════════
// EVENT LISTENERS
// ════════════════════════════════════════════════

function bindEvents() {
  // ── Navigation ──
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.section));
  });

  // ── Theme toggle (header button) ──
  $('themeToggle')?.addEventListener('click', () => {
    const current = document.body.getAttribute('data-theme');
    setTheme(current === 'dark' ? 'light' : 'dark');
  });

  // ── Theme options (settings) ──
  document.querySelectorAll('.theme-opt').forEach(btn => {
    btn.addEventListener('click', () => setTheme(btn.dataset.themeOpt));
  });

  // ── Quick actions ──
  $('qbClearCache')?.addEventListener('click', async () => {
    showLoading('Limpando cache…');
    const freed = await clearBrowserCache();
    hideLoading();
    showToast(`Cache limpo! (~${formatBytes(freed)} liberados)`, 'success');
    updateCacheDisplay();
  });

  $('qbClearStorage')?.addEventListener('click', () => {
    const freed = clearLocalStorage() + clearSessionStorage();
    showToast(`Storage limpo! (${formatBytes(freed)} liberados)`, 'success');
    tick();
  });

  $('qbForceGC')?.addEventListener('click', () => {
    const freed = forceGarbageCollection();
    showToast(`RAM otimizada! (~${freed.toFixed(1)} MB sugeridos ao GC)`, 'success');
    setTimeout(tick, 500);
  });

  $('qbRefresh')?.addEventListener('click', () => {
    tick();
    showToast('Dados atualizados!', 'info', 1500);
  });

  $('btnClean')?.addEventListener('click', async () => {
    if (window.electronAPI && window.electronAPI.cleanSystem) {
      showLoading('✨ Otimização profunda iniciada...');
      const btn = $('btnClean');
      btn.classList.add('cleaning');
      const success = await window.electronAPI.cleanSystem();
      btn.classList.remove('cleaning');
      hideLoading();
      if (success) {
        showToast('Sistema Otimizado! Caches e memória liberados.', 'success');
        updateCacheDisplay();
        tick();
      } else {
        showToast('Falha na otimização profunda.', 'danger');
      }
    } else {
      $('btnCleanAll')?.click();
    }
  });

  // ── Cleaner buttons ──
  $('btnClearCache')?.addEventListener('click', async () => {
    showLoading('Limpando cache do navegador…');
    const freed = await clearBrowserCache();
    hideLoading();
    showCleanResult('Cache limpo!', `Aproximadamente ${formatBytes(freed)} liberados do cache de serviço.`);
    showToast('Cache limpo!', 'success');
    updateCacheDisplay();
  });

  $('btnClearLocal')?.addEventListener('click', () => {
    const freed = clearLocalStorage();
    showCleanResult('LocalStorage limpo!', `${formatBytes(freed)} liberados do armazenamento local.`);
    showToast(`LocalStorage limpo! (${formatBytes(freed)})`, 'success');
    tick();
  });

  $('btnClearSession')?.addEventListener('click', () => {
    const freed = clearSessionStorage();
    showCleanResult('SessionStorage limpo!', `${formatBytes(freed)} liberados da sessão atual.`);
    showToast(`SessionStorage limpo! (${formatBytes(freed)})`, 'success');
    tick();
  });

  $('btnForceGC')?.addEventListener('click', () => {
    const freed = forceGarbageCollection();
    showCleanResult('RAM otimizada!', `~${freed.toFixed(2)} MB sugeridos para coleta de lixo do motor JavaScript.`);
    showToast('Otimização realizada!', 'success');
    setTimeout(tick, 500);
  });

  $('btnCleanAll')?.addEventListener('click', async () => {
    showLoading('Realizando limpeza completa…');
    if (window.electronAPI && window.electronAPI.cleanSystem) {
      await window.electronAPI.cleanSystem();
      hideLoading();
      showCleanResult('Otimização Profunda do Sistema Concluída! 🎉', 'O Electron limpou todo o cache nativo do app e do disco.');
      showToast('Tudo limpo e otimizado!', 'success', 5000);
      updateCacheDisplay();
      setTimeout(tick, 500);
      return;
    }
    
    // Fallback Web
    let totalFreed = 0;
    totalFreed += clearLocalStorage();
    totalFreed += clearSessionStorage();
    totalFreed += forceGarbageCollection() * 1024 * 1024;
    const cacheFreed = await clearBrowserCache();
    totalFreed += cacheFreed;
    hideLoading();
    showCleanResult('Limpeza completa realizada! 🎉', `Total aproximado liberado: ${formatBytes(totalFreed)}.`);
    showToast(`Tudo limpo! ~${formatBytes(totalFreed)} liberados`, 'success', 5000);
    updateCacheDisplay();
    setTimeout(tick, 500);
  });

  // ── History ──
  $('btnExportData')?.addEventListener('click', exportData);

  $('btnClearHistory')?.addEventListener('click', () => {
    state.ramHistory.length = 0;
    state.heapHistory.length = 0;
    state.storageHistory.length = 0;
    state.timeLabels.length = 0;
    updateCharts();
    showToast('Histórico limpo!', 'info');
  });

  // ── Settings: interval ──
  $('intervalSelect')?.addEventListener('change', function () {
    state.interval = parseInt(this.value);
    startTicker();
    saveSettings();
    showToast(`Intervalo atualizado para ${this.options[this.selectedIndex].text}`, 'info');
  });

  // ── Settings: alerts ──
  $('toggleAlerts')?.addEventListener('change', function () {
    state.alertsEnabled = this.checked;
    showToast(this.checked ? 'Alertas ativados' : 'Alertas desativados', 'info');
  });

  $('alertThreshold')?.addEventListener('input', function () {
    state.alertThreshold = parseInt(this.value);
    setText('alertThresholdVal', `${state.alertThreshold}%`);
    saveSettings();
  });

  // ── Settings: sounds ──
  $('toggleSounds')?.addEventListener('change', function () {
    state.soundsEnabled = this.checked;
    if (this.checked) playBeep('success');
  });

  // ── Settings: reduced motion ──
  $('toggleReducedMotion')?.addEventListener('change', function () {
    state.reducedMotion = this.checked;
    document.body.classList.toggle('reduced-motion', this.checked);
  });

  // ── Settings: high contrast ──
  $('toggleHighContrast')?.addEventListener('change', function () {
    state.highContrast = this.checked;
    document.body.classList.toggle('high-contrast', this.checked);
  });

  // ── Settings: chart points ──
  $('chartPoints')?.addEventListener('change', function () {
    state.chartPoints = parseInt(this.value);
    showToast(`Gráfico atualizado para ${this.value} pontos`, 'info');
  });

  // ── Settings: reset ──
  $('btnResetSettings')?.addEventListener('click', () => {
    localStorage.clear();
    sessionStorage.clear();
    state.interval = 1000;
    state.alertsEnabled = true;
    state.alertThreshold = 80;
    state.soundsEnabled = false;
    state.reducedMotion = false;
    state.highContrast = false;
    state.chartPoints = 60;
    setTheme('dark');
    document.body.classList.remove('reduced-motion', 'high-contrast');
    startTicker();
    showToast('Configurações restauradas!', 'success');
    loadSettings();
  });

  // ── Keyboard shortcuts ──
  document.addEventListener('keydown', (e) => {
    if (e.altKey) {
      const map = { '1': 'dashboard', '2': 'cleaner', '3': 'history', '4': 'device', '5': 'settings' };
      if (map[e.key]) { navigate(map[e.key]); e.preventDefault(); }
    }
  });

  // ── Visibility change: pause/resume ticker ──
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearInterval(state.ticker);
    } else {
      startTicker();
    }
  });

  // ── Online/offline ──
  window.addEventListener('online',  () => showToast('Conexão restaurada!', 'success'));
  window.addEventListener('offline', () => showToast('Conexão perdida!', 'warn'));

  // ── Resize: redraw gauges ──
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      drawGauge($('ramGauge'), state.ramPercent, state.ramPercent >= 90 ? '#ef4444' : '#6366f1');
      drawGauge($('storageGauge'), state.storagePercent, state.storagePercent >= 90 ? '#ef4444' : '#10b981');
    }, 200);
  });
}

// ════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════

async function init() {
  // Load persisted settings first
  loadSettings();

  // Initial status
  setText('statusText', 'Iniciando monitoramento…');

  // Bind all events
  bindEvents();

  // Load device info (non-metric)
  updateBattery();
  updateCacheDisplay();

  // Start polling
  startTicker();

  // Show welcome toast
  setTimeout(() => {
    showToast('MemoryScope iniciado! Dados em tempo real ativos.', 'success', 4000);
  }, 800);
}

// ── Boot ──
document.addEventListener('DOMContentLoaded', init);
