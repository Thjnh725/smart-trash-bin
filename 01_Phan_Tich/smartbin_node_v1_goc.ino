// =====================================================================
// SMART TRASH BIN - NODE (mỗi thùng rác = 1 ESP32 chạy file này)
// Thư viện cần: ESP32Servo, PubSubClient
// Wokwi: thêm 2 dòng "ESP32Servo" và "PubSubClient" vào libraries.txt
// =====================================================================
#include <WiFi.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>

// ---------------- CẤU HÌNH RIÊNG TỪNG THÙNG (đổi mỗi thiết bị) --------
const char* BIN_ID = "01";                 // 01, 02, 03, ...

// ---------------- CẤU HÌNH CHUNG --------------------------------------
const char* WIFI_SSID = "Wokwi-GUEST";     // mạch thật: đổi thành tên Wi-Fi
const char* WIFI_PASS = "";                // mạch thật: đổi thành mật khẩu
const char* MQTT_HOST = "broker.hivemq.com";
const uint16_t MQTT_PORT = 1883;
// Broker công cộng ai cũng đọc được -> đặt tên riêng cho nhóm, KHÔNG dùng "smartbin" trần
const char* TOPIC_ROOT = "huit-iot-nhom-X/smartbin";   // dashboard phải dùng cùng giá trị

// ---------------- CHÂN (theo bảng GPIO trong slide) --------------------
#define TRIG_PIN   5
#define ECHO_PIN   18
#define IR_PIN     19      // demo Wokwi cũ nối pushbutton ở 27: đổi thành 27 nếu giữ nguyên dây
#define SERVO_PIN  13
#define BUZZER_PIN 14
#define LED_PIN    27      // nếu IR_PIN dùng 27 thì đổi LED sang chân khác, ví dụ 26

// ---------------- THAM SỐ ----------------------------------------------
const float HAND_DIST_CM = 20;                    // <= 20 cm: có tay
const unsigned long SENSE_MS = 200;               // chu kỳ đọc cảm biến
const unsigned long LID_HOLD_MS = 2000;           // giữ nắp mở thêm 2 s sau khi hết tay
const unsigned long FULL_CONFIRM_MS = 1500;       // IR phải báo đầy liên tục 1.5 s mới tính là đầy
const unsigned long TELEMETRY_MS = 5000;          // chu kỳ gửi telemetry

WiFiClient espClient;
PubSubClient mqtt(espClient);
Servo lidServo;

bool lidOpen = false;
bool binFull = false;
float distanceCm = -1;
unsigned long lastHandMs = 0, fullSinceMs = 0;
unsigned long lastSense = 0, lastTelemetry = 0, lastMqttTry = 0;

char tTelemetry[96], tAlert[96], tLid[96], tOnline[96];

// ---------------- HC-SR04 (có timeout, không bị treo) -------------------
float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);  // tối đa 30 ms
  if (duration == 0) return -1;                    // không có echo
  return duration * 0.0343f / 2;
}

// ---------------- MQTT --------------------------------------------------
void publishAlert() {
  if (mqtt.connected()) mqtt.publish(tAlert, binFull ? "FULL" : "NORMAL", true);   // retained
}
void publishLid() {
  if (mqtt.connected()) mqtt.publish(tLid, lidOpen ? "OPEN" : "CLOSED", true);     // retained
}
void publishTelemetry() {
  if (!mqtt.connected()) return;
  char buf[128];
  snprintf(buf, sizeof(buf), "{\"id\":\"%s\",\"full\":%s,\"lid\":\"%s\",\"dist\":%.1f}",
           BIN_ID, binFull ? "true" : "false", lidOpen ? "OPEN" : "CLOSED", distanceCm);
  mqtt.publish(tTelemetry, buf);
}
void mqttReconnect() {
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  if (millis() - lastMqttTry < 3000) return;
  lastMqttTry = millis();
  char cid[40];
  snprintf(cid, sizeof(cid), "smartbin-%s-%04X", BIN_ID, (unsigned)(esp_random() & 0xFFFF));
  // Last Will: nếu thùng mất điện/mất mạng, broker tự báo online = 0
  if (mqtt.connect(cid, NULL, NULL, tOnline, 0, true, "0")) {
    mqtt.publish(tOnline, "1", true);
    publishAlert();
    publishLid();
    Serial.println("[MQTT] connected");
  }
}

// ---------------- Cảnh báo tại chỗ: LED nháy + buzzer bíp ngắn ----------
void updateAlarm(unsigned long now) {
  if (!binFull) {
    digitalWrite(LED_PIN, LOW);
    digitalWrite(BUZZER_PIN, LOW);
    return;
  }
  digitalWrite(LED_PIN, (now / 500) % 2);          // nháy 0.5 s
  digitalWrite(BUZZER_PIN, (now % 2000) < 200);    // bíp 0.2 s mỗi 2 s
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(IR_PIN, INPUT_PULLUP);                   // LOW = phát hiện đầy
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(LED_PIN, LOW);

  lidServo.attach(SERVO_PIN);
  lidServo.write(0);                               // ban đầu đóng nắp

  snprintf(tTelemetry, sizeof(tTelemetry), "%s/%s/telemetry", TOPIC_ROOT, BIN_ID);
  snprintf(tAlert,     sizeof(tAlert),     "%s/%s/alert",     TOPIC_ROOT, BIN_ID);
  snprintf(tLid,       sizeof(tLid),       "%s/%s/lid_status", TOPIC_ROOT, BIN_ID);
  snprintf(tOnline,    sizeof(tOnline),    "%s/%s/online",    TOPIC_ROOT, BIN_ID);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setKeepAlive(15);

  Serial.printf("SMART TRASH BIN %s STARTED\n", BIN_ID);
}

void loop() {
  mqttReconnect();       // mất mạng vẫn chạy bình thường, tự nối lại khi có mạng
  mqtt.loop();
  unsigned long now = millis();

  if (now - lastSense >= SENSE_MS) {
    lastSense = now;
    distanceCm = readDistanceCm();

    // 1) Phát hiện tay -> mở/đóng nắp (chỉ ghi servo khi trạng thái đổi)
    bool hand = (distanceCm > 0 && distanceCm <= HAND_DIST_CM);
    if (hand) {
      lastHandMs = now;
      if (!lidOpen) {
        lidOpen = true;
        lidServo.write(90);
        publishLid();
        Serial.println("-> HAND DETECTED: OPEN LID");
      }
    } else if (lidOpen && now - lastHandMs >= LID_HOLD_MS) {
      lidOpen = false;
      lidServo.write(0);
      publishLid();
      Serial.println("-> NO HAND: CLOSE LID");
    }

    // 2) Phát hiện đầy (IR LOW liên tục FULL_CONFIRM_MS mới tính là đầy)
    if (digitalRead(IR_PIN) == LOW) {
      if (fullSinceMs == 0) fullSinceMs = now;
      if (!binFull && now - fullSinceMs >= FULL_CONFIRM_MS) {
        binFull = true;
        publishAlert();
        Serial.println("-> TRASH FULL: ALERT");
      }
    } else {
      fullSinceMs = 0;
      if (binFull) {
        binFull = false;
        publishAlert();
        Serial.println("-> TRASH NORMAL");
      }
    }
  }

  updateAlarm(now);

  if (now - lastTelemetry >= TELEMETRY_MS) {
    lastTelemetry = now;
    publishTelemetry();
  }
}
