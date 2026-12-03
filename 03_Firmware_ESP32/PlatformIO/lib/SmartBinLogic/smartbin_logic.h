// =====================================================================
// smartbin_logic.h - LOGIC THUẦN C++ CỦA SMART TRASH BIN
// Không phụ thuộc Arduino -> biên dịch và kiểm thử được trên máy tính (g++).
// main.cpp chỉ đọc cảm biến / điều khiển chân, mọi quyết định nằm ở đây.
// =====================================================================
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>

namespace sb {

// ---------------- Kiểm tra số đo HC-SR04 hợp lệ ---------------------------
// HC-SR04: tầm đo 2 cm - 400 cm. Ngoài khoảng này (hoặc -1 = không có echo) là lỗi.
inline bool isValidDistance(float cm) { return cm >= 2.0f && cm <= 400.0f; }

// ---------------- Tính phần trăm đầy --------------------------------------
// emptyCm: khoảng cách cảm biến -> đáy khi thùng rỗng (0 %)
// fullCm : khoảng cách cảm biến -> mặt rác khi coi là đầy (100 %)
// fill = (emptyCm - d) / (emptyCm - fullCm) * 100, làm tròn, giới hạn 0..100
inline int computeFillPercent(float distCm, float emptyCm, float fullCm) {
  if (emptyCm <= fullCm) return 0;                     // cấu hình sai
  float pct = (emptyCm - distCm) / (emptyCm - fullCm) * 100.0f;
  if (pct < 0) pct = 0;
  if (pct > 100) pct = 100;
  return (int)(pct + 0.5f);
}

// ---------------- Bộ lọc trung vị 5 mẫu -------------------------------------
// Loại bỏ giá trị nhảy bất thường của siêu âm (phản xạ lệch, nhiễu).
struct MedianFilter5 {
  float buf[5] = {0, 0, 0, 0, 0};
  int count = 0, idx = 0;
  void reset() { count = 0; idx = 0; }
  void push(float v) {
    buf[idx] = v;
    idx = (idx + 1) % 5;
    if (count < 5) count++;
  }
  bool ready(int minSamples = 3) const { return count >= minSamples; }
  float median() const {
    float t[5];
    for (int i = 0; i < count; i++) t[i] = buf[i];
    for (int i = 1; i < count; i++) {                  // insertion sort (tối đa 5 phần tử)
      float k = t[i]; int j = i - 1;
      while (j >= 0 && t[j] > k) { t[j + 1] = t[j]; j--; }
      t[j + 1] = k;
    }
    if (count == 0) return -1;
    if (count % 2 == 1) return t[count / 2];
    return (t[count / 2 - 1] + t[count / 2]) / 2.0f;
  }
};

// ---------------- Cảnh báo đầy có trễ (hysteresis) ---------------------------
// Bật khi fill >= onAt (90 %). Chỉ tắt khi fill < offBelow (80 %).
// Tránh LED/còi bật-tắt liên tục khi mức rác dao động quanh 90 %.
struct WarningHysteresis {
  int onAt = 90, offBelow = 80;
  bool on = false;
  // trả về true nếu trạng thái thay đổi
  bool update(int fill) {
    if (fill < 0) return false;                        // chưa có số đo -> giữ nguyên
    bool prev = on;
    if (!on && fill >= onAt) on = true;
    else if (on && fill < offBelow) on = false;
    return on != prev;
  }
};

// ---------------- Phát hiện tay (chống nhiễu) ----------------------------------
// Cần `required` lần đọc liên tiếp <= threshold mới coi là có tay.
// Một lần đọc xa/lỗi là coi như hết tay ngay (nắp vẫn giữ mở nhờ LidController).
struct HandDetector {
  float thresholdCm = 20.0f;
  int required = 2;
  int consecutive = 0;
  bool present = false;
  bool update(float cm) {
    if (isValidDistance(cm) && cm <= thresholdCm) {
      if (consecutive < required) consecutive++;
    } else {
      consecutive = 0;
    }
    present = (consecutive >= required);
    return present;
  }
};

// ---------------- Điều khiển nắp ------------------------------------------------
// Thời gian dùng uint32_t giống millis() của ESP32 -> phép trừ đúng cả khi millis() tràn.
// Mở ngay khi có tay. Đóng khi KHÔNG có tay liên tục >= holdMs.
// Vì mốc lastHandMs được cập nhật mỗi lần còn thấy tay, nắp không bao giờ đóng
// khi tay vẫn đang ở trước cảm biến.
enum LidEvent { LID_NONE = 0, LID_OPENED = 1, LID_CLOSED = 2 };
struct LidController {
  uint32_t holdMs = 3000;
  bool open = false;
  uint32_t lastHandMs = 0;
  uint32_t changedMs = 0;                         // thời điểm đổi trạng thái gần nhất
  bool remoteHold = false;                        // đang mở theo lệnh từ Dashboard
  uint32_t remoteUntilMs = 0;
  LidEvent update(bool hand, uint32_t now) {
    if (remoteHold && (int32_t)(now - remoteUntilMs) >= 0) {   // hết thời gian giữ theo lệnh
      remoteHold = false;
      lastHandMs = now - holdMs;                  // cho phép đóng ngay nếu không có tay
    }
    if (hand) {
      lastHandMs = now;
      if (!open) { open = true; changedMs = now; return LID_OPENED; }
    } else if (open && !remoteHold && (uint32_t)(now - lastHandMs) >= holdMs) {
      open = false; changedMs = now; return LID_CLOSED;
    }
    return LID_NONE;
  }
  // Lệnh "open_lid" từ Dashboard: mở và giữ mở holdForMs (vd. lao công kiểm tra thùng)
  LidEvent remoteOpen(uint32_t now, uint32_t holdForMs) {
    remoteHold = true;
    remoteUntilMs = now + holdForMs;
    if (!open) { open = true; changedMs = now; return LID_OPENED; }
    return LID_NONE;
  }
  // Lệnh "close_lid": AN TOÀN - không đóng khi đang có tay trước cảm biến
  bool remoteClose(bool handPresent, uint32_t now) {
    if (handPresent) return false;
    remoteHold = false;
    if (open) { open = false; changedMs = now; lastHandMs = now - holdMs; }
    return true;
  }
  // Nắp đã đóng và đứng yên ít nhất settleMs -> được phép đo mức rác
  bool closedAndSettled(uint32_t now, uint32_t settleMs) const {
    return !open && (uint32_t)(now - changedMs) >= settleMs;
  }
};

// ---------------- Sức khỏe cảm biến ------------------------------------------
// maxFails lần đọc lỗi liên tiếp -> sensor_ok = false. Một lần đọc tốt -> ok lại.
struct SensorHealth {
  int maxFails = 5;
  int fails = 0;
  bool ok = true;
  bool update(bool valid) {                            // trả về true nếu ok thay đổi
    bool prev = ok;
    if (valid) { fails = 0; ok = true; }
    else if (++fails >= maxFails) { ok = false; fails = maxFails; }
    return ok != prev;
  }
};

// ---------------- Dữ liệu và JSON telemetry -----------------------------------
struct Telemetry {
  const char* binId = "BIN001";
  int fillLevel = -1;            // -1 = chưa có số đo -> JSON null
  float distanceCm = -1;         // -1 = chưa có -> JSON null
  bool lidOpen = false;
  bool handDetected = false;
  bool warning = false;
  bool sensorOk = true;
  int rssi = 0;
  unsigned long uptimeS = 0;
  long long ts = 0;              // epoch giây; 0 = chưa đồng bộ NTP
  unsigned long seq = 0;
  const char* fw = "4.0.0";
  const char* source = "esp32";  // "esp32" | "wokwi" | "sim3d"
  bool simulated = false;        // true nếu không phải phần cứng thật
};

// Trả về số ký tự đã ghi (giống snprintf). Payload KHÔNG chứa thông tin đăng nhập.
inline int buildTelemetryJson(char* out, size_t size, const Telemetry& t) {
  char fill[8], dist[12];
  if (t.fillLevel < 0) snprintf(fill, sizeof(fill), "null");
  else snprintf(fill, sizeof(fill), "%d", t.fillLevel);
  if (t.distanceCm < 0) snprintf(dist, sizeof(dist), "null");
  else snprintf(dist, sizeof(dist), "%.1f", (double)t.distanceCm);
  return snprintf(out, size,
      "{\"bin_id\":\"%s\",\"fill_level\":%s,\"distance_cm\":%s,"
      "\"lid_status\":\"%s\",\"hand_detected\":%s,\"warning\":%s,"
      "\"sensor_ok\":%s,\"rssi\":%d,\"uptime_s\":%lu,\"ts\":%lld,"
      "\"seq\":%lu,\"fw\":\"%s\",\"source\":\"%s\",\"simulated\":%s}",
      t.binId, fill, dist,
      t.lidOpen ? "open" : "closed",
      t.handDetected ? "true" : "false",
      t.warning ? "true" : "false",
      t.sensorOk ? "true" : "false",
      t.rssi, t.uptimeS, t.ts, t.seq, t.fw, t.source,
      t.simulated ? "true" : "false");
}

// ---------------- Lệnh từ Dashboard -------------------------------------------
// Chấp nhận 2 dạng payload trên smartbin/<id>/cmd:
//   "ping"                                       (dạng cũ, tương thích ngược)
//   {"cmd":"open_lid","req_id":"r123"}           (dạng mới, có mã yêu cầu)
// Trả về true nếu tách được tên lệnh. reqId rỗng nếu không có.
inline bool extractJsonString(const char* json, const char* key, char* out, size_t size) {
  char pat[24];
  snprintf(pat, sizeof(pat), "\"%s\"", key);
  const char* p = strstr(json, pat);
  if (!p) return false;
  p += strlen(pat);
  while (*p == ' ' || *p == ':') p++;
  if (*p != '"') return false;
  p++;
  size_t n = 0;
  while (*p && *p != '"' && n + 1 < size) out[n++] = *p++;
  out[n] = '\0';
  return *p == '"';
}
inline bool parseCommand(const char* msg, char* cmd, size_t cmdSize, char* reqId, size_t reqSize) {
  cmd[0] = '\0'; reqId[0] = '\0';
  while (*msg == ' ' || *msg == '\n' || *msg == '\r' || *msg == '\t') msg++;
  if (*msg == '{') {
    if (!extractJsonString(msg, "cmd", cmd, cmdSize)) return false;
    extractJsonString(msg, "req_id", reqId, reqSize);
    return cmd[0] != '\0';
  }
  size_t n = 0;                                    // dạng chữ trơn
  while (msg[n] && msg[n] != ' ' && msg[n] != '\r' && msg[n] != '\n' && n + 1 < cmdSize) { cmd[n] = msg[n]; n++; }
  cmd[n] = '\0';
  return n > 0;
}

}  // namespace sb
