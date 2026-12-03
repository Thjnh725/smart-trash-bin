// Demo bo sung theo slide Smart Trash Bin hien co: khong can Wi-Fi/MQTT.
#include <Arduino.h>
#include <initializer_list>
#include <ESP32Servo.h>
#include "smartbin_logic.h"

constexpr int HAND_TRIG=5, HAND_ECHO=18, LEVEL_TRIG=19, LEVEL_ECHO=21;
constexpr int SERVO_PIN=13, BUZZER=14, WARNING_LED=27;
constexpr int DATA=23, CLOCK=22, LATCH=25; // DS, SHCP, STCP cua 74HC595
Servo servo;
sb::HandDetector hand;
sb::LidController lid;
sb::MedianFilter5 filter;
sb::SensorHealth health;
sb::WarningHysteresis warning;
uint32_t handAt=0, levelAt=0, logAt=0;
int fill=-1;

float readDistance(int trig, int echo) {
  digitalWrite(trig, LOW); delayMicroseconds(2);
  digitalWrite(trig, HIGH); delayMicroseconds(10); digitalWrite(trig, LOW);
  // Gioi han cho echo 25 ms, tranh treo khi cam bien mat tin hieu.
  unsigned long us=pulseIn(echo, HIGH, 25000);
  return us ? us * 0.0343f / 2.0f : -1.0f;
}

void showLevel(int percent) {
  // Moi LED = 12.5%; lam tron len de muc >0 luon co den.
  int count=percent <= 0 ? 0 : (percent*8+99)/100;
  uint8_t bits=count >= 8 ? 255 : (1u << count)-1;
  digitalWrite(LATCH, LOW);
  // MSBFIRST: bit 0 ket thuc tai Q0, bit 7 tai Q7.
  shiftOut(DATA, CLOCK, MSBFIRST, bits);
  digitalWrite(LATCH, HIGH); // Chot dong thoi 8 dau ra.
}

void setup() {
  Serial.begin(115200);
  for (int pin : {HAND_TRIG, LEVEL_TRIG, BUZZER, WARNING_LED, DATA, CLOCK, LATCH}) {
    pinMode(pin, OUTPUT); digitalWrite(pin, LOW);
  }
  pinMode(HAND_ECHO, INPUT); pinMode(LEVEL_ECHO, INPUT);
  servo.setPeriodHertz(50); servo.attach(SERVO_PIN, 500, 2400); servo.write(0);
  showLevel(0);
  Serial.println("SmartBin + 74HC595 | hand<=20cm | empty=40cm | full=5cm");
}

void loop() {
  uint32_t now=millis();
  if (uint32_t(now-handAt)>=200) {
    handAt=now;
    hand.update(readDistance(HAND_TRIG, HAND_ECHO));
  }
  auto event=lid.update(hand.present, now);
  if (event!=sb::LID_NONE) {
    servo.write(lid.open ? 90 : 0);
    filter.reset(); // Khong tron mau truoc/sau khi mo nap.
  }
  // Chi do muc rac khi nap da dong yen 1 giay.
  if (lid.closedAndSettled(now, 1000) && uint32_t(now-levelAt)>=1000) {
    levelAt=now;
    float cm=readDistance(LEVEL_TRIG, LEVEL_ECHO);
    bool valid=sb::isValidDistance(cm);
    health.update(valid);
    if (valid) {
      filter.push(cm);
      if (filter.ready()) {
        fill=sb::computeFillPercent(filter.median(),40,5);
        warning.update(fill);
      }
    } else {
      filter.reset();
      if (!health.ok) fill=-1;
    }
  }
  bool blink=(now/250)%2;
  digitalWrite(WARNING_LED, warning.on && blink);
  // tone tao am cho buzzer mo phong; khong dung delay dai.
  if (warning.on && blink) tone(BUZZER, 2000); else noTone(BUZZER);
  // Loi cam bien: 8 LED nhap nhay; chua co mau: tat tat ca.
  showLevel(!health.ok ? (blink ? 100 : 0) : fill);
  if (uint32_t(now-logAt)>=1000) {
    logAt=now;
    Serial.printf("fill=%d%% lid=%s hand=%d sensor_ok=%d warning=%d\n",
      fill,lid.open ? "open" : "closed",hand.present,health.ok,warning.on);
  }
}
