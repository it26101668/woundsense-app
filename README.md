# WoundSense Dashboard (Node.js Backend)

A real-time IoT dashboard for the WoundSense wound monitoring device.
Built with Express, Socket.io, and browser push notifications.

## What this includes

- **server.js** — Express backend that receives sensor readings from the ESP32-S3 and broadcasts them live
- **public/** — the web dashboard (doctor view + patient view)
- In-memory storage — no database needed for the prototype stage
- Browser push notifications — no Firebase account needed, works natively in Chrome/Edge on desktop and Android

## Running it locally (for testing)

1. Make sure you have Node.js installed (v18 or later): https://nodejs.org
2. Open a terminal in this folder
3. Run:
   ```
   npm install
   npm start
   ```
4. Open your browser to `http://localhost:3000`
5. You should see the dashboard load with a "Live" connection status

## Testing without real hardware yet

You can simulate a sensor reading using this command in a second terminal
while the server is running:

```
curl -X POST http://localhost:3000/api/reading/patient-001 \
  -H "Content-Type: application/json" \
  -d '{"woundTemp": 38.9, "referenceTemp": 36.5, "moisture": 85, "spo2": 96, "heartRate": 88, "battery": 72}'
```

Refresh the dashboard and you should see the patient card update and turn
red (critical), and if you've enabled notifications you'll get a browser
alert too.

## Deploying so your ESP32-S3 can reach it over the internet

Running it on `localhost` only works on your own laptop. For your ESP32-S3
to send data to it from anywhere, you need to deploy it online. Two good
free options for students:

### Option A — Render.com (recommended, easiest)
1. Create a free account at render.com
2. Push this folder to a GitHub repository
3. In Render, click "New Web Service", connect your GitHub repo
4. Build command: `npm install`
5. Start command: `npm start`
6. Render gives you a live URL like `https://woundsense.onrender.com`
7. Use that URL in your ESP32-S3 firmware instead of localhost

### Option B — Railway.app
Same general process as Render, also has a free tier suitable for a
student project.

**Note:** Free tiers on both services may "sleep" after inactivity and
take a few seconds to wake up on the next request — mention this as a
known limitation in your report if it comes up during testing.

## Connecting your ESP32-S3

Once deployed, your ESP32-S3 firmware needs to send an HTTP POST request
to:

```
https://your-deployed-url.onrender.com/api/reading/patient-001
```

with a JSON body like:

```json
{
  "woundTemp": 37.2,
  "referenceTemp": 36.4,
  "moisture": 45,
  "spo2": 97,
  "heartRate": 76,
  "battery": 88
}
```

See `esp32_http_example.ino` for the exact Arduino code that does this.

## Enabling notifications on the dashboard

1. Open the dashboard in Chrome (desktop or Android)
2. Switch to "Patient View"
3. Click "Enable Notifications" and allow when prompted
4. You'll now get a real OS-level notification whenever an alert fires,
   even if the browser tab isn't focused (as long as the browser is open)

**iOS limitation:** iPhone Safari requires the page to be "Added to Home
Screen" first before notifications will work — this is an Apple platform
restriction, not something in our control. Worth mentioning as a known
limitation in your evaluation section.

## Known limitations (worth stating honestly in your report)

- In-memory storage means all data resets if the server restarts —
  fine for a prototype demo, but a real product would use a database
- Free hosting tiers may have brief wake-up delays after inactivity
- iOS notifications require the extra "Add to Home Screen" step
- No authentication/login system yet — anyone with the link can view
  the dashboard, which would need to be addressed for real patient data
