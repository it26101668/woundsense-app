# WoundSense — Complete Setup Guide

Written for someone who has **never used Node.js before**. Follow these in order.

---

# PART 1 — Install Node.js on your computer

Node.js is just a program that lets your computer run JavaScript files
outside of a browser. You install it once and forget about it.

### Step 1.1 — Download it
1. Go to **https://nodejs.org**
2. You'll see two buttons. Click the one that says **LTS** (Long Term Support).
   Do NOT pick "Current" — LTS is the stable version.
3. It downloads an installer file.

### Step 1.2 — Install it
- **Windows:** Double-click the `.msi` file. Click Next through everything.
  Leave all the default options ticked. Click Install.
- **Mac:** Double-click the `.pkg` file. Click Continue through everything.

### Step 1.3 — Check it worked
1. Open your terminal:
   - **Windows:** Press the Windows key, type `cmd`, press Enter
   - **Mac:** Press Cmd+Space, type `terminal`, press Enter
2. Type this and press Enter:
   ```
   node --version
   ```
3. You should see something like `v20.11.0`. If you see a version number,
   it worked. If you see "command not found", restart your computer and
   try again.

---

# PART 2 — Run the app on your own computer

### Step 2.1 — Unzip the project
Unzip `WoundSense_NodeJS_App.zip` somewhere easy to find, like your
Desktop. You should end up with a folder called `woundsense-app`.

### Step 2.2 — Open a terminal inside that folder

**Easiest way on Windows:**
1. Open the `woundsense-app` folder in File Explorer
2. Click on the address bar at the top (where the folder path is shown)
3. Type `cmd` and press Enter — a terminal opens already in that folder

**Easiest way on Mac:**
1. Right-click the `woundsense-app` folder
2. Choose "New Terminal at Folder"
   (If you don't see this option: System Settings > Keyboard >
   Keyboard Shortcuts > Services > tick "New Terminal at Folder")

### Step 2.3 — Install the project's dependencies
In that terminal, type this and press Enter:
```
npm install
```
This downloads the code libraries the app needs (Express, Socket.io).
It takes 10–60 seconds. You'll see a lot of text scroll past — that's normal.
You only ever need to do this **once**.

### Step 2.4 — Start the server
```
npm start
```
You should see:
```
WoundSense server running on port 3000
Dashboard: http://localhost:3000
```

**Leave this terminal window open.** The server only runs while it's open.
To stop the server later, press `Ctrl + C` in this window.

### Step 2.5 — Open the dashboard
Open your browser and go to:
```
http://localhost:3000
```
You should see the WoundSense dashboard with a green "Live" indicator
in the top right.

---

# PART 3 — Test it without any hardware

Your ESP32-S3 isn't wired up yet, so let's fake a sensor reading.

1. Open a **second** terminal window (leave the server running in the first)
2. Paste this and press Enter:

**Windows (Command Prompt):**
```
curl -X POST http://localhost:3000/api/reading/patient-001 -H "Content-Type: application/json" -d "{\"woundTemp\": 38.9, \"referenceTemp\": 36.5, \"moisture\": 85, \"spo2\": 96, \"heartRate\": 88, \"battery\": 72}"
```

**Mac / Linux:**
```
curl -X POST http://localhost:3000/api/reading/patient-001 \
  -H "Content-Type: application/json" \
  -d '{"woundTemp": 38.9, "referenceTemp": 36.5, "moisture": 85, "spo2": 96, "heartRate": 88, "battery": 72}'
```

3. Look at your browser — **without refreshing**, the patient card should
   turn red and show CRITICAL, and a red toast alert should slide in.

That's your whole system working. Change the numbers in the command to
test normal (37.0 / 45) and warning (38.0 / 65) states.

---

# PART 4 — Put it online (needed before you can make an APK)

Right now the app only works on your own laptop. To make an APK, and for
your ESP32-S3 to reach it from anywhere, it needs to be online with an
HTTPS address.

### Step 4.1 — Put your code on GitHub
1. Make a free account at **https://github.com**
2. Click the **+** in the top right > **New repository**
3. Name it `woundsense-app`, keep it Public, click **Create repository**
4. On the next page, click **"uploading an existing file"**
5. Drag your entire `woundsense-app` folder contents in
   — **but do NOT upload the `node_modules` folder** if you see one.
   It's huge and unnecessary; the server rebuilds it automatically.
6. Click **Commit changes**

### Step 4.2 — Deploy on Render (free)
1. Make a free account at **https://render.com** — sign up with GitHub
2. Click **New +** > **Web Service**
3. Connect your GitHub account and pick your `woundsense-app` repository
4. Fill in these settings:
   - **Name:** `woundsense` (or anything)
   - **Region:** Singapore (closest to Sri Lanka)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. Click **Create Web Service**
6. Wait 2–3 minutes. When it's done you'll get a URL like:
   ```
   https://woundsense.onrender.com
   ```
7. Open that URL in your browser — your dashboard should load.

**Important note about the free tier:** Render puts free services to
sleep after 15 minutes of no traffic. The first request after sleeping
takes ~30 seconds to wake up. This is fine for a demo, but mention it
as a known limitation in your report.

---

# PART 5 — Make the APK

Your app is already built as a **PWA** (Progressive Web App), which means
it can be converted into a real Android APK without needing Android Studio
or any coding.

### Step 5.1 — Check your PWA is valid
1. Go to **https://www.pwabuilder.com**
2. Paste your Render URL (`https://woundsense.onrender.com`)
3. Click **Start**
4. It scans your app and gives you a score. You should pass the
   Manifest and Service Worker checks (both are already set up for you).

### Step 5.2 — Generate the APK
1. Click **Package for stores**
2. Choose **Android**
3. Click **Generate Package**
4. In the options that appear:
   - Leave everything as default
   - Make sure **"Signing key"** is set to **"Create new"**
5. Click **Download**

You'll get a zip containing:
- `app-release-signed.apk` ← **this is your APK**
- `signing.keystore` and a `signing-key-info.txt` ← **keep these safe**,
  you need them if you ever want to release an updated version

### Step 5.3 — Install it on a phone
1. Copy the `.apk` file to an Android phone (email it, or use a USB cable)
2. Tap it on the phone
3. Android will warn "install from unknown sources" — this is normal for
   any app not from the Play Store. Allow it in settings when prompted.
4. WoundSense appears in the app drawer with your icon.

### Alternative — no APK needed at all
On Android Chrome, just opening your Render URL and tapping
**menu > "Add to Home screen"** installs it like an app instantly.
Same result, zero steps. Worth demoing both ways.

---

# PART 6 — Connect your ESP32-S3

Open `esp32_http_example.ino` in Arduino IDE and change these three lines:

```cpp
const char* ssid = "YOUR_WIFI_NAME";
const char* password = "YOUR_WIFI_PASSWORD";
const char* serverUrl = "https://woundsense.onrender.com/api/reading/patient-001";
```

Use your actual Render URL. Then install the **ArduinoJson** library
(Arduino IDE > Tools > Manage Libraries > search "ArduinoJson" > Install),
select your ESP32-S3 board, and upload.

Open the Serial Monitor at 115200 baud. You should see it connect to WiFi,
send the reading, and get back `{"success":true,...}`. Your dashboard
updates live at the same moment.

---

# Troubleshooting

**"npm is not recognised as a command"**
Node.js didn't install properly, or you need to restart your terminal.
Close it, reopen it, try again. If still failing, reinstall Node.js.

**"Port 3000 is already in use"**
Something else is using that port. Either close it, or edit `server.js`
and change `3000` to `3001`.

**Dashboard says "Disconnected"**
The server isn't running. Check the terminal where you ran `npm start`
is still open and hasn't shown an error.

**PWABuilder says my manifest is invalid**
Make sure you're using the `https://` Render URL, not `localhost`.
PWAs require HTTPS to work.

**Notifications don't appear on iPhone**
This is an Apple restriction. iOS only allows notifications from web apps
that have been added to the home screen first. Note it as a limitation.
Android has no such restriction.
