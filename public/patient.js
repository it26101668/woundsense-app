// WoundSense Patient Dashboard - Client Logic

const socket = io();
let myPatientId = null;
let myPatientData = null;

// Device (ESP32) offline threshold. Firmware sends every 15 seconds, so
// 45 seconds (3 missed cycles) gives a little buffer for network hiccups
// while still catching a real disconnect quickly - much faster than the
// old 15-minute check, which was too slow to be useful for testing/demo.
const DEVICE_OFFLINE_THRESHOLD_SECONDS = 45;
const BATTERY_WARNING_PCT = 30;

// ---------- AUTH CHECK ----------
fetch('/api/me', { credentials: 'include' })
  .then(res => {
    if (!res.ok) { window.location.href = '/login.html'; return; }
    return res.json();
  })
  .then(user => {
    if (user) myPatientId = user.patientId;
  });

document.getElementById('logout-btn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST', credentials: 'include' });
  window.location.href = '/login.html';
});

// ---------- DASHBOARD (browser <-> server) CONNECTION STATUS ----------
// This shows whether YOUR BROWSER is connected to the server - separate
// from whether the ESP32 device itself is sending data (see device
// status section below).
const connStatus = document.getElementById('conn-status');
socket.on('connect', () => {
  connStatus.classList.add('connected');
  connStatus.innerHTML = '<span class="dot"></span> Live';
});
socket.on('disconnect', () => {
  connStatus.classList.remove('connected');
  connStatus.innerHTML = '<span class="dot"></span> Disconnected';
});

// ---------- DATA HANDLING ----------
socket.on('initial-data', (patients) => {
  const id = Object.keys(patients)[0];
  if (id) {
    myPatientId = id;
    myPatientData = patients[id];
    renderPatientView();
  }
});

socket.on('reading-update', (data) => {
  if (data.patientId === myPatientId) {
    myPatientData = data;
    renderPatientView();
  }
});

socket.on('alert', (alertData) => {
  if (alertData.patientId === myPatientId) {
    sendBrowserNotification(alertData);
  }
});

// ---------- RENDER ----------
function renderPatientView() {
  if (!myPatientData || !myPatientData.latest || Object.keys(myPatientData.latest).length === 0) return;

  document.getElementById('patient-detail-name').textContent = myPatientData.name;
  document.getElementById('m-temp').textContent = myPatientData.latest.woundTemp?.toFixed(1) ?? '--';
  document.getElementById('m-moisture').textContent = myPatientData.latest.moisture ?? '--';
  document.getElementById('m-spo2').textContent = myPatientData.latest.spo2 ?? '--';
  document.getElementById('m-hr').textContent = myPatientData.latest.heartRate ?? '--';

  const battery = myPatientData.latest.battery ?? 0;
  document.getElementById('battery-fill').style.width = battery + '%';
  document.getElementById('battery-pct').textContent = battery + '%';
  document.getElementById('battery-warning').classList.toggle('hidden', battery > BATTERY_WARNING_PCT);

  document.getElementById('last-updated').textContent = 'Last updated: ' + formatTime(myPatientData.latest.timestamp);

  const alertStatus = myPatientData.latest.alertStatus || 0;
  const statusMessages = [
    'All readings normal',
    'Warning — elevated readings detected, please monitor closely',
    'Critical — please contact your doctor immediately'
  ];
  const statusClasses = ['status-normal', 'status-warning', 'status-critical'];

  const banner = document.getElementById('patient-status-banner');
  banner.className = 'status-banner ' + statusClasses[alertStatus];
  document.getElementById('patient-status-text').textContent = statusMessages[alertStatus];

  document.getElementById('call-doctor-box').classList.toggle('hidden', alertStatus < 2);

  checkDeviceStatus();
}

// ---------- DEVICE (ESP32) CONNECTION STATUS ----------
// This is what the user actually asked for: a fast, clear indicator of
// whether the physical ESP32 device is currently sending data - not to
// be confused with the browser/server "Live" status above. A patient
// could have the app open (browser connected fine) while their actual
// wearable device has died, lost WiFi, or been switched off - this is
// the check that catches that specific situation.
function checkDeviceStatus() {
  const badge = document.getElementById('device-status-badge');
  const offlineBanner = document.getElementById('offline-banner');

  if (!myPatientData || !myPatientData.lastSeen) {
    badge.className = 'device-badge unknown';
    badge.innerHTML = '<span class="dot"></span> Device: No data yet';
    offlineBanner.classList.add('hidden');
    return;
  }

  const diffSeconds = (Date.now() - new Date(myPatientData.lastSeen).getTime()) / 1000;

  if (diffSeconds > DEVICE_OFFLINE_THRESHOLD_SECONDS) {
    badge.className = 'device-badge offline';
    badge.innerHTML = '<span class="dot"></span> Device: Disconnected';
    document.getElementById('offline-time').textContent = formatRelativeTime(myPatientData.lastSeen);
    offlineBanner.classList.remove('hidden');
  } else {
    badge.className = 'device-badge online';
    badge.innerHTML = '<span class="dot"></span> Device: Connected';
    offlineBanner.classList.add('hidden');
  }
}

function formatTime(isoString) {
  if (!isoString) return '--';
  return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatRelativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return `${diffSec} seconds ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} hours ago`;
}

// ---------- BROWSER NOTIFICATIONS ----------
const notifPermissionBox = document.getElementById('notif-permission-box');
const enableNotifBtn = document.getElementById('enable-notif-btn');

function updateNotifBoxVisibility() {
  if (!('Notification' in window)) { notifPermissionBox.style.display = 'none'; return; }
  notifPermissionBox.style.display = Notification.permission === 'granted' ? 'none' : 'flex';
}

enableNotifBtn.addEventListener('click', () => {
  Notification.requestPermission().then((permission) => {
    updateNotifBoxVisibility();
    if (permission === 'granted') {
      new Notification('WoundSense', { body: 'Notifications enabled.' });
    }
  });
});

function sendBrowserNotification(alertData) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const title = alertData.alertStatus === 2 ? 'WoundSense - Critical Alert' : 'WoundSense - Warning';
  const body = alertData.alertStatus === 2
    ? `Critical wound temperature detected (${alertData.woundTemp?.toFixed(1)}°C). Contact your doctor immediately.`
    : `Wound temperature elevated (${alertData.woundTemp?.toFixed(1)}°C). Please monitor closely.`;
  new Notification(title, { body });
}

updateNotifBoxVisibility();

// Re-check device status every 5 seconds even without new data arriving -
// this is what makes the "Disconnected" state appear promptly once the
// threshold passes, rather than only updating when a new reading comes in
setInterval(checkDeviceStatus, 5000);
