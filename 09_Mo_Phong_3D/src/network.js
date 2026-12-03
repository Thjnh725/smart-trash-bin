// =====================================================================
// network.js - NỐI THÙNG MÔ PHỎNG VỚI MQTT BROKER
// Mỗi thùng 3D là MỘT MQTT client riêng (giống mỗi thùng thật là một ESP32):
//   - Last Will "offline" trên smartbin/<id>/availability (retained, QoS 1)
//   - publish smartbin/<id>/telemetry (JSON, retained)
//   - subscribe CHỈ smartbin/<id>/cmd của chính nó -> không thể tạo vòng lặp lệnh
//   - publish smartbin/<id>/response khi xử lý lệnh
// Observer: client chỉ-đọc, theo dõi thùng KHÁC (ESP32 thật / Wokwi) để hiển thị
//           "bản sao số" (digital twin) trong cảnh 3D.
// =====================================================================
import { MqttWsClient } from './mqtt_ws_client.js';

export const TOPIC_ROOT = 'smartbin';
const rnd = () => Math.random().toString(16).slice(2, 8);

export class BinNode {
  constructor(sim, conn, hooks = {}) {
    this.sim = sim; this.conn = conn;
    this.hooks = Object.assign({ onStatus() {}, onLog() {} }, hooks);
    this.client = null; this.online = false; this.wantOnline = false;
    this.t = suffix => `${TOPIC_ROOT}/${sim.id}/${suffix}`;
  }

  connect() {
    this.wantOnline = true;
    if (this.client) this.client.end(true);
    const c = new MqttWsClient({
      url: this.conn.url, username: this.conn.username, password: this.conn.password,
      clientId: `sim3d-${this.sim.id}-${rnd()}`, keepalive: 15,
      will: { topic: this.t('availability'), payload: 'offline', qos: 1, retain: true },
      onConnect: () => {
        this.online = true;
        c.publish(this.t('availability'), 'online', { qos: 1, retain: true });
        c.subscribe(this.t('cmd'), 1);
        this.sim.pending = true;
        this.hooks.onStatus(this, 'online', 'đã kết nối broker');
      },
      onMessage: (topic, text) => this._onCmd(text),
      onClose: reason => {
        const was = this.online; this.online = false;
        this.hooks.onStatus(this, 'offline', reason);
        // tự kết nối lại sau 5 s (giống ESP32), trừ khi người dùng bấm "Mất kết nối"
        if (this.wantOnline && this.client === c) setTimeout(() => { if (this.wantOnline && this.client === c) this.connect(); }, was ? 2000 : 5000);
      },
      onLog: (dir, text) => this.hooks.onLog(this.sim.id, dir, text)
    });
    this.client = c;
    c.connect();
  }

  /** Giả lập mất điện / mất mạng: ngắt đột ngột, KHÔNG gửi DISCONNECT -> broker phát Last Will */
  dropConnection() {
    this.wantOnline = false;
    if (this.client) this.client.end(true);
    this.online = false;
    this.hooks.onStatus(this, 'offline', 'giả lập mất kết nối (broker sẽ phát Last Will "offline")');
  }

  step(now = Date.now()) {
    this.sim.tick(now);
    if (!this.online) return;
    const why = this.sim.due(now);
    if (why) this._publishTelemetry(why, now);
  }

  _publishTelemetry(why, now = Date.now()) {
    const t = this.sim.telemetry(now);
    this.client.publish(this.t('telemetry'), JSON.stringify(t), { qos: 0, retain: true });
    this.hooks.onStatus(this, 'sent', why);
    return t;
  }

  _onCmd(text) {
    const r = this.sim.handleCommand(text);
    if (r.sendTelemetry) this._publishTelemetry('ping');
    this.client.publish(this.t('response'), JSON.stringify(r.response), { qos: 1, retain: false });
  }
}

/** Client chỉ-đọc: nhận telemetry/availability của mọi thùng để vẽ digital twin */
export class Observer {
  constructor(conn, onData, onLog = () => {}) { this.conn = conn; this.onData = onData; this.onLog = onLog; this.client = null; }
  connect() {
    const c = new MqttWsClient({
      url: this.conn.url, username: this.conn.username, password: this.conn.password,
      clientId: `sim3d-observer-${rnd()}`, keepalive: 30,
      onConnect: () => {
        c.subscribe(`${TOPIC_ROOT}/+/telemetry`, 0);
        c.subscribe(`${TOPIC_ROOT}/+/availability`, 1);
      },
      onMessage: (topic, text, meta) => {
        const [, id, kind] = topic.split('/');
        if (kind === 'telemetry') { try { this.onData(id, 'telemetry', JSON.parse(text), meta); } catch (e) { /* bỏ qua JSON lỗi */ } }
        else if (kind === 'availability') this.onData(id, 'availability', text.trim(), meta);
      },
      onClose: () => { if (this.client === c) setTimeout(() => { if (this.client === c) this.connect(); }, 5000); }
    });
    this.client = c; c.connect();
  }
  stop() { const c = this.client; this.client = null; if (c) c.end(false); }
}
