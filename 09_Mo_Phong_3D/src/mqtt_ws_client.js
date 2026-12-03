// =====================================================================
// mqtt_ws_client.js - MQTT 3.1.1 CLIENT QUA WEBSOCKET (không cần thư viện)
// Chạy trong trình duyệt (mô phỏng 3D) và trong Node.js >= 22 (kiểm thử tự động).
// HiveMQ Cloud: wss://<cluster>.s1.eu.hivemq.cloud:8884/mqtt  (KHÔNG dùng 8883 - đó là TCP)
// Broker dự phòng: ws://127.0.0.1:8083/mqtt (10_Cong_Cu/mini_broker.js)
// =====================================================================
const te = new TextEncoder();
const td = new TextDecoder();

function encLen(n) {
  const out = [];
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 0x80; out.push(d); } while (n > 0);
  return out;
}
function str(s) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
function bytes(b) { return [b.length >> 8, b.length & 255, ...b]; }
function packet(type, flags, body) { return new Uint8Array([(type << 4) | flags, ...encLen(body.length), ...body]); }

export class MqttWsClient {
  /**
   * @param {object} o url, clientId, username, password, keepalive (s), will {topic,payload,qos,retain}
   *                   onConnect(), onMessage(topic, text, {retain, qos}), onClose(reason), onLog(dir, text)
   */
  constructor(o) {
    this.o = Object.assign({ keepalive: 30, onConnect() {}, onMessage() {}, onClose() {}, onLog() {} }, o);
    this.ws = null; this.connected = false; this.pid = 1; this.buf = new Uint8Array(0);
    this.pingTimer = null; this.subQueue = [];
  }

  connect() {
    const o = this.o;
    let ws;
    try { ws = new WebSocket(o.url, ['mqtt']); } catch (e) { o.onClose('URL không hợp lệ: ' + e.message); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      let flags = 0x02;                                       // clean session
      const pl = [...str(o.clientId)];
      if (o.will) {
        flags |= 0x04 | ((o.will.qos || 0) << 3) | (o.will.retain ? 0x20 : 0);
        pl.push(...str(o.will.topic), ...bytes(te.encode(o.will.payload)));
      }
      if (o.username) { flags |= 0x80; pl.push(...str(o.username)); }
      if (o.password) { flags |= 0x40; pl.push(...str(o.password)); }
      const vh = [...str('MQTT'), 4, flags, o.keepalive >> 8, o.keepalive & 255];
      this._send(packet(1, 0, [...vh, ...pl]));
    };
    ws.onmessage = ev => this._feed(new Uint8Array(ev.data));
    ws.onerror = () => {};
    ws.onclose = ev => {
      const was = this.connected;
      this.connected = false;
      clearInterval(this.pingTimer);
      o.onClose(was ? 'mất kết nối' : ('không kết nối được (mã ' + ev.code + ')'));
    };
  }

  _send(p) { if (this.ws && this.ws.readyState === 1) this.ws.send(p); }

  publish(topic, payload, opt = {}) {
    if (!this.connected) return false;
    const qos = opt.qos ? 1 : 0;
    const body = [...str(topic)];
    if (qos) { body.push(this.pid >> 8, this.pid & 255); this.pid = this.pid % 65535 + 1; }
    body.push(...te.encode(typeof payload === 'string' ? payload : JSON.stringify(payload)));
    this._send(packet(3, (qos << 1) | (opt.retain ? 1 : 0), body));
    this.o.onLog('out', topic + '  ' + (typeof payload === 'string' ? payload : JSON.stringify(payload)));
    return true;
  }

  subscribe(filter, qos = 1) {
    if (!this.connected) { this.subQueue.push([filter, qos]); return; }
    const id = this.pid; this.pid = this.pid % 65535 + 1;
    this._send(packet(8, 2, [id >> 8, id & 255, ...str(filter), qos ? 1 : 0]));
  }

  /** force = true: đóng socket KHÔNG gửi DISCONNECT -> broker phát Last Will (giống ESP32 mất điện) */
  end(force = false) {
    clearInterval(this.pingTimer);
    if (!this.ws) return;
    if (!force) this._send(new Uint8Array([0xE0, 0]));
    try { this.ws.close(); } catch (e) { /* bỏ qua */ }
  }

  _feed(chunk) {
    const b = new Uint8Array(this.buf.length + chunk.length);
    b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
    for (;;) {
      if (this.buf.length < 2) return;
      let mult = 1, len = 0, i = 1, byte;
      do { if (i >= this.buf.length) return; byte = this.buf[i++]; len += (byte & 127) * mult; mult *= 128; } while (byte & 128);
      if (this.buf.length < i + len) return;
      const h = this.buf[0], body = this.buf.slice(i, i + len);
      this.buf = this.buf.slice(i + len);
      this._handle(h >> 4, h & 15, body);
    }
  }

  _handle(type, flags, b) {
    if (type === 2) {                                           // CONNACK
      if (b[1] !== 0) {
        const why = { 1: 'sai phiên bản giao thức', 2: 'client id bị từ chối', 3: 'broker không sẵn sàng',
                      4: 'sai username/password', 5: 'không có quyền' }[b[1]] || ('mã ' + b[1]);
        this.o.onClose('broker từ chối: ' + why);
        this.end(true);
        return;
      }
      this.connected = true;
      this.pingTimer = setInterval(() => this._send(new Uint8Array([0xC0, 0])), this.o.keepalive * 500);
      const q = this.subQueue; this.subQueue = [];
      q.forEach(([f, qos]) => this.subscribe(f, qos));
      this.o.onConnect();
    } else if (type === 3) {                                    // PUBLISH
      const qos = (flags >> 1) & 3, retain = !!(flags & 1);
      const tl = (b[0] << 8) | b[1];
      const topic = td.decode(b.slice(2, 2 + tl));
      let o = 2 + tl;
      if (qos > 0) { const p1 = b[o], p2 = b[o + 1]; o += 2; this._send(packet(4, 0, [p1, p2])); }
      const text = td.decode(b.slice(o));
      this.o.onLog('in', topic + '  ' + text);
      this.o.onMessage(topic, text, { retain, qos });
    }
    // PUBACK, SUBACK, PINGRESP: không cần xử lý thêm
  }
}
