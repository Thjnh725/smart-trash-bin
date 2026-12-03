#!/usr/bin/env node
// =====================================================================
// mini_broker.js - MQTT BROKER CỤC BỘ (DỰ PHÒNG KHI DEMO KHÔNG CÓ INTERNET)
// Không cần cài thư viện: chỉ cần Node.js (đã có sẵn khi cài Node-RED).
//
//   node mini_broker.js            -> MQTT TCP :1883  +  MQTT WebSocket :8083
//
// Dùng cho:  Node-RED (localhost:1883, không TLS)
//            Mô phỏng 3D (ws://127.0.0.1:8083)
//            MQTTX (mqtt://127.0.0.1:1883)
// Hỗ trợ MQTT 3.1.1: CONNECT/CONNACK, PUBLISH QoS 0/1 (PUBACK), SUBSCRIBE với
// wildcard + và #, retained message, Last Will, keepalive, PINGREQ, DISCONNECT.
// KHÔNG kiểm tra mật khẩu, KHÔNG TLS -> CHỈ dùng trong mạng nội bộ khi demo.
// Hệ thống chính thức dùng HiveMQ Cloud (TLS 8883 / WSS 8884).
// =====================================================================
'use strict';
const net = require('net');
const http = require('http');
const crypto = require('crypto');

const TCP_PORT = +(process.env.MQTT_PORT || 1883);
const WS_PORT = +(process.env.WS_PORT || 8083);
const BIND_HOST = process.env.MQTT_BIND_HOST || '127.0.0.1';
const QUIET = process.env.QUIET === '1';
const log = (...a) => { if (!QUIET) console.log(new Date().toISOString().slice(11, 19), ...a); };

// ---------------------------------------------------------------- tiện ích mã hóa
function encLen(n) {
  const out = [];
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 0x80; out.push(d); } while (n > 0);
  return Buffer.from(out);
}
const encStr = s => { const b = Buffer.from(s, 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
const packet = (type, flags, body) => Buffer.concat([Buffer.from([(type << 4) | flags]), encLen(body.length), body]);

function topicMatch(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

// ---------------------------------------------------------------- trạng thái broker
const clients = new Map();      // clientId -> session
const retained = new Map();     // topic -> {payload, qos}

function route(topic, payload, qos, retain, fromId) {
  if (retain) {
    if (payload.length === 0) retained.delete(topic);
    else retained.set(topic, { payload, qos });
  }
  for (const c of clients.values()) {
    let best = -1;
    for (const [f, q] of c.subs) if (topicMatch(f, topic)) best = Math.max(best, q);
    if (best >= 0) c.send(topic, payload, Math.min(best, qos), false);
  }
  log(`PUB ${fromId || '-'} -> ${topic} (${payload.length} B, qos ${qos}${retain ? ', retain' : ''})`);
}

// ---------------------------------------------------------------- một kết nối MQTT
function Session(writeRaw, closeRaw, remote) {
  let buf = Buffer.alloc(0), id = null, will = null, keepalive = 0, lastSeen = Date.now(), nextPid = 1, closed = false;
  const s = { subs: new Map() };

  s.send = (topic, payload, qos, retain) => {
    let vh = encStr(topic);
    if (qos > 0) { const p = Buffer.alloc(2); p.writeUInt16BE(nextPid); nextPid = nextPid % 65535 + 1; vh = Buffer.concat([vh, p]); }
    writeRaw(packet(3, (qos << 1) | (retain ? 1 : 0), Buffer.concat([vh, payload])));
  };

  function end(reason, sendWill) {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    if (id && clients.get(id) === s) clients.delete(id);
    log(`DISCONNECT ${id || remote} (${reason})${sendWill && will ? ' -> Last Will ' + will.topic : ''}`);
    if (sendWill && will) route(will.topic, will.payload, will.qos, will.retain, id);
    closeRaw();
  }
  s.end = end;

  const timer = setInterval(() => {
    if (keepalive > 0 && Date.now() - lastSeen > keepalive * 1500) end('keepalive timeout', true);
  }, 1000);

  function handle(type, flags, b) {
    lastSeen = Date.now();
    let o = 0;
    const rdStr = () => { const n = b.readUInt16BE(o); o += 2; const v = b.slice(o, o + n); o += n; return v; };
    switch (type) {
      case 1: { // CONNECT
        rdStr(); const level = b[o++]; const cf = b[o++]; keepalive = b.readUInt16BE(o); o += 2;
        id = rdStr().toString() || ('anon-' + crypto.randomBytes(3).toString('hex'));
        if (cf & 0x04) will = { topic: rdStr().toString(), payload: rdStr(), qos: (cf >> 3) & 3, retain: !!(cf & 0x20) };
        if (level !== 4 && level !== 3) { writeRaw(packet(2, 0, Buffer.from([0, 1]))); return end('bad protocol', false); }
        const old = clients.get(id);
        if (old) old.end('takeover by same client id', false);
        clients.set(id, s);
        writeRaw(packet(2, 0, Buffer.from([0, 0])));
        log(`CONNECT ${id} from ${remote} keepalive=${keepalive}s${will ? ' will=' + will.topic : ''}`);
        break;
      }
      case 3: { // PUBLISH
        const qos = (flags >> 1) & 3, retain = !!(flags & 1);
        const topic = rdStr().toString();
        let pid = 0;
        if (qos > 0) { pid = b.readUInt16BE(o); o += 2; }
        route(topic, b.slice(o), Math.min(qos, 1), retain, id);
        if (qos === 1) { const p = Buffer.alloc(2); p.writeUInt16BE(pid); writeRaw(packet(4, 0, p)); }
        if (qos === 2) { const p = Buffer.alloc(2); p.writeUInt16BE(pid); writeRaw(packet(5, 0, p)); }
        break;
      }
      case 6: { const p = b.slice(0, 2); writeRaw(packet(7, 0, p)); break; }       // PUBREL -> PUBCOMP
      case 8: { // SUBSCRIBE
        const pid = b.slice(0, 2); o = 2; const granted = [];
        const newFilters = [];
        while (o < b.length) { const f = rdStr().toString(); const q = Math.min(b[o++] & 3, 1); s.subs.set(f, q); granted.push(q); newFilters.push([f, q]); }
        writeRaw(packet(9, 0, Buffer.concat([pid, Buffer.from(granted)])));
        log(`SUBSCRIBE ${id}: ${newFilters.map(x => x[0]).join(', ')}`);
        for (const [f, q] of newFilters)
          for (const [t, r] of retained) if (topicMatch(f, t)) s.send(t, r.payload, Math.min(q, r.qos), true);
        break;
      }
      case 10: { // UNSUBSCRIBE
        const pid = b.slice(0, 2); o = 2;
        while (o < b.length) s.subs.delete(rdStr().toString());
        writeRaw(packet(11, 0, pid));
        break;
      }
      case 12: writeRaw(packet(13, 0, Buffer.alloc(0))); break;                  // PINGREQ
      case 14: end('client DISCONNECT', false); break;                           // DISCONNECT sạch: không phát Will
      default: break;                                                            // PUBACK... bỏ qua
    }
  }

  s.feed = chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      let mult = 1, len = 0, i = 1, byte;
      do {
        if (i >= buf.length) return;
        byte = buf[i++]; len += (byte & 127) * mult; mult *= 128;
      } while (byte & 128);
      if (buf.length < i + len) return;
      const h = buf[0], body = buf.slice(i, i + len);
      buf = buf.slice(i + len);
      try { handle(h >> 4, h & 15, body); } catch (e) { log('protocol error', e.message); end('protocol error', true); return; }
    }
  };
  return s;
}

// ---------------------------------------------------------------- MQTT qua TCP
const tcp = net.createServer(sock => {
  const s = Session(d => { if (!sock.destroyed) sock.write(d); }, () => sock.destroy(), sock.remoteAddress);
  sock.on('data', d => s.feed(d));
  sock.on('close', () => s.end('socket closed', true));
  sock.on('error', () => s.end('socket error', true));
});

// ---------------------------------------------------------------- MQTT qua WebSocket
function wsFrame(data) {
  const n = data.length;
  let h;
  if (n < 126) h = Buffer.from([0x82, n]);
  else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x82; h[1] = 126; h.writeUInt16BE(n, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x82; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, data]);
}
// HTTP tĩnh (chỉ đọc) trên cùng cổng: mở mô phỏng 3D tại http://127.0.0.1:8083/
// Chỉ phục vụ file trong thư mục dự án, chỉ các đuôi an toàn.
const path = require('path'), fs = require('fs');
const PROJECT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
               '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const web = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/' || p === '') { res.writeHead(302, { Location: '/09_Mo_Phong_3D/index.html' }); return res.end(); }
  const file = path.resolve(PROJECT, '.' + p);
  const type = MIME[path.extname(file).toLowerCase()];
  if (!file.startsWith(PROJECT + path.sep) || !type || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Smart Trash Bin mini broker. MQTT WebSocket: ws://127.0.0.1:' + WS_PORT + '/mqtt  |  Mo phong 3D: http://127.0.0.1:' + WS_PORT + '/\n');
  }
  res.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
web.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  const protos = String(req.headers['sec-websocket-protocol'] || '').split(',').map(x => x.trim());
  const proto = protos.includes('mqtt') ? 'mqtt' : (protos.includes('mqttv3.1') ? 'mqttv3.1' : null);
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n' + (proto ? 'Sec-WebSocket-Protocol: ' + proto + '\r\n' : '') + '\r\n');
  const s = Session(d => { if (!sock.destroyed) sock.write(wsFrame(d)); }, () => sock.destroy(), 'ws:' + sock.remoteAddress);
  let wb = Buffer.alloc(0);
  sock.on('data', chunk => {
    wb = Buffer.concat([wb, chunk]);
    for (;;) {
      if (wb.length < 2) return;
      const op = wb[0] & 15, masked = wb[1] & 128; let len = wb[1] & 127, o = 2;
      if (len === 126) { if (wb.length < 4) return; len = wb.readUInt16BE(2); o = 4; }
      else if (len === 127) { if (wb.length < 10) return; len = Number(wb.readBigUInt64BE(2)); o = 10; }
      const mask = masked ? wb.slice(o, o + 4) : null; if (masked) o += 4;
      if (wb.length < o + len) return;
      const data = Buffer.from(wb.slice(o, o + len)); wb = wb.slice(o + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      if (op === 8) { s.end('websocket close', true); return; }
      if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8A, data.length]), data])); continue; }
      if (op === 2 || op === 0 || op === 1) s.feed(data);
    }
  });
  sock.on('close', () => s.end('websocket closed', true));
  sock.on('error', () => s.end('websocket error', true));
});

tcp.listen(TCP_PORT, BIND_HOST, () => console.log(`[mini-broker] MQTT TCP       : mqtt://${BIND_HOST}:${tcp.address().port}`));
web.listen(WS_PORT, BIND_HOST, () => {
  console.log(`[mini-broker] MQTT WebSocket : ws://127.0.0.1:${WS_PORT}/mqtt`);
  console.log(`[mini-broker] Mo phong 3D    : http://127.0.0.1:${WS_PORT}/`);
});
console.log('[mini-broker] Chi dung de demo noi bo. Nhan Ctrl+C de dung.');
module.exports = { tcp, web, clients, retained, topicMatch };
