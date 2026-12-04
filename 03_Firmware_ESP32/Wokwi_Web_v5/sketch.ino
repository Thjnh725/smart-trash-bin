// =====================================================================
// SKETCH CHO WOKWI.COM - TỰ ĐỘNG TẠO TỪ PlatformIO/src/main.cpp (v5)
// Không sửa trực tiếp: sửa main.cpp rồi chạy "node tao_sketch_wokwi_web.mjs".
//
// LOCAL_DEMO 0 = kết nối broker MQTT Cloud (EMQX Serverless) qua TLS cổng 8883, có kiểm tra
// chứng chỉ bằng root_ca.h và gửi SNI theo tên máy trong MQTT_BROKER.
// Thông tin kết nối nằm trong secrets.h (tự tạo trên wokwi.com từ secrets.example.h).
// Sketch được chia sẻ công khai -> secrets.h CHỈ chứa tài khoản thiết bị demo
// giới hạn topic smartbin/BIN_WOKWI_001/#, KHÔNG chứa tài khoản quản trị/server.
// =====================================================================
#define LOCAL_DEMO 0
// =====================================================================
// SMART TRASH BIN - NODE FIRMWARE v5.0.0
// Mỗi thùng rác = 1 ESP32 chạy chương trình này (khác nhau ở BIN_ID).
//
// Chức năng:
//   1. HC-SR04 #1 phát hiện tay -> servo mở nắp; hết tay 3 s -> đóng nắp
//   2. HC-SR04 #2 (dưới nắp) đo khoảng cách tới mặt rác -> % đầy
//   3. % đầy >= 90 -> LED nháy + buzzer bíp; < 80 -> tắt
//   4. Wi-Fi + MQTT, tự kết nối lại và xác thực thiết bị với server
//   5. Gửi telemetry JSON, heartbeat riêng và Last Will báo offline
//   6. Nhận lệnh từ Dashboard (ping / open_lid / close_lid) và gửi phản hồi
//   7. Hiển thị mức rác trên thanh 8 LED qua 74HC595
//
// Thư viện: ESP32Servo, PubSubClient (Arduino IDE: Library Manager; Wokwi: libraries.txt)
// Cấu hình: config.h (chân, ngưỡng), secrets.h (Wi-Fi, broker MQTT Cloud) - cùng thư mục sketch
//
// ---------------------------- HỢP ĐỒNG MQTT ----------------------------
// smartbin/<BIN_ID>/telemetry     ESP32 -> broker, JSON, không retained, QoS 0
// smartbin/<BIN_ID>/availability  "online" | "offline" (Last Will), retained, QoS 1
// smartbin/<BIN_ID>/cmd           Node-RED -> ESP32, QoS 1, KHÔNG retained
//                                 {"cmd":"ping|open_lid|close_lid","req_id":"...","key":"..."}
// smartbin/<BIN_ID>/response      ESP32 -> Node-RED, JSON, KHÔNG retained
//                                 {"bin_id","req_id","cmd","ok","detail"}
// ESP32 subscribe auth/result và cmd của chính nó. Xem giao thức v5 trong HUONG_DAN_DEMO.md.
// =====================================================================
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>
#include <ArduinoJson.h>
#include <esp_system.h>
#include <time.h>

#include "config.h"
#include "secrets.h"
#include "root_ca.h"
#include "smartbin_logic.h"

// ---------------- Đối tượng ------------------------------------------------
#if LOCAL_DEMO
WiFiClient netClient;
#else
WiFiClientSecure netClient;
#endif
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
bool mqttWasUp = false;             // chỉ để ghi log lý do mất kết nối MQTT
unsigned long mqttUpSince = 0;

char tTelemetry[64], tAvail[64], tCmd[64], tResp[64];
char tAuthRequest[64], tAuthResult[64], tHeartbeat[64];
char authReq[24] = {}, sessionKey[49] = {};
char lastCommandId[40] = {};

#if RUN_ON_WOKWI
// ---------------- Giả lập cảm biến từ xa (CHỈ bản Wokwi / demo) ----------------
// Trang 3D / Dashboard gửi lệnh sim_hand, sim_fill, sim_fault, sim_clear để "đưa tay" và "đổi mức rác"
// thay cho kéo thanh trượt HC-SR04 trên Wokwi. Giá trị giả lập đi qua ĐÚNG logic thật (xác nhận 2 mẫu,
// lọc trung vị, chờ nắp đóng 1 s, trễ cảnh báo 90/80). Có hết hạn; telemetry kèm "sim_override": true.
// Bản ESP32 thật (RUN_ON_WOKWI = 0) không biên dịch phần này -> không nhận các lệnh sim_*.
#define SIM_HAND_MAX_MS   30000UL       // "đưa tay" tối đa 30 s rồi tự rút
#define SIM_LEVEL_MAX_MS  600000UL      // mức rác giả lập giữ tối đa 10 phút rồi trả về cảm biến Wokwi
bool simHand = false;
unsigned long simHandUntil = 0;
float simLevelCm = LEVEL_EMPTY_CM;
bool simLevelFault = false;
unsigned long simLevelUntil = 0;
bool simHandActive(unsigned long now) { return simHandUntil != 0 && (long)(simHandUntil - now) > 0; }
bool simLevelActive(unsigned long now) { return simLevelUntil != 0 && (long)(simLevelUntil - now) > 0; }
#endif
unsigned long lastAuth = 0, lastHeartbeat = 0;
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
  if (!mqtt.connected() || !sessionKey[0]) return;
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

  char buf[416];
  int length = sb::buildTelemetryJson(buf, sizeof(buf), t);
  if (length < 1 || length >= sizeof(buf)) return;
  int added = snprintf(buf + length - 1, sizeof(buf) - length + 1, ",\"key\":\"%s\"}", sessionKey);
  if (added < 0 || length - 1 + added >= sizeof(buf)) return;
#if RUN_ON_WOKWI
  if (simHandActive(millis()) || simLevelActive(millis())) {   // đánh dấu số đo đang được giả lập từ xa
    int extra = snprintf(buf + length - 2 + added, sizeof(buf) - (length - 2 + added), ",\"sim_override\":true}");
    if (extra < 0 || length - 2 + added + extra >= (int)sizeof(buf)) return;
  }
#endif
  bool ok = mqtt.publish(tTelemetry, buf, false);    // có mã phiên nên không retained
  lastPublish = millis();
  publishPending = !ok;
  if (ok && fillLevel >= 0) lastReportedFill = fillLevel;
  Serial.printf("[MQTT] telemetry (%s) %s, fill=%d%%\n", reason, ok ? "OK" : "FAILED", fillLevel);
}

void applyLidEvent(sb::LidEvent ev, const char* why);   // khai báo trước (định nghĩa ở dưới)

void publishResponse(const char* cmd, const char* reqId, bool ok, const char* detail) {
  if (!mqtt.connected() || !sessionKey[0]) return;
  snprintf(lastCommandId, sizeof(lastCommandId), "%s", reqId);
  JsonDocument doc;
  doc["bin_id"] = BIN_ID;
  doc["req_id"] = reqId;
  doc["cmd"] = cmd;
  doc["ok"] = ok;
  doc["detail"] = detail;
  doc["key"] = sessionKey;
  char buf[320];
  if (measureJson(doc) < sizeof(buf)) {
    serializeJson(doc, buf);
    mqtt.publish(tResp, buf, false);
  }
  Serial.printf("[MQTT] response %s %s\n", cmd, ok ? "OK" : "FAIL");
}

void publishAuth() {
  lastAuth = millis();
  JsonDocument doc;
  doc["bin_id"] = BIN_ID;
  doc["req_id"] = authReq;
  doc["password"] = DEVICE_APP_PASSWORD;
  char buf[320];
  if (measureJson(doc) >= sizeof(buf)) return;
  serializeJson(doc, buf);
  mqtt.publish(tAuthRequest, buf, false);
}

void publishHeartbeat() {
  JsonDocument doc;
  doc["bin_id"] = BIN_ID;
  doc["key"] = sessionKey;
  doc["uptime_s"] = millis() / 1000;
  char buf[160];
  serializeJson(doc, buf);
  mqtt.publish(tHeartbeat, buf, false);
  lastHeartbeat = millis();
}

void onMqttMessage(char* topic, byte* payload, unsigned int len) {
  JsonDocument doc;
  if (deserializeJson(doc, reinterpret_cast<const char*>(payload), len)) return;
  const char* reqId = doc["req_id"] | "";
  const char* key = doc["key"] | "";
  if (strcmp(topic, tAuthResult) == 0) {
    if (strcmp(reqId, authReq) != 0) return;
    if (!(doc["ok"] | false) || strlen(key) != 48 || strspn(key, "0123456789abcdef") != 48) {
      sessionKey[0] = '\0';
      Serial.println("[AUTH] FAIL");
      return;
    }
    if (strcmp(sessionKey, key) != 0) {
      strcpy(sessionKey, key);
      Serial.println("[AUTH] PASS");
      publishHeartbeat();
      publishPending = true;
    }
    return;
  }
  if (strcmp(topic, tCmd) != 0 || !sessionKey[0] || strcmp(key, sessionKey) != 0 || !*reqId || strlen(reqId) >= sizeof(lastCommandId)) return;
  const char* cmd = doc["cmd"] | "";
  if (strcmp(reqId, lastCommandId) == 0) return; // MQTT QoS 1 có thể giao lặp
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
#if RUN_ON_WOKWI
  } else if (strcmp(cmd, "sim_hand") == 0) {
    simHand = doc["value"] | false;
    simHandUntil = simHand ? now + SIM_HAND_MAX_MS : 0;
    Serial.printf("-> SIM HAND %s (tu xa)\n", simHand ? "ON" : "OFF");
    publishResponse(cmd, reqId, true, simHand ? "gia lap: co tay" : "gia lap: rut tay");
  } else if (strcmp(cmd, "sim_fill") == 0) {
    int pct = doc["value"] | -1;
    if (pct < 0 || pct > 100) {
      publishResponse(cmd, reqId, false, "value phai 0-100");
    } else {
      simLevelFault = false;
      simLevelCm = LEVEL_EMPTY_CM - pct * (LEVEL_EMPTY_CM - LEVEL_FULL_CM) / 100.0f;
      simLevelUntil = now + SIM_LEVEL_MAX_MS;
      levelFilter.reset();
      Serial.printf("-> SIM FILL %d%% (%.1f cm, tu xa)\n", pct, simLevelCm);
      publishResponse(cmd, reqId, true, "gia lap muc rac");
    }
  } else if (strcmp(cmd, "sim_fault") == 0) {
    simLevelFault = true;
    simLevelUntil = now + SIM_LEVEL_MAX_MS;
    Serial.println("-> SIM LEVEL SENSOR FAULT (tu xa)");
    publishResponse(cmd, reqId, true, "gia lap loi cam bien");
  } else if (strcmp(cmd, "sim_clear") == 0) {
    simHandUntil = 0;
    simLevelUntil = 0;
    simLevelFault = false;
    levelFilter.reset();
    Serial.println("-> SIM CLEAR: dung lai cam bien Wokwi");
    publishResponse(cmd, reqId, true, "dung cam bien Wokwi");
#endif
  } else {
    publishResponse(cmd, reqId, false, "lenh khong ho tro");
  }
}

const char* mqttStateText(int s) {
  switch (s) {
    case -4: return "TIMEOUT";
    case -3: return "CONNECTION_LOST";
    case -2: return "CONNECT_FAILED (sai host/port, loi TLS/Root CA hoac mang chan cong 8883)";
    case -1: return "DISCONNECTED";
    case  1: return "BAD_PROTOCOL";
    case  2: return "BAD_CLIENT_ID";
    case  3: return "UNAVAILABLE";
    case  4: return "BAD_CREDENTIALS (sai username/password hoac thieu SNI)";
    case  5: return "UNAUTHORIZED (sai tai khoan, thieu SNI hoac bi chan quyen topic)";
    default: return "?";
  }
}

// In lý do khi kết nối MQTT đang có bị rơi (chẩn đoán; không đổi logic kết nối lại).
void logMqttLost() {
  if (!mqttWasUp || mqtt.connected()) return;
  mqttWasUp = false;
  int s = mqtt.state();
  Serial.printf("[MQTT] lost after %lu s, state=%d %s, WiFi=%s\n", (millis() - mqttUpSince) / 1000, s, mqttStateText(s),
                WiFi.status() == WL_CONNECTED ? "up" : "down");
#if !LOCAL_DEMO && !USE_INSECURE_TLS
  char err[100];
  if (netClient.lastError(err, sizeof(err)) != 0) Serial.printf("[TLS] %s\n", err);
#endif
}

void mqttEnsureConnected() {
  logMqttLost();
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  if (lastMqttTry != 0 && millis() - lastMqttTry < MQTT_RETRY_MS) return;
  lastMqttTry = millis();

  Serial.printf("[MQTT] connecting %s:%d as %s ...\n", MQTT_BROKER, MQTT_PORT, clientId);
  // Lưu ý: connect() chặn vài giây khi bắt tay TLS (giới hạn của PubSubClient).
  // Last Will: availability = "offline", QoS 1, retained.
  unsigned long started = millis();
  if (mqtt.connect(clientId, MQTT_USERNAME, MQTT_PASSWORD, tAvail, 1, true, "offline")) {
    mqttWasUp = true;
    mqttUpSince = millis();
    mqtt.publish(tAvail, "online", true);
    sessionKey[0] = '\0';
    lastCommandId[0] = '\0';
    snprintf(authReq, sizeof(authReq), "%08lx%08lx", (unsigned long)esp_random(), (unsigned long)esp_random());
    mqtt.subscribe(tAuthResult, 1);
    mqtt.subscribe(tCmd, 1);
    Serial.printf("[MQTT] connected (%lu ms)\n", millis() - started);
    publishAuth();
  } else {
    int s = mqtt.state();
    Serial.printf("[MQTT] failed after %lu ms, state=%d %s\n", millis() - started, s, mqttStateText(s));
#if !LOCAL_DEMO && !USE_INSECURE_TLS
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
  if (ev != sb::LID_NONE) levelFilter.reset();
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
#if RUN_ON_WOKWI
  if (simHandActive(now)) cm = simHand ? 10.0f : 150.0f;   // giả lập từ xa thay cho thanh trượt
#endif
  bool present = hand.update(cm);
  sb::LidEvent ev = lid.update(present, now);
  applyLidEvent(ev, ev == sb::LID_OPENED ? "HAND DETECTED" : "NO HAND 3 s");
}

// (2) Mức rác -> % -> cảnh báo
void handleLevel(unsigned long now) {
  // Cảm biến gắn dưới nắp: nắp mở thì cảm biến không chĩa vào thùng -> không đo
  if (!lid.closedAndSettled(now, LEVEL_SETTLE_MS)) return;

  float cm = readUltrasonicCm(LEVEL_TRIG_PIN, LEVEL_ECHO_PIN);
#if RUN_ON_WOKWI
  if (simLevelActive(now)) cm = simLevelFault ? -1.0f : simLevelCm;   // giả lập từ xa thay cho thanh trượt
#endif
  bool valid = sb::isValidDistance(cm);
  if (levelHealth.update(valid)) {
    Serial.printf("-> LEVEL SENSOR %s\n", levelHealth.ok ? "OK" : "ERROR (5 lan doc loi)");
    publishPending = true;
  }
  if (!valid) {
    levelFilter.reset();
    if (!levelHealth.ok) { fillLevel = -1; levelDistanceCm = -1; }
    return;
  }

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
  digitalWrite(LED_PIN, warn.on && (now / 500) % 2);
  bool buzzer = warn.on && (now % 2000) < 200;
#if RUN_ON_WOKWI
  static bool previous = false;
  if (buzzer != previous) {
    if (buzzer) tone(BUZZER_PIN, 2000); else noTone(BUZZER_PIN);
    previous = buzzer;
  }
#else
  digitalWrite(BUZZER_PIN, buzzer);
#endif
}

void updateLevelBar(unsigned long now) {
  int count = fillLevel <= 0 ? 0 : (fillLevel * 8 + 99) / 100;
  if (!levelHealth.ok) count = (now / 250) % 2 ? 8 : 0;
  uint8_t bits = static_cast<uint8_t>((1U << count) - 1);
  static int lastBits = -1;
  if (lastBits == bits) return;
  digitalWrite(SHIFT_LATCH_PIN, LOW);
  shiftOut(SHIFT_DATA_PIN, SHIFT_CLOCK_PIN, MSBFIRST, bits);
  digitalWrite(SHIFT_LATCH_PIN, HIGH);
  lastBits = bits;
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
  pinMode(SHIFT_DATA_PIN, OUTPUT);
  pinMode(SHIFT_CLOCK_PIN, OUTPUT);
  pinMode(SHIFT_LATCH_PIN, OUTPUT);
  updateLevelBar(0);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(LED_PIN, LOW);

  lidServo.setPeriodHertz(50);
  lidServo.attach(SERVO_PIN, 500, 2400);
  lidServo.write(SERVO_CLOSE_DEG);
#if RUN_ON_WOKWI
  setToneChannel(14); // Tách timer PWM của còi mô phỏng khỏi servo.
#endif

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
  snprintf(tAuthRequest, sizeof(tAuthRequest), "%s/%s/auth/request", TOPIC_ROOT, BIN_ID);
  snprintf(tAuthResult, sizeof(tAuthResult), "%s/%s/auth/result", TOPIC_ROOT, BIN_ID);
  snprintf(tHeartbeat, sizeof(tHeartbeat), "%s/%s/keep_alive", TOPIC_ROOT, BIN_ID);

  WiFi.mode(WIFI_STA);
  Serial.printf("[WiFi] modem sleep %s\n", WiFi.setSleep(bool(WIFI_POWER_SAVE)) ? (WIFI_POWER_SAVE ? "on" : "off") : "setup failed");
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  uint8_t mac[6];
  WiFi.macAddress(mac);                              // client ID cố định, không trùng giữa các thùng
  snprintf(clientId, sizeof(clientId), "%s-%02X%02X%02X", BIN_ID, mac[3], mac[4], mac[5]);

#if LOCAL_DEMO
  // VS Code Wokwi Private IoT Gateway -> broker loopback trên máy demo.
#elif USE_INSECURE_TLS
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
  updateLevelBar(now);

  if (!mqtt.connected()) return;
  if (now - lastAuth >= (sessionKey[0] ? AUTH_REFRESH_MS : AUTH_RETRY_MS)) publishAuth();
  if (!sessionKey[0]) return;
  if (now - lastHeartbeat >= APP_HEARTBEAT_MS) publishHeartbeat();

  if (publishPending && now - lastPublish >= MIN_PUBLISH_GAP_MS) {
    publishTelemetry("change");
    lastTelemetry = now;
  } else if (now - lastTelemetry >= TELEMETRY_MS) {
    lastTelemetry = now;
    publishTelemetry("periodic");
  }
}
