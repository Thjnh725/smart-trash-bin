// =====================================================================
// Kiểm thử đơn vị logic Smart Trash Bin trên máy tính (không cần ESP32)
// Chạy:  g++ -std=c++17 -I../lib/SmartBinLogic test_logic_native.cpp -o t && ./t
// In ra dòng JSON mẫu ở cuối để kiểm tra định dạng bằng công cụ JSON.
// =====================================================================
#include "smartbin_logic.h"
#include <cstdio>
#include <cmath>
#include <cstring>

static int passed = 0, failed = 0;
#define CHECK(name, cond) do { if (cond) { passed++; printf("PASS  %s\n", name); } \
                               else { failed++; printf("FAIL  %s\n", name); } } while (0)

int main() {
  using namespace sb;
  const float E = 40.0f, F = 5.0f;   // giống config.h

  // ---- Công thức % đầy ----
  CHECK("fill: thung rong 40 cm -> 0%",          computeFillPercent(40.0f, E, F) == 0);
  CHECK("fill: 22.5 cm -> 50%",                  computeFillPercent(22.5f, E, F) == 50);
  CHECK("fill: 8.5 cm -> 90% (dung nguong)",     computeFillPercent(8.5f, E, F) == 90);
  CHECK("fill: 5 cm -> 100%",                    computeFillPercent(5.0f, E, F) == 100);
  CHECK("fill: 3 cm (sat cam bien) -> 100%",     computeFillPercent(3.0f, E, F) == 100);
  CHECK("fill: 60 cm (xa hon day) -> 0%",        computeFillPercent(60.0f, E, F) == 0);
  CHECK("fill: cau hinh sai -> 0%",              computeFillPercent(10.0f, 5.0f, 40.0f) == 0);

  // ---- Số đo hợp lệ ----
  CHECK("valid: -1 (khong echo) la loi",          !isValidDistance(-1));
  CHECK("valid: 1 cm (vung mu) la loi",           !isValidDistance(1.0f));
  CHECK("valid: 450 cm la loi",                   !isValidDistance(450.0f));
  CHECK("valid: 25 cm hop le",                    isValidDistance(25.0f));

  // ---- Lọc trung vị ----
  MedianFilter5 m;
  m.push(20); m.push(21);
  CHECK("median: chua du 3 mau",                  !m.ready());
  m.push(200);                                    // nhiễu
  CHECK("median: 3 mau {20,21,200} -> 21",        m.ready() && std::fabs(m.median() - 21) < 0.01);
  m.push(22); m.push(19);
  CHECK("median: 5 mau co 1 nhieu -> 21",         std::fabs(m.median() - 21) < 0.01);
  m.push(300); m.push(310);                       // vòng đệm: còn {200,22,19,300,310}
  CHECK("median: vong dem 5 mau moi nhat -> 200", std::fabs(m.median() - 200) < 0.01);

  // ---- Cảnh báo có trễ ----
  WarningHysteresis w;
  CHECK("warn: 89% chua bat",                     !w.update(89) && !w.on);
  CHECK("warn: 90% bat (co thay doi)",            w.update(90) && w.on);
  CHECK("warn: 85% van bat",                      !w.update(85) && w.on);
  CHECK("warn: 80% van bat",                      !w.update(80) && w.on);
  CHECK("warn: 79% tat",                          w.update(79) && !w.on);
  CHECK("warn: -1 (chua do) giu nguyen",          !w.update(-1) && !w.on);
  CHECK("warn: 95% bat",                          w.update(95) && w.on);

  // ---- Phát hiện tay ----
  HandDetector h;
  CHECK("hand: 1 lan 15 cm chua du",              !h.update(15));
  CHECK("hand: 2 lan lien tiep 15 cm -> co tay",  h.update(15));
  CHECK("hand: 30 cm -> het tay",                 !h.update(30));
  h.update(10);
  CHECK("hand: -1 (loi) xoa dem",                 !h.update(-1) && h.consecutive == 0);
  CHECK("hand: dung 20 cm tinh la co tay",        (h.update(20), h.update(20)));

  // ---- Điều khiển nắp ----
  LidController L; L.holdMs = 3000;
  CHECK("lid: ban dau dong",                      !L.open);
  CHECK("lid: co tay t=1000 -> MO",               L.update(true, 1000) == LID_OPENED && L.open);
  CHECK("lid: van co tay t=1200 -> khong doi",    L.update(true, 1200) == LID_NONE);
  CHECK("lid: het tay t=3000 (1.8 s) -> chua dong", L.update(false, 3000) == LID_NONE && L.open);
  CHECK("lid: tay quay lai t=4000 -> reset moc",  L.update(true, 4000) == LID_NONE);
  CHECK("lid: t=6500 (2.5 s) -> chua dong",       L.update(false, 6500) == LID_NONE && L.open);
  CHECK("lid: t=7000 (3 s) -> DONG",              L.update(false, 7000) == LID_CLOSED && !L.open);
  CHECK("lid: t=7500 chua on dinh -> khong do",   !L.closedAndSettled(7500, 1000));
  CHECK("lid: t=8000 on dinh -> duoc do",         L.closedAndSettled(8000, 1000));
  LidController W; W.holdMs = 3000;               // tràn millis() sau ~49,7 ngày
  W.update(true, 4294967000UL);
  CHECK("lid: tran millis van dong dung",         W.update(false, 2704UL) == LID_CLOSED);

  // ---- Sức khỏe cảm biến ----
  SensorHealth s; s.maxFails = 5;
  for (int i = 0; i < 4; i++) s.update(false);
  CHECK("sensor: 4 lan loi van ok",               s.ok);
  CHECK("sensor: lan loi thu 5 -> loi",           s.update(false) && !s.ok);
  CHECK("sensor: 1 lan doc tot -> ok lai",        s.update(true) && s.ok);

  // ---- JSON ----
  char buf[320];
  Telemetry t; t.binId = "BIN001"; t.fillLevel = 92; t.distanceCm = 7.8f; t.warning = true;
  t.rssi = -61; t.uptimeS = 120; t.seq = 7;
  int n = buildTelemetryJson(buf, sizeof(buf), t);
  CHECK("json: khong bi cat (< 320 ky tu)",       n > 0 && n < (int)sizeof(buf));
  printf("JSON1 %s\n", buf);
  Telemetry u;                                    // chưa có số đo
  buildTelemetryJson(buf, sizeof(buf), u);
  printf("JSON2 %s\n", buf);

  t.source = "wokwi"; t.simulated = true;
  buildTelemetryJson(buf, sizeof(buf), t);
  CHECK("json: co source va simulated (v4)",      strstr(buf, "\"source\":\"wokwi\"") && strstr(buf, "\"simulated\":true"));

  // ---- Lệnh từ Dashboard (v4) ----
  char c[20], r[40];
  CHECK("cmd: chu tron 'ping'",                   parseCommand("ping", c, sizeof c, r, sizeof r) && !strcmp(c, "ping") && r[0] == 0);
  CHECK("cmd: JSON co req_id",                    parseCommand("{\"cmd\":\"open_lid\",\"req_id\":\"r42\"}", c, sizeof c, r, sizeof r)
                                                  && !strcmp(c, "open_lid") && !strcmp(r, "r42"));
  CHECK("cmd: JSON co khoang trang",              parseCommand(" { \"req_id\": \"a1\", \"cmd\" : \"close_lid\" }", c, sizeof c, r, sizeof r)
                                                  && !strcmp(c, "close_lid") && !strcmp(r, "a1"));
  CHECK("cmd: JSON thieu cmd -> false",           !parseCommand("{\"x\":1}", c, sizeof c, r, sizeof r));
  CHECK("cmd: rong -> false",                     !parseCommand("", c, sizeof c, r, sizeof r));

  // ---- Mở/đóng nắp từ xa (v4) ----
  LidController R; R.holdMs = 3000;
  CHECK("remote: open_lid -> MO",                 R.remoteOpen(1000, 10000) == LID_OPENED && R.open);
  CHECK("remote: t=5000 khong tay -> van mo",     R.update(false, 5000) == LID_NONE && R.open);
  CHECK("remote: t=10999 -> van mo",              R.update(false, 10999) == LID_NONE && R.open);
  CHECK("remote: t=11000 het 10 s -> DONG",       R.update(false, 11000) == LID_CLOSED && !R.open);
  R.remoteOpen(20000, 10000);
  CHECK("remote: close_lid co tay -> tu choi",    !R.remoteClose(true, 21000) && R.open);
  CHECK("remote: close_lid khong tay -> dong",    R.remoteClose(false, 21000) && !R.open);
  CHECK("remote: sau close khong tu mo lai",      R.update(false, 22000) == LID_NONE && !R.open);
  LidController H; H.holdMs = 3000;               // remote hết hạn khi tay vẫn còn -> giữ mở theo tay
  H.remoteOpen(0, 1000); H.update(true, 900);
  CHECK("remote: het han nhung con tay -> mo",    H.update(true, 1500) == LID_NONE && H.open);
  CHECK("remote: tay roi 3 s -> dong",            H.update(false, 4500) == LID_CLOSED);

  printf("\nTONG KET: %d PASS, %d FAIL\n", passed, failed);
  return failed == 0 ? 0 : 1;
}
