// WoundSense Patient Dashboard - Client Logic

const socket = io();
let myPatientId = null;
let myPatientData = null;

const OFFLINE_THRESHOLD_MINUTES = 15;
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

// ---------- CONNECTION STATUS ----------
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

  checkOfflineStatus();
}

function checkOfflineStatus() {
  const offlineBanner = document.getElementById('offline-banner');
  if (!myPatientData || !myPatientData.lastSeen) {
    offlineBanner.classList.add('hidden');
    return;
  }
  const diffMinutes = (Date.now() - new Date(myPatientData.lastSeen).getTime()) / 60000;
  if (diffMinutes > OFFLINE_THRESHOLD_MINUTES) {
    document.getElementById('offline-time').textContent = formatRelativeTime(myPatientData.lastSeen);
    offlineBanner.classList.remove('hidden');
  } else {
    offlineBanner.classList.add('hidden');
  }
}

function formatTime(isoString) {
  if (!isoString) return '--';
  return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatRelativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffMin = Math.floor(diffMs / 60000);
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

// Refresh offline check every 30 seconds even without new data
setInterval(checkOfflineStatus, 30000);
