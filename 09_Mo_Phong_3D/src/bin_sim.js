// =====================================================================
// bin_sim.js - LOGIC MỘT THÙNG RÁC MÔ PHỎNG (không phụ thuộc đồ họa)
// Cùng thuật toán, cùng tham số với firmware ESP32 (config.h + smartbin_logic.h)
// để dữ liệu thùng 3D và thùng thật có ý nghĩa giống hệt nhau.
// =====================================================================
export const CFG = {
  LID_HOLD_MS: 3000,        // hết người 3 s -> đóng nắp
  REMOTE_OPEN_MS: 10000,    // lệnh open_lid giữ nắp mở 10 s
  LEVEL_SETTLE_MS: 1000,    // nắp đóng yên 1 s mới đo mức rác (cảm biến gắn dưới nắp)
  LEVEL_SENSE_MS: 1000,
  LEVEL_EMPTY_CM: 40.0,
  LEVEL_FULL_CM: 5.0,
  WARN_ON_PERCENT: 90,
  WARN_OFF_PERCENT: 80,
  TELEMETRY_MS: 10000,      // heartbeat
  MIN_PUBLISH_GAP_MS: 1000,
  FILL_REPORT_STEP: 5,
  FW: 'sim3d-1.0'
};

export const fillToDistance = f => Math.round((CFG.LEVEL_EMPTY_CM - f / 100 * (CFG.LEVEL_EMPTY_CM - CFG.LEVEL_FULL_CM)) * 10) / 10;
export function computeFillPercent(d) {
  const pct = (CFG.LEVEL_EMPTY_CM - d) / (CFG.LEVEL_EMPTY_CM - CFG.LEVEL_FULL_CM) * 100;
  return Math.round(Math.max(0, Math.min(100, pct)));
}

// Tách lệnh: "ping" hoặc {"cmd":"open_lid","req_id":"..."} (giống sb::parseCommand)
export function parseCommand(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (t[0] === '{') {
    try { const o = JSON.parse(t); return typeof o.cmd === 'string' && o.cmd ? { cmd: o.cmd, req_id: String(o.req_id || '') } : null; }
    catch (e) { return null; }
  }
  return { cmd: t.split(/\s+/)[0], req_id: '' };
}

export class BinSim {
  constructor(id, now = Date.now()) {
    this.id = id;
    this.actualFill = 0;            // lượng rác THỰC trong thùng (0..100)
    this.measuredFill = null;       // % do "cảm biến" đo được (null = chưa đo)
    this.distanceCm = null;
    this.lidOpen = false;
    this.hand = false;
    this.lastHandMs = 0;
    this.lidChangedMs = now - 5000;
    this.remoteHold = false; this.remoteUntil = 0;
    this.warning = false;
    this.sensorOk = true;
    this.seq = 0;
    this.startMs = now;
    this.lastSense = 0; this.lastPublish = 0; this.lastTelemetry = now;
    this.lastReportedFill = -100;
    this.pending = true;            // gửi telemetry ngay khi kết nối
    this.events = [];               // nhật ký sự kiện cho giao diện
  }

  _event(text) { this.events.push(text); if (this.events.length > 50) this.events.shift(); }

  // ---- Đầu vào từ môi trường 3D ----
  setHand(present, now = Date.now()) {
    if (present === this.hand) return;
    this.hand = present;
    if (present) this.lastHandMs = now;
    this._event(present ? 'Phát hiện người dùng trong vùng cảm biến' : 'Người dùng rời vùng cảm biến');
    this.pending = true;
  }
  addTrash(pct) { this.actualFill = Math.max(0, Math.min(100, this.actualFill + pct)); }
  setActualFill(pct) { this.actualFill = Math.max(0, Math.min(100, Math.round(pct))); }
  collect() { this.actualFill = 0; this._event('Lao công đã thu gom (rác = 0%)'); }
  setSensorFault(fault) {
    this.sensorOk = !fault; this.pending = true;
    this._event(fault ? 'Giả lập lỗi cảm biến mức rác' : 'Cảm biến mức rác hoạt động lại');
  }

  // Nút "Open Lid" / "Close Lid" trên giao diện mô phỏng (thao tác tại chỗ)
  manualOpen(now = Date.now()) { this.remoteHold = true; this.remoteUntil = now + CFG.REMOTE_OPEN_MS; this._openLid(now, 'nút Open Lid, giữ 10 s'); }
  manualClose(now = Date.now()) {
    if (this.hand) { this._event('Không đóng: còn người trước cảm biến'); return false; }
    this.remoteHold = false; this.lastHandMs = now - CFG.LID_HOLD_MS; this._closeLid(now, 'nút Close Lid'); return true;
  }

  _openLid(now, why) { if (!this.lidOpen) { this.lidOpen = true; this.lidChangedMs = now; this.pending = true; this._event('Mở nắp (' + why + ')'); } }
  _closeLid(now, why) { if (this.lidOpen) { this.lidOpen = false; this.lidChangedMs = now; this.pending = true; this._event('Đóng nắp (' + why + ')'); } }

  // ---- Vòng lặp: gọi liên tục (mỗi khung hình) ----
  tick(now = Date.now()) {
    // (1) Nắp - giống sb::LidController
    if (this.remoteHold && now >= this.remoteUntil) { this.remoteHold = false; this.lastHandMs = Math.min(this.lastHandMs, now - CFG.LID_HOLD_MS); }
    if (this.hand) { this.lastHandMs = now; this._openLid(now, 'có người'); }
    else if (this.lidOpen && !this.remoteHold && now - this.lastHandMs >= CFG.LID_HOLD_MS) this._closeLid(now, 'hết người 3 s');

    // (2) Mức rác: chỉ đo khi nắp đã đóng yên
    if (now - this.lastSense >= CFG.LEVEL_SENSE_MS) {
      this.lastSense = now;
      if (!this.lidOpen && now - this.lidChangedMs >= CFG.LEVEL_SETTLE_MS && this.sensorOk) {
        this.distanceCm = fillToDistance(this.actualFill);
        this.measuredFill = computeFillPercent(this.distanceCm);
        const prev = this.warning;
        if (!this.warning && this.measuredFill >= CFG.WARN_ON_PERCENT) this.warning = true;
        else if (this.warning && this.measuredFill < CFG.WARN_OFF_PERCENT) this.warning = false;
        if (prev !== this.warning) { this.pending = true; this._event(this.warning ? 'CẢNH BÁO ĐẦY ≥ 90% (LED + buzzer)' : 'Hết cảnh báo (< 80%)'); }
        if (Math.abs(this.measuredFill - this.lastReportedFill) >= CFG.FILL_REPORT_STEP) this.pending = true;
      }
    }
  }

  /** Trả về lý do cần gửi telemetry ('change' | 'periodic') hoặc null */
  due(now = Date.now()) {
    if (this.pending && now - this.lastPublish >= CFG.MIN_PUBLISH_GAP_MS) return 'change';
    if (now - this.lastTelemetry >= CFG.TELEMETRY_MS) return 'periodic';
    return null;
  }

  telemetry(now = Date.now()) {
    this.seq++;
    this.lastPublish = now; this.lastTelemetry = now; this.pending = false;
    if (this.measuredFill !== null) this.lastReportedFill = this.measuredFill;
    return {
      bin_id: this.id,
      fill_level: this.measuredFill,
      distance_cm: this.distanceCm,
      lid_status: this.lidOpen ? 'open' : 'closed',
      hand_detected: this.hand,
      warning: this.warning,
      sensor_ok: this.sensorOk,
      rssi: null,                       // thùng mô phỏng không có Wi-Fi thật
      uptime_s: Math.floor((now - this.startMs) / 1000),
      ts: Math.floor(now / 1000),
      seq: this.seq,
      fw: CFG.FW,
      source: 'sim3d',
      simulated: true
    };
  }

  /** Xử lý lệnh từ Dashboard. Trả về {response, sendTelemetry} */
  handleCommand(text, now = Date.now()) {
    const c = parseCommand(text);
    const resp = (cmd, req, ok, detail) => ({ bin_id: this.id, req_id: req, cmd, ok, detail });
    if (!c) return { response: resp('?', '', false, 'payload khong hop le'), sendTelemetry: false };
    this._event('Nhận lệnh từ Dashboard: ' + c.cmd);
    switch (c.cmd) {
      case 'ping': return { response: resp(c.cmd, c.req_id, true, 'pong'), sendTelemetry: true };
      case 'open_lid':
        this.remoteHold = true; this.remoteUntil = now + CFG.REMOTE_OPEN_MS;
        this._openLid(now, 'lệnh từ Dashboard, giữ 10 s');
        return { response: resp(c.cmd, c.req_id, true, 'nap mo 10 s'), sendTelemetry: false };
      case 'close_lid':
        if (this.hand) return { response: resp(c.cmd, c.req_id, false, 'co nguoi truoc cam bien - khong dong'), sendTelemetry: false };
        this.remoteHold = false; this.lastHandMs = now - CFG.LID_HOLD_MS;
        this._closeLid(now, 'lệnh từ Dashboard');
        return { response: resp(c.cmd, c.req_id, true, 'nap da dong'), sendTelemetry: false };
      default:
        return { response: resp(c.cmd, c.req_id, false, 'lenh khong ho tro'), sendTelemetry: false };
    }
  }
}
