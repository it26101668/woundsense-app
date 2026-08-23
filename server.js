// WoundSense Backend Server
// Receives sensor data from ESP32, stores it in memory, pushes live
// updates via Socket.io, and enforces role-based login (doctor / patient)

const express = require('express');
const http = require('http');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const SESSION_SECRET = 'woundsense-dev-secret-change-this-in-production';

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const sessionMiddleware = session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
});
app.use(sessionMiddleware);

io.engine.use(sessionMiddleware);

// ---------- USERS (in-memory) ----------
const users = [
  {
    username: 'doctor',
    passwordHash: bcrypt.hashSync('doctor123', 10),
    role: 'doctor',
    name: 'Dr. Fernando'
  },
  {
    username: 'patient1',
    passwordHash: bcrypt.hashSync('patient123', 10),
    role: 'patient',
    name: 'Nimal Perera',
    patientId: 'patient-001'
  }
];

// ---------- IN-MEMORY SENSOR DATA STORAGE ----------
const MAX_HISTORY = 200;

let patients = {
  'patient-001': {
    name: 'Nimal Perera',
    latest: {
      woundTemp: 36.4,
      referenceTemp: 36.2,
      moisture: 42,
      spo2: 98,
      heartRate: 74,
      battery: 87,
      alertStatus: 0,
      timestamp: new Date().toISOString()
    },
    history: [],
    lastSeen: new Date().toISOString(),
    doctorNotes: []
  }
};

const THRESHOLDS = {
  tempWarning: 37.8,
  tempCritical: 38.5,
  moistureWarning: 60,
  moistureCritical: 80,

  // NEW - instant override thresholds. If a single RAW reading (not the
  // rolling average) is this extreme, skip the averaging delay entirely
  // and go straight to Critical. A genuinely dangerous single reading
  // should never have to wait ~60-75 seconds for the average to catch up.
  tempInstantCritical: 39.5,
  moistureInstantCritical: 95
};

// Rolling average window per patient (in memory, resets on server restart)
const rollingWindows = {};
const ROLLING_SIZE = 5;

function updateRollingAverage(patientId, newTemp) {
  if (!rollingWindows[patientId]) {
    rollingWindows[patientId] = Array(ROLLING_SIZE).fill(newTemp);
  }
  rollingWindows[patientId].push(newTemp);
  rollingWindows[patientId].shift();
  const sum = rollingWindows[patientId].reduce((a, b) => a + b, 0);
  return sum / ROLLING_SIZE;
}

// UPDATED - now takes the raw (unaveraged) temp and moisture too, so it
// can apply the instant-override rule alongside the normal averaged check
function calculateAlertStatus(reading, rawTemp, rawMoisture) {
  // Instant override - bypasses the rolling average entirely for
  // genuinely extreme single readings
  if (rawTemp >= THRESHOLDS.tempInstantCritical || rawMoisture >= THRESHOLDS.moistureInstantCritical) {
    return 2;
  }

  // Normal path - uses the smoothed rolling average to avoid false
  // alarms from brief touch/environmental spikes
  if (reading.woundTemp >= THRESHOLDS.tempCritical || reading.moisture >= THRESHOLDS.moistureCritical) {
    return 2;
  }
  if (reading.woundTemp >= THRESHOLDS.tempWarning || reading.moisture >= THRESHOLDS.moistureWarning) {
    return 1;
  }
  return 0;
}

function checkFeverPattern(woundTemp, referenceTemp) {
  const delta = woundTemp - referenceTemp;
  if (referenceTemp >= 37.5 && delta < 1.0) {
    return true;
  }
  return false;
}

// ---------- AUTH MIDDLEWARE ----------
function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.user || req.session.user.role !== role) {
      return res.status(403).json({ error: 'Access denied' });
    }
    next();
  };
}

// ---------- AUTH ROUTES ----------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = users.find(u => u.username === username);

  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  req.session.user = {
    username: user.username,
    role: user.role,
    name: user.name,
    patientId: user.patientId || null
  };

  res.json({ success: true, role: user.role, name: user.name });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

app.get('/api/me', (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  res.json(req.session.user);
});

// ---------- PROTECTED PAGE ROUTES ----------
app.get('/', (req, res) => {
  if (!req.session.user) {
    return res.redirect('/login.html');
  }
  if (req.session.user.role === 'doctor') {
    return res.redirect('/doctor.html');
  }
  return res.redirect('/patient.html');
});

app.get('/doctor.html', (req, res, next) => {
  if (!req.session.user || req.session.user.role !== 'doctor') {
    return res.redirect('/login.html');
  }
  next();
});

app.get('/patient.html', (req, res, next) => {
  if (!req.session.user || req.session.user.role !== 'patient') {
    return res.redirect('/login.html');
  }
  next();
});

app.use(express.static('public'));

// ---------- SENSOR DATA ROUTES ----------
app.post('/api/reading/:patientId', (req, res) => {
  const { patientId } = req.params;
  const { woundTemp, referenceTemp, moisture, spo2, heartRate, battery } = req.body;

  if (!patients[patientId]) {
    patients[patientId] = { name: `Patient ${patientId}`, latest: {}, history: [], lastSeen: null, doctorNotes: [] };
  }

  const rawTemp = parseFloat(woundTemp);
  const rawMoisture = parseInt(moisture);
  const rollingAvgTemp = updateRollingAverage(patientId, rawTemp);

  const reading = {
    woundTemp: rollingAvgTemp,
    rawTemp: rawTemp,
    referenceTemp: parseFloat(referenceTemp),
    moisture: rawMoisture,
    spo2: parseInt(spo2),
    heartRate: parseInt(heartRate),
    battery: parseInt(battery),
    alertStatus: 0,
    possibleFever: checkFeverPattern(rawTemp, parseFloat(referenceTemp)),
    timestamp: new Date().toISOString()
  };

  reading.alertStatus = calculateAlertStatus(reading, rawTemp, rawMoisture);

  patients[patientId].latest = reading;
  patients[patientId].lastSeen = reading.timestamp;
  patients[patientId].history.push(reading);
  if (patients[patientId].history.length > MAX_HISTORY) {
    patients[patientId].history.shift();
  }

  io.emit('reading-update', { patientId, ...patients[patientId] });

  if (reading.alertStatus > 0) {
    io.emit('alert', {
      patientId,
      patientName: patients[patientId].name,
      alertStatus: reading.alertStatus,
      woundTemp: reading.woundTemp,
      moisture: reading.moisture,
      possibleFever: reading.possibleFever,
      timestamp: reading.timestamp
    });
  }

  console.log(`[${new Date().toLocaleTimeString()}] Reading from ${patientId}: rawTemp=${rawTemp}C avgTemp=${reading.woundTemp.toFixed(1)}C moisture=${reading.moisture}% status=${reading.alertStatus}`);

  res.json({ success: true, alertStatus: reading.alertStatus });
});

app.get('/api/patients', requireLogin, requireRole('doctor'), (req, res) => {
  res.json(patients);
});

app.get('/api/patients/:patientId', requireLogin, (req, res) => {
  const { patientId } = req.params;
  if (req.session.user.role === 'patient' && req.session.user.patientId !== patientId) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const patient = patients[patientId];
  if (!patient) return res.status(404).json({ error: 'Patient not found' });
  res.json(patient);
});

app.post('/api/patients/:patientId/notes', requireLogin, requireRole('doctor'), (req, res) => {
  const { patientId } = req.params;
  const { note } = req.body;
  if (!patients[patientId]) return res.status(404).json({ error: 'Patient not found' });

  const entry = { note, author: req.session.user.name, timestamp: new Date().toISOString() };
  patients[patientId].doctorNotes.unshift(entry);
  io.emit('note-added', { patientId, entry });

  res.json({ success: true, entry });
});

app.post('/api/patients/:patientId/acknowledge', requireLogin, requireRole('doctor'), (req, res) => {
  const { patientId } = req.params;
  if (!patients[patientId]) return res.status(404).json({ error: 'Patient not found' });

  patients[patientId].acknowledged = true;
  patients[patientId].acknowledgedBy = req.session.user.name;
  patients[patientId].acknowledgedAt = new Date().toISOString();

  io.emit('alert-acknowledged', { patientId, by: req.session.user.name });
  res.json({ success: true });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ---------- SOCKET.IO CONNECTION ----------
io.on('connection', (socket) => {
  const sessionUser = socket.request.session?.user;
  console.log('Dashboard connected:', socket.id, sessionUser ? `(${sessionUser.role})` : '(no session)');

  if (!sessionUser) {
    socket.disconnect();
    return;
  }

  if (sessionUser.role === 'doctor') {
    socket.emit('initial-data', patients);
  } else if (sessionUser.role === 'patient') {
    socket.emit('initial-data', { [sessionUser.patientId]: patients[sessionUser.patientId] });
  }

  socket.on('disconnect', () => {
    console.log('Dashboard disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`WoundSense server running on port ${PORT}`);
  console.log(`Dashboard: http://localhost:${PORT}`);
  console.log(`ESP32 should POST readings to: http://<your-ip>:${PORT}/api/reading/patient-001`);
  console.log('');
  console.log('Test accounts:');
  console.log('  Doctor  -> username: doctor   password: doctor123');
  console.log('  Patient -> username: patient1 password: patient123');
});
