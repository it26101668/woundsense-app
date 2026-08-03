/*
  WoundSense - ESP32-S3 to Node.js Backend
  -----------------------------------------
  Sends sensor readings to your Node.js server via a simple HTTP POST
  request instead of Blynk. Replace the sensor reading section with your
  actual MLX90614 / moisture sensor / MAX30102 code.

  BEFORE UPLOADING:
  1. Install "ArduinoJson" library via Arduino IDE Library Manager
  2. Fill in your WiFi credentials and server URL below
  3. Select Tools > Board > ESP32S3 Dev Module
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ---------- CONFIGURATION ----------
const char* ssid = "YOUR_WIFI_NAME";
const char* password = "YOUR_WIFI_PASSWORD";

// Replace with your deployed Render/Railway URL once you deploy,
// or your laptop's local IP address (e.g. http://192.168.1.20:3000)
// while testing on the same WiFi network as your laptop.
const char* serverUrl = "https://your-deployed-url.onrender.com/api/reading/patient-001";

#define SLEEP_MINUTES 5

void setup() {
  Serial.begin(115200);
  delay(1000);

  connectWiFi();

  // ---- Replace this section with your actual sensor readings ----
  float woundTemp = 37.1;       // from MLX90614
  float referenceTemp = 36.4;   // from second MLX90614 or reference point
  int moisture = 45;            // from capacitive moisture sensor
  int spo2 = 97;                // from MAX30102
  int heartRate = 76;           // from MAX30102
  int battery = 88;             // calculated from battery voltage reading
  // -----------------------------------------------------------------

  sendReading(woundTemp, referenceTemp, moisture, spo2, heartRate, battery);

  goToSleep();
}

void loop() {
  // Not used - device operates entirely in setup() then sleeps
}

void connectWiFi() {
  WiFi.begin(ssid, password);
  Serial.print("Connecting to WiFi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("WiFi connected - IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("WiFi connection failed");
  }
}

void sendReading(float woundTemp, float referenceTemp, int moisture, int spo2, int heartRate, int battery) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Cannot send - no WiFi connection");
    return;
  }

  HTTPClient http;
  http.begin(serverUrl);
  http.addHeader("Content-Type", "application/json");

  // Build the JSON payload
  StaticJsonDocument<256> doc;
  doc["woundTemp"] = woundTemp;
  doc["referenceTemp"] = referenceTemp;
  doc["moisture"] = moisture;
  doc["spo2"] = spo2;
  doc["heartRate"] = heartRate;
  doc["battery"] = battery;

  String jsonPayload;
  serializeJson(doc, jsonPayload);

  Serial.println("Sending: " + jsonPayload);

  int httpResponseCode = http.POST(jsonPayload);

  if (httpResponseCode > 0) {
    String response = http.getString();
    Serial.println("Server response (" + String(httpResponseCode) + "): " + response);
  } else {
    Serial.println("Error sending POST request: " + String(httpResponseCode));
  }

  http.end();
}

void goToSleep() {
  uint64_t sleepTimeMicroseconds = (uint64_t)SLEEP_MINUTES * 60ULL * 1000000ULL;
  esp_sleep_enable_timer_wakeup(sleepTimeMicroseconds);
  Serial.println("Going to sleep for " + String(SLEEP_MINUTES) + " minutes...");
  Serial.flush();
  esp_deep_sleep_start();
}
