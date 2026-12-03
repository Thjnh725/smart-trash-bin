// =====================================================================
// SMART TRASH BIN - NODE FIRMWARE v4.0.0
// Mỗi thùng rác = 1 ESP32 chạy chương trình này (khác nhau ở BIN_ID).
//
// Chức năng:
//   1. HC-SR04 #1 phát hiện tay -> servo mở nắp; hết tay 3 s -> đóng nắp
//   2. HC-SR04 #2 (dưới nắp) đo khoảng cách tới mặt rác -> % đầy
//   3. % đầy >= 90 -> LED nháy + buzzer bíp; < 80 -> tắt
//   4. Wi-Fi + MQTT/TLS tới HiveMQ Cloud, tự kết nối lại
//   5. Gửi telemetry JSON (định kỳ 10 s + khi thay đổi), Last Will báo offline
//   6. Nhận lệnh từ Dashboard (ping / open_lid / close_lid) và gửi phản hồi
//
// Thư viện: ESP32Servo, PubSubClient (Arduino IDE: Library Manager; Wokwi: libraries.txt)
// Cấu hình: config.h (chân, ngưỡng), secrets.h (Wi-Fi, HiveMQ) - cùng thư mục sketch
//
// ---------------------------- HỢP ĐỒNG MQTT ----------------------------
// smartbin/<BIN_ID>/telemetry     ESP32 -> broker, JSON, retained, QoS 0
// smartbin/<BIN_ID>/availability  "online" | "offline" (Last Will), retained, QoS 1
// smartbin/<BIN_ID>/cmd           Node-RED -> ESP32, QoS 1, KHÔNG retained
//                                 "ping" hoặc {"cmd":"ping|open_lid|close_lid","req_id":"..."}
// smartbin/<BIN_ID>/response      ESP32 -> Node-RED, JSON, KHÔNG retained
//                                 {"bin_id","req_id","cmd","ok","detail"}
// Chống vòng lặp: thiết bị chỉ subscribe topic cmd của CHÍNH NÓ, không subscribe telemetry.
// =====================================================================
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>
#include <time.h>

#include "config.h"
#include "secrets.h"
#include "root_ca.h"
#include "smartbin_logic.h"

// ---------------- Đối tượng ------------------------------------------------
WiFiClientSecure netClient;
PubSubClient mqtt(netClient);
Servo lidServo;

sb::HandDetector hand;
sb::LidController lid;
sb::MedianFilter5 levelFilter;
sb::SensorHealth levelHealth;
sb::WarningHysteresis warn;

// ---------------- Trạng thái -----------------------------------------------
int fillLevel = -1;                 // -1 = chưa có số đo hợp lệ
float levelDistanceCm = -1;         // khoảng cách (đã lọc) tới mặt rác
int lastReportedFill = -100;
unsigned long seq = 0;
bool publishPending = false;        // có thay đổi cần gửi ngay

unsigned long lastHandSense = 0, lastLevelSense = 0;
unsigned long lastTelemetry = 0, lastPublish = 0;
unsigned long lastMqttTry = 0, lastWifiTry = 0;
bool wifiWasUp = false;

char tTelemetry[64], tAvail[64], tCmd[64], tResp[64];
char clientId[40];

// =====================================================================
// CẢM BIẾN
// =====================================================================
// Đọc HC-SR04, trả về cm hoặc -1 nếu không có echo. Timeout 25 ms (~4 m) -> không treo.
float readUltrasonicCm(uint8_t trigPin, uint8_t echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);
  unsigned long us = pulseIn(echoPin, HIGH, 25000UL);
  if (us == 0) return -1;
  return us * 0.0343f / 2.0f;       // vận tốc âm thanh 343 m/s, đi và về
}

// =====================================================================
// MQTT
// =====================================================================
void publishTelemetry(const char* reason) {
  if (!mqtt.connected()) return;
  sb::Telemetry t;
  t.binId = BIN_ID;
  t.fillLevel = fillLevel;
  t.distanceCm = levelDistanceCm;
  t.lidOpen = lid.open;
  t.handDetected = hand.present;
  t.warning = warn.on;
  t.sensorOk = levelHealth.ok;
  t.rssi = WiFi.RSSI();
  t.uptimeS = millis() / 1000;
  time_t now = time(nullptr);
  t.ts = (now > 1700000000) ? (long long)now : 0;   // chỉ gửi khi đã đồng bộ NTP
  t.seq = ++seq;
  t.fw = FW_VERSION;
  t.source = DEVICE_SOURCE;
  t.simulated = DEVICE_SIMULATED;

  char buf[320];
  sb::buildTelemetryJson(buf, sizeof(buf), t);
  bool ok = mqtt.publish(tTelemetry, buf, true);     // retained: dashboard mở sau vẫn có số liệu
  lastPublish = millis();
  publishPending = false;
  if (fillLevel >= 0) lastReportedFill = fillLevel;
  Serial.printf("[MQTT] telemetry (%s) %s: %s\n", reason, ok ? "OK" : "FAILED", buf);
}

void applyLidEvent(sb::LidEvent ev, const char* why);   // khai báo trước (định nghĩa ở dưới)

void publishResponse(const char* cmd, const char* reqId, bool ok, const char* detail) {
  if (!mqtt.connected()) return;
  char buf[200];
  snprintf(buf, sizeof(buf),
           "{\"bin_id\":\"%s\",\"req_id\":\"%s\",\"cmd\":\"%s\",\"ok\":%s,\"detail\":\"%s\"}",
           BIN_ID, reqId, cmd, ok ? "true" : "false", detail);
  mqtt.publish(tResp, buf, false);
  Serial.printf("[MQTT] response: %s\n", buf);
}

void onMqttMessage(char* topic, byte* payload, unsigned int len) {
  char msg[160];
  unsigned int n = len < sizeof(msg) - 1 ? len : sizeof(msg) - 1;
  memcpy(msg, payload, n);
  msg[n] = '\0';
  Serial.printf("[MQTT] cmd <- %s : %s\n", topic, msg);

  char cmd[20], reqId[40];
  if (!sb::parseCommand(msg, cmd, sizeof(cmd), reqId, sizeof(reqId))) {
    publishResponse("?", "", false, "payload khong hop le");
    return;
  }
  unsigned long now = millis();
  if (strcmp(cmd, "ping") == 0) {
    publishTelemetry("ping");
    publishResponse(cmd, reqId, true, "pong");
  } else if (strcmp(cmd, "open_lid") == 0) {
    applyLidEvent(lid.remoteOpen(now, REMOTE_OPEN_MS), "REMOTE OPEN (10 s)");
    publishPending = true;
    publishResponse(cmd, reqId, true, "nap mo 10 s");
  } else if (strcmp(cmd, "close_lid") == 0) {
    bool wasOpen = lid.open;
    if (lid.remoteClose(hand.present, now)) {
      if (wasOpen) applyLidEvent(sb::LID_CLOSED, "REMOTE CLOSE");
      publishPending = true;
      publishResponse(cmd, reqId, true, "nap da dong");
    } else {
      publishResponse(cmd, reqId, false, "co tay truoc cam bien - khong dong");
    }
  } else {
    publishResponse(cmd, reqId, false, "lenh khong ho tro");
  }
}

const char* mqttStateText(int s) {
  switch (s) {
    case -4: return "TIMEOUT";
    case -3: return "CONNECTION_LOST";
    case -2: return "CONNECT_FAILED (sai host/port, loi TLS hoac mang chan cong 8883)";
    case -1: return "DISCONNECTED";
    case  1: return "BAD_PROTOCOL";
    case  2: return "BAD_CLIENT_ID";
    case  3: return "UNAVAILABLE";
    case  4: return "BAD_CREDENTIALS (sai username/password)";
    case  5: return "UNAUTHORIZED (tai khoan khong du quyen)";
    default: return "?";
  }
}

void mqttEnsureConnected() {
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  if (lastMqttTry != 0 && millis() - lastMqttTry < MQTT_RETRY_MS) return;
  lastMqttTry = millis();

  Serial.printf("[MQTT] connecting %s:%d as %s ...\n", MQTT_BROKER, MQTT_PORT, clientId);
  // Lưu ý: connect() chặn vài giây khi bắt tay TLS (giới hạn của PubSubClient).
  // Last Will: availability = "offline", QoS 1, retained.
  if (mqtt.connect(clientId, MQTT_USERNAME, MQTT_PASSWORD, tAvail, 1, true, "offline")) {
    mqtt.publish(tAvail, "online", true);
    mqtt.subscribe(tCmd, 1);                         // chỉ topic lệnh của chính thùng này
    Serial.println("[MQTT] connected");
    publishTelemetry("connected");
  } else {
    int s = mqtt.state();
    Serial.printf("[MQTT] failed, state=%d %s\n", s, mqttStateText(s));
#if !USE_INSECURE_TLS
    char err[100];
    if (netClient.lastError(err, sizeof(err)) != 0) Serial.printf("[TLS] %s\n", err);
#endif
  }
}

// =====================================================================
// WI-FI
// =====================================================================
void wifiWatch() {
  bool up = (WiFi.status() == WL_CONNECTED);
  if (up && !wifiWasUp) {
    Serial.printf("[WiFi] connected, IP=%s RSSI=%d dBm\n",
                  WiFi.localIP().toString().c_str(), (int)WiFi.RSSI());
    configTime(7 * 3600, 0, "pool.ntp.org", "time.google.com");   // UTC+7, không chặn
  } else if (!up && wifiWasUp) {
    Serial.println("[WiFi] lost -> reconnecting");
    lastWifiTry = millis();
  } else if (!up && millis() - lastWifiTry >= WIFI_RETRY_MS) {
    lastWifiTry = millis();
    WiFi.reconnect();
  }
  wifiWasUp = up;
}

// =====================================================================
// CHỨC NĂNG TẠI CHỖ
// =====================================================================
// Điều khiển servo theo sự kiện của LidController (dùng chung cho tay và lệnh từ xa)
void applyLidEvent(sb::LidEvent ev, const char* why) {
  if (ev == sb::LID_OPENED) {
    lidServo.write(SERVO_OPEN_DEG);
    Serial.printf("-> %s: OPEN LID\n", why);
    publishPending = true;
  } else if (ev == sb::LID_CLOSED) {
    lidServo.write(SERVO_CLOSE_DEG);
    Serial.printf("-> %s: CLOSE LID\n", why);
    publishPending = true;
  }
}

// (1) Tay -> nắp
void handleHandAndLid(unsigned long now) {
  float cm = readUltrasonicCm(HAND_TRIG_PIN, HAND_ECHO_PIN);
  bool present = hand.update(cm);
  sb::LidEvent ev = lid.update(present, now);
  applyLidEvent(ev, ev == sb::LID_OPENED ? "HAND DETECTED" : "NO HAND 3 s");
}

// (2) Mức rác -> % -> cảnh báo
void handleLevel(unsigned long now) {
  // Cảm biến gắn dưới nắp: nắp mở thì cảm biến không chĩa vào thùng -> không đo
  if (!lid.closedAndSettled(now, LEVEL_SETTLE_MS)) return;

  float cm = readUltrasonicCm(LEVEL_TRIG_PIN, LEVEL_ECHO_PIN);
  bool valid = sb::isValidDistance(cm);
  if (levelHealth.update(valid)) {
    Serial.printf("-> LEVEL SENSOR %s\n", levelHealth.ok ? "OK" : "ERROR (5 lan doc loi)");
    publishPending = true;
  }
  if (!valid) return;                                // bỏ mẫu lỗi, giữ % cũ

  levelFilter.push(cm);
  if (!levelFilter.ready()) return;                  // cần >= 3 mẫu
  levelDistanceCm = levelFilter.median();
  fillLevel = sb::computeFillPercent(levelDistanceCm, LEVEL_EMPTY_CM, LEVEL_FULL_CM);

  if (warn.update(fillLevel)) {
    Serial.printf("-> FILL %d %%: %s\n", fillLevel, warn.on ? "WARNING ON (>= 90%)" : "WARNING OFF (< 80%)");
    publishPending = true;
  }
  if (abs(fillLevel - lastReportedFill) >= FILL_REPORT_STEP) publishPending = true;
}

// (3) Cảnh báo tại chỗ: LED nháy 0,5 s; buzzer bíp 0,2 s mỗi 2 s
void updateAlarm(unsigned long now) {
  if (!warn.on) {
    digitalWrite(LED_PIN, LOW);
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }
  digitalWrite(LED_PIN, (now / 500) % 2);
  digitalWrite(BUZZER_PIN, (now % 2000) < 200);
}

// =====================================================================
void setup() {
  Serial.begin(115200);
  pinMode(HAND_TRIG_PIN, OUTPUT);
  pinMode(HAND_ECHO_PIN, INPUT);
  pinMode(LEVEL_TRIG_PIN, OUTPUT);
  pinMode(LEVEL_ECHO_PIN, INPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(LED_PIN, LOW);

  lidServo.setPeriodHertz(50);
  lidServo.attach(SERVO_PIN, 500, 2400);
  lidServo.write(SERVO_CLOSE_DEG);

  hand.thresholdCm = HAND_DIST_CM;
  hand.required = HAND_CONFIRM_READS;
  lid.holdMs = LID_HOLD_MS;
  levelHealth.maxFails = LEVEL_MAX_FAILS;
  warn.onAt = WARN_ON_PERCENT;
  warn.offBelow = WARN_OFF_PERCENT;

  snprintf(tTelemetry, sizeof(tTelemetry), "%s/%s/telemetry",    TOPIC_ROOT, BIN_ID);
  snprintf(tAvail,     sizeof(tAvail),     "%s/%s/availability", TOPIC_ROOT, BIN_ID);
  snprintf(tCmd,       sizeof(tCmd),       "%s/%s/cmd",          TOPIC_ROOT, BIN_ID);
  snprintf(tResp,      sizeof(tResp),      "%s/%s/response",     TOPIC_ROOT, BIN_ID);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  uint8_t mac[6];
  WiFi.macAddress(mac);                              // client ID cố định, không trùng giữa các thùng
  snprintf(clientId, sizeof(clientId), "%s-%02X%02X%02X", BIN_ID, mac[3], mac[4], mac[5]);

#if USE_INSECURE_TLS
  netClient.setInsecure();
#else
  netClient.setCACert(ROOT_CA);
#endif
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setKeepAlive(MQTT_KEEPALIVE_S);
  mqtt.setSocketTimeout(10);
  mqtt.setBufferSize(512);

  Serial.printf("\nSMART TRASH BIN %s fw %s (client %s)\n", BIN_ID, FW_VERSION, clientId);
  Serial.printf("Source: %s | Topics: %s/%s/{telemetry,availability,cmd,response}\n",
                DEVICE_SOURCE, TOPIC_ROOT, BIN_ID);
}

void loop() {
  wifiWatch();
  mqttEnsureConnected();         // mất mạng: phần tại chỗ vẫn chạy bình thường
  mqtt.loop();
  unsigned long now = millis();

  if (now - lastHandSense >= HAND_SENSE_MS) {
    lastHandSense = now;
    handleHandAndLid(now);
  }
  if (now - lastLevelSense >= LEVEL_SENSE_MS) {
    lastLevelSense = now;
    handleLevel(now);
  }
  updateAlarm(now);

  if (publishPending && now - lastPublish >= MIN_PUBLISH_GAP_MS) {
    publishTelemetry("change");
    lastTelemetry = now;
  } else if (now - lastTelemetry >= TELEMETRY_MS) {
    lastTelemetry = now;
    publishTelemetry("periodic");
  }
}
