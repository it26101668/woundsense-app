// WoundSense Doctor Dashboard - Client Logic

const socket = io();
let currentPatients = {};
let activeModalPatientId = null;
let trendChart = null;

// Device (ESP32) offline threshold - see patient.js for full explanation.
// Firmware sends every 15 seconds, so 45 seconds = 3 missed cycles before
// flagging offline, which catches a real disconnect quickly without
// false-flagging on a single delayed network request.
const DEVICE_OFFLINE_THRESHOLD_SECONDS = 45;

// ---------- AUTH CHECK ----------
fetch('/api/me', { credentials: 'include' })
  .then(res => {
    if (!res.ok) { window.location.href = '/login.html'; return; }
    return res.json();
  })
  .then(user => {
    if (user) document.getElementById('doctor-name').textContent = user.name;
  });

document.getElementById('logout-btn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST', credentials: 'include' });
  window.location.href = '/login.html';
});

// ---------- DASHBOARD (browser <-> server) CONNECTION STATUS ----------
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
  currentPatients = patients;
  renderPatientList();
});

socket.on('reading-update', (data) => {
  currentPatients[data.patientId] = data;
  renderPatientList();
  if (activeModalPatientId === data.patientId) renderModal(data.patientId);
});

socket.on('alert', (alertData) => {
  showToast(alertData);
});

socket.on('note-added', (data) => {
  if (currentPatients[data.patientId]) {
    if (!currentPatients[data.patientId].doctorNotes) currentPatients[data.patientId].doctorNotes = [];
    currentPatients[data.patientId].doctorNotes.unshift(data.entry);
    if (activeModalPatientId === data.patientId) renderNotes(data.patientId);
  }
});

socket.on('alert-acknowledged', (data) => {
  if (currentPatients[data.patientId]) {
    currentPatients[data.patientId].acknowledged = true;
    renderPatientList();
  }
});

// ---------- SEARCH ----------
document.getElementById('search-box').addEventListener('input', renderPatientList);

// ---------- DEVICE (ESP32) STATUS CHECK ----------
// Returns true if this specific patient's device hasn't reported in
// longer than the threshold - i.e. their ESP32 is disconnected, dead
// battery, out of WiFi range, or switched off. This is checked fresh
// every render AND on a timer (see setInterval below), so a device
// that goes silent is flagged within seconds, not minutes.
function isDeviceOffline(lastSeen) {
  if (!lastSeen) return true;
  const diffSeconds = (Date.now() - new Date(lastSeen).getTime()) / 1000;
  return diffSeconds > DEVICE_OFFLINE_THRESHOLD_SECONDS;
}

// ---------- RENDER PATIENT LIST (sorted by severity, filtered by search) ----------
function renderPatientList() {
  const list = document.getElementById('patient-list');
  const searchTerm = document.getElementById('search-box').value.toLowerCase();
  list.innerHTML = '';

  const statusNames = ['normal', 'warning', 'critical'];
  const statusLabels = ['Stable', 'Warning', 'Critical'];

  let patientArray = Object.keys(currentPatients)
    .filter(id => currentPatients[id].latest && Object.keys(currentPatients[id].latest).length > 0)
    .map(id => ({ id, ...currentPatients[id] }));

  if (searchTerm) {
    patientArray = patientArray.filter(p => p.name.toLowerCase().includes(searchTerm));
  }

  // Sort: offline devices don't get bumped above critical patients, but
  // among equal severity, offline devices are worth surfacing too since
  // "we've lost contact with this patient's device" needs attention
  patientArray.sort((a, b) => {
    const statusDiff = (b.latest.alertStatus || 0) - (a.latest.alertStatus || 0);
    if (statusDiff !== 0) return statusDiff;
    return a.name.localeCompare(b.name);
  });

  document.getElementById('patient-count').textContent =
    `${patientArray.length} patient${patientArray.length !== 1 ? 's' : ''}`;

  patientArray.forEach((patient) => {
    const status = statusNames[patient.latest.alertStatus] || 'normal';
    const statusLabel = statusLabels[patient.latest.alertStatus] || 'Stable';
    const offline = isDeviceOffline(patient.lastSeen);

    const card = document.createElement('div');
    card.className = `patient-card ${status} ${offline ? 'offline' : ''}`;
    card.innerHTML = `
      <div class="patient-card-header">
        <span class="patient-name">${patient.name}</span>
        <div class="badge-row">
          ${offline ? '<span class="status-pill offline">⚠ Device Offline</span>' : '<span class="status-pill device-ok">● Device OK</span>'}
          ${patient.latest.possibleFever ? '<span class="status-pill fever">Fever?</span>' : ''}
          <span class="status-pill ${status}">${statusLabel}</span>
        </div>
      </div>
      <div class="patient-metrics">
        <div>Temp: <strong>${patient.latest.woundTemp?.toFixed(1) ?? '--'}°C</strong></div>
        <div>Moisture: <strong>${patient.latest.moisture ?? '--'}%</strong></div>
        <div>SpO2: <strong>${patient.latest.spo2 ?? '--'}%</strong></div>
        <div>HR: <strong>${patient.latest.heartRate ?? '--'} bpm</strong></div>
      </div>
      <p class="patient-timestamp">Last reading: ${formatRelativeTime(patient.lastSeen)}</p>
    `;
    card.addEventListener('click', () => openModal(patient.id));
    list.appendChild(card);
  });

  if (patientArray.length === 0) {
    list.innerHTML = '<p style="color:#8895ab">No patients match your search.</p>';
  }
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'Never';
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec} sec ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr ago`;
  return new Date(isoString).toLocaleString();
}

// ---------- MODAL ----------
const modal = document.getElementById('detail-modal');
document.getElementById('modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

function openModal(patientId) {
  activeModalPatientId = patientId;
  modal.classList.remove('hidden');
  renderModal(patientId);
  renderNotes(patientId);
}

function closeModal() {
  modal.classList.add('hidden');
  activeModalPatientId = null;
  if (trendChart) { trendChart.destroy(); trendChart = null; }
}

function renderModal(patientId) {
  const patient = currentPatients[patientId];
  if (!patient) return;

  document.getElementById('modal-patient-name').textContent = patient.name;
  document.getElementById('modal-temp').textContent = patient.latest.woundTemp?.toFixed(1) ?? '--';
  document.getElementById('modal-ref-temp').textContent = patient.latest.referenceTemp?.toFixed(1) ?? '--';
  document.getElementById('modal-moisture').textContent = patient.latest.moisture ?? '--';
  document.getElementById('modal-spo2').textContent = patient.latest.spo2 ?? '--';
  document.getElementById('modal-hr').textContent = patient.latest.heartRate ?? '--';
  document.getElementById('modal-battery').textContent = patient.latest.battery ?? '--';

  const statusMessages = ['All readings normal', 'Warning — elevated readings', 'Critical — immediate attention required'];
  const statusClasses = ['status-normal', 'status-warning', 'status-critical'];
  const banner = document.getElementById('modal-status-banner');
  banner.className = 'status-banner ' + statusClasses[patient.latest.alertStatus || 0];
  document.getElementById('modal-status-text').textContent = statusMessages[patient.latest.alertStatus || 0];

  document.getElementById('fever-flag').classList.toggle('hidden', !patient.latest.possibleFever);

  const deviceOffline = isDeviceOffline(patient.lastSeen);
  const deviceFlag = document.getElementById('modal-device-flag');
  if (deviceFlag) {
    deviceFlag.classList.toggle('hidden', !deviceOffline);
    if (deviceOffline) {
      deviceFlag.textContent = `⚠ Device has not reported since ${formatRelativeTime(patient.lastSeen)} — readings below may be stale.`;
    }
  }

  const ackBtn = document.getElementById('acknowledge-btn');
  ackBtn.style.display = patient.latest.alertStatus > 0 && !patient.acknowledged ? 'block' : 'none';
  ackBtn.onclick = () => acknowledgeAlert(patientId);

  renderTrendChart(patient.history || []);
}

function renderTrendChart(history) {
  const canvas = document.getElementById('trend-chart');
  if (trendChart) trendChart.destroy();

  const last20 = history.slice(-20);
  const labels = last20.map((_, i) => i + 1);
  const temps = last20.map(h => h.woundTemp);

  trendChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Wound Temp (°C)',
        data: temps,
        borderColor: '#2e6ab5',
        backgroundColor: 'rgba(46,106,181,0.1)',
        fill: true,
        tension: 0.3,
        pointRadius: 2
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: { y: { suggestedMin: 34, suggestedMax: 40 } }
    }
  });
}

function acknowledgeAlert(patientId) {
  fetch(`/api/patients/${patientId}/acknowledge`, { method: 'POST', credentials: 'include' })
    .then(() => {
      document.getElementById('acknowledge-btn').style.display = 'none';
    });
}

// ---------- NOTES ----------
function renderNotes(patientId) {
  const patient = currentPatients[patientId];
  const notesList = document.getElementById('notes-list');
  const notes = patient.doctorNotes || [];

  if (notes.length === 0) {
    notesList.innerHTML = '<p class="no-notes">No notes yet.</p>';
    return;
  }

  notesList.innerHTML = notes.map(n => `
    <div class="note-item">
      <p class="note-text">${escapeHtml(n.note)}</p>
      <p class="note-meta">${n.author} · ${new Date(n.timestamp).toLocaleString()}</p>
    </div>
  `).join('');
}

document.getElementById('add-note-btn').addEventListener('click', addNote);
document.getElementById('note-input').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') addNote();
});

function addNote() {
  const input = document.getElementById('note-input');
  const note = input.value.trim();
  if (!note || !activeModalPatientId) return;

  fetch(`/api/patients/${activeModalPatientId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ note })
  }).then(() => { input.value = ''; });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---------- TOASTS ----------
function showToast(alertData) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const level = alertData.alertStatus === 2 ? '' : 'warning';
  toast.className = `toast ${level}`;
  const label = alertData.alertStatus === 2 ? 'CRITICAL' : 'WARNING';
  toast.innerHTML = `<strong>${label}</strong> — ${alertData.patientName}: ${alertData.woundTemp?.toFixed(1)}°C, ${alertData.moisture}% moisture`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 8000);
}

// Refresh the whole list every 5 seconds even without new data - this is
// what makes device "Offline" badges appear promptly once the threshold
// passes, rather than only updating when a new reading comes in
setInterval(renderPatientList, 5000);
