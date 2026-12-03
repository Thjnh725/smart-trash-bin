// =====================================================================
// app.js - GIAO DIỆN ĐIỀU KHIỂN MÔ PHỎNG 3D + KẾT NỐI MQTT
// =====================================================================
import { BinSim, CFG } from './bin_sim.js';
import { BinNode, Observer } from './network.js';

const SIM_BINS = [
  { id: 'BIN001', color: 0x16a34a, x: -3 },   // xanh lá
  { id: 'BIN002', color: 0x2563eb, x: 0 },    // xanh dương
  { id: 'BIN003', color: 0xea580c, x: 3 }     // cam
];
const TWIN_COLOR = 0x7c3aed;                  // tím: bản sao ESP32 thật / Wokwi
const STALE_MS = 30000;
const PRESETS = {
  hivemq: 'wss://YOUR-CLUSTER.s1.eu.hivemq.cloud:8884/mqtt',
  local: 'ws://127.0.0.1:8083/mqtt'
};
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- lưu cấu hình (chỉ trên máy này)
const store = {
  get() { try { return JSON.parse(localStorage.getItem('smartbin3d.conn') || 'null'); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem('smartbin3d.conn', JSON.stringify(v)); } catch (e) { /* bỏ qua */ } },
  clear() { try { localStorage.removeItem('smartbin3d.conn'); } catch (e) { /* bỏ qua */ } }
};

// ---------------------------------------------------------------- cảnh thay thế khi không tải được Three.js
class NullScene {
  constructor(container) {
    this.v = new Map();
    container.innerHTML = '<div class="no3d">Không tải được thư viện Three.js (cần Internet tới cdn.jsdelivr.net).<br>' +
      'Mô phỏng vẫn chạy đầy đủ logic và MQTT, chỉ không vẽ hình 3D.</div>';
  }
  addBin(id) { this.v.set(id, { inZone: false }); }
  walk(id, toBin, cb) { setTimeout(() => { this.v.get(id).inZone = toBin; if (cb) cb(); }, 1400); }
  isPersonInZone(id) { return !!(this.v.get(id) || {}).inZone; }
  dropBag(id, cb) { setTimeout(cb, 700); }
  select() {} apply() {} frame() {} resize() {}
}

// ---------------------------------------------------------------- trạng thái ứng dụng
const app = {
  scene: null, conn: null, sims: new Map(), twins: new Map(), observer: null,
  selected: 'BIN001', busy: new Set(), log: [], sound: false, audio: null
};
window.smartbin = app;                        // để kiểm thử tự động / gỡ lỗi trên Console

function statusOf(b) {
  if (!b.online) return ['offline', 'Mất kết nối'];
  if (b.warning || (b.fill ?? -1) >= 90) return ['full', 'Đầy – cần thu gom'];
  if (!b.sensorOk) return ['sensor', 'Lỗi cảm biến'];
  return ['normal', 'Bình thường'];
}
function labelHtml(id, b, tag) {
  const [cls, txt] = statusOf(b);
  return `<b>${esc(id)}</b> <span class="tag">${tag}</span><br>` +
    `${b.fill === null || b.fill === undefined ? '—' : b.fill + '%'} · nắp ${b.lidOpen ? 'MỞ' : 'đóng'}<br><span class="st ${cls}">${txt}</span>`;
}

function addLog(id, dir, text) {
  const t = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  app.log.push({ t, id, dir, text: text.length > 220 ? text.slice(0, 220) + '…' : text });
  if (app.log.length > 80) app.log.shift();
  app.logDirty = true;
}

// ---------------------------------------------------------------- kết nối
function readConnForm() {
  return { url: $('#url').value.trim(), username: $('#user').value.trim(), password: $('#pass').value };
}
function connectAll() {
  const conn = readConnForm();
  if (!/^wss?:\/\//.test(conn.url)) { alert('URL phải bắt đầu bằng ws:// hoặc wss:// (HiveMQ Cloud: wss://...:8884/mqtt)'); return; }
  if (/:8883(\/|$)/.test(conn.url)) { alert('Cổng 8883 là MQTT TCP, trình duyệt không dùng được. HiveMQ Cloud WebSocket dùng cổng 8884, đường dẫn /mqtt.'); return; }
  app.conn = conn;
  if ($('#remember').checked) store.set({ url: conn.url, username: conn.username, password: conn.password });
  else store.set({ url: conn.url, username: conn.username });       // không lưu mật khẩu nếu không chọn
  for (const s of app.sims.values()) { s.node.conn = conn; s.node.connect(); }
  if (app.observer) app.observer.stop();
  app.observer = new Observer(conn, onObserved);
  app.observer.connect();
  addLog('*', 'sys', 'Kết nối tới ' + conn.url);
}
function disconnectAll() {
  for (const s of app.sims.values()) { s.node.wantOnline = false; if (s.node.client) s.node.client.end(false); s.node.online = false; }
  if (app.observer) { app.observer.stop(); app.observer = null; }
  addLog('*', 'sys', 'Đã ngắt kết nối (DISCONNECT sạch, availability giữ "online" cuối cùng)');
}

// Dữ liệu thùng KHÁC (ESP32 thật / Wokwi) -> digital twin
function onObserved(id, kind, data) {
  if (app.sims.has(id)) return;                    // thùng 3D của chính trang này
  let tw = app.twins.get(id);
  if (!tw) {
    if (app.twins.size >= 3) return;
    const x = 6 + app.twins.size * 3;
    app.scene.addBin(id, x, TWIN_COLOR, 'twin');
    tw = { id, tele: null, avail: 'unknown', lastSeen: 0 };
    app.twins.set(id, tw);
    addLog(id, 'sys', 'Phát hiện thiết bị ngoài mô phỏng -> tạo bản sao số (digital twin)');
    renderBinList();
  }
  if (kind === 'telemetry') { tw.tele = data; tw.lastSeen = Date.now(); }
  else { tw.avail = data; if (data === 'online') tw.lastSeen = Date.now(); }
}

// ---------------------------------------------------------------- thao tác trên thùng 3D
function sel() { return app.sims.get(app.selected); }
function guard(fn) {
  return () => {
    const s = sel();
    if (!s) { addLog('*', 'sys', 'Thùng đang chọn là bản sao thiết bị thật: chỉ xem, không điều khiển được từ mô phỏng'); return; }
    fn(s);
  };
}
const actions = {
  approach: guard(s => {
    if (app.busy.has(s.id)) return;
    app.busy.add(s.id);
    app.scene.walk(s.id, true, () => setTimeout(() => app.scene.walk(s.id, false, () => app.busy.delete(s.id)), 2500));
  }),
  addTrash: guard(s => {
    if (app.busy.has(s.id)) return;
    app.busy.add(s.id);
    app.scene.walk(s.id, true, () => setTimeout(() => app.scene.dropBag(s.id, () => {
      s.sim.addTrash(10);
      s.sim._event('Bỏ rác: +10% (rác thực ' + s.sim.actualFill + '%)');
      setTimeout(() => app.scene.walk(s.id, false, () => app.busy.delete(s.id)), 500);
    }), 600));
  }),
  openLid: guard(s => s.sim.manualOpen()),
  closeLid: guard(s => s.sim.manualClose()),
  reset: guard(s => { s.sim.collect(); }),
  full: guard(s => { s.sim.setActualFill(95); s.sim._event('Giả lập đầy: rác thực 95%'); }),
  offline: guard(s => {
    if (s.node.wantOnline) s.node.dropConnection();
    else if (app.conn) { s.node.conn = app.conn; s.node.connect(); }
  }),
  sensor: guard(s => s.sim.setSensorFault(s.sim.sensorOk))
};

// ---------------------------------------------------------------- giao diện
function viewModel(id) {
  const s = app.sims.get(id);
  if (s) return {
    kind: 'sim', fill: s.sim.measuredFill, actual: s.sim.actualFill, dist: s.sim.distanceCm, lidOpen: s.sim.lidOpen,
    warning: s.sim.warning, online: s.node.online, sensorOk: s.sim.sensorOk, hand: s.sim.hand, seq: s.sim.seq,
    lastPub: s.sim.lastPublish
  };
  const tw = app.twins.get(id); if (!tw) return null;
  const t = tw.tele || {};
  const stale = Date.now() - (tw.lastSeen || 0) > STALE_MS;
  return {
    kind: 'twin', fill: typeof t.fill_level === 'number' ? t.fill_level : null, actual: typeof t.fill_level === 'number' ? t.fill_level : 0,
    dist: t.distance_cm, lidOpen: t.lid_status === 'open', warning: t.warning === true,
    online: tw.avail !== 'offline' && !stale, sensorOk: t.sensor_ok !== false, hand: t.hand_detected === true,
    seq: t.seq, lastPub: tw.lastSeen, source: t.source || '?'
  };
}

function renderBinList() {
  const ids = [...app.sims.keys(), ...app.twins.keys()];
  $('#bins').innerHTML = ids.map(id => {
    const b = viewModel(id); const [cls, txt] = statusOf(b);
    const tag = b.kind === 'sim' ? '3D' : (b.source === 'wokwi' ? 'Wokwi' : 'ESP32');
    return `<button class="bin ${id === app.selected ? 'on' : ''}" data-id="${esc(id)}"><b>${esc(id)}</b> <span class="tag">${tag}</span>` +
      `<span class="pct">${b.fill === null ? '—' : b.fill + '%'}</span><span class="st ${cls}">${txt}</span></button>`;
  }).join('');
  document.querySelectorAll('#bins .bin').forEach(el => el.onclick = () => choose(el.dataset.id));
}
function choose(id) { app.selected = id; app.scene.select(id); renderBinList(); renderInfo(); }

function renderInfo() {
  const b = viewModel(app.selected); if (!b) return;
  const [cls, txt] = statusOf(b);
  const t = b.lastPub ? new Date(b.lastPub).toLocaleTimeString('vi-VN', { hour12: false }) : '—';
  $('#info').innerHTML = `
    <tr><th>Mã thùng</th><td><b>${esc(app.selected)}</b> (${b.kind === 'sim' ? 'thùng mô phỏng 3D' : 'bản sao thiết bị thật – chỉ xem'})</td></tr>
    <tr><th>Mức đầy đo được</th><td>${b.fill === null ? '— (chưa đo)' : b.fill + '%'}${b.kind === 'sim' ? ` <span class="muted">· rác thực ${b.actual}%</span>` : ''}</td></tr>
    <tr><th>Khoảng cách cảm biến</th><td>${b.dist === null || b.dist === undefined ? '—' : b.dist + ' cm'}</td></tr>
    <tr><th>Nắp</th><td>${b.lidOpen ? 'MỞ' : 'Đóng'}</td></tr>
    <tr><th>Phát hiện người</th><td>${b.hand ? 'Có' : 'Không'}</td></tr>
    <tr><th>Cảnh báo (LED + buzzer)</th><td>${b.warning ? '<span class="st full">BẬT</span>' : 'Tắt'}</td></tr>
    <tr><th>Cảm biến mức rác</th><td>${b.sensorOk ? 'OK' : '<span class="st sensor">LỖI</span>'}</td></tr>
    <tr><th>Kết nối MQTT</th><td>${b.online ? '<span class="st normal">online</span>' : '<span class="st offline">offline</span>'}</td></tr>
    <tr><th>Trạng thái</th><td><span class="st ${cls}">${txt}</span></td></tr>
    <tr><th>Gói gần nhất</th><td>seq ${b.seq ?? '—'} lúc ${t}</td></tr>`;
  const isSim = b.kind === 'sim';
  document.querySelectorAll('[data-act]').forEach(el => { el.disabled = !isSim; });
  if (isSim) {
    const s = sel();
    $('#btn-offline').textContent = s.node.wantOnline ? 'Simulate Offline' : 'Reconnect';
    $('#btn-sensor').textContent = s.sim.sensorOk ? 'Lỗi cảm biến' : 'Sửa cảm biến';
    if (document.activeElement !== $('#fill')) { $('#fill').value = s.sim.actualFill; $('#fillv').textContent = s.sim.actualFill + '%'; }
    $('#events').innerHTML = s.sim.events.slice(-8).reverse().map(e => `<li>${esc(e)}</li>`).join('');
  } else $('#events').innerHTML = '<li>Bản sao số: hiển thị theo telemetry nhận từ broker.</li>';
}

function renderLog() {
  if (!app.logDirty) return; app.logDirty = false;
  $('#log').innerHTML = app.log.slice().reverse().map(l =>
    `<div class="l ${l.dir}"><span>${l.t}</span> <b>${l.dir === 'out' ? '▲ gửi' : l.dir === 'in' ? '▼ nhận' : '•'}</b> ${esc(l.text)}</div>`).join('');
}
function renderConn() {
  const n = [...app.sims.values()].filter(s => s.node.online).length;
  $('#connstate').innerHTML = n ? `<span class="st normal">${n}/3 thùng đã kết nối</span>` : '<span class="st offline">chưa kết nối</span>';
}

function beep() {
  try {
    app.audio = app.audio || new AudioContext();
    const o = app.audio.createOscillator(), g = app.audio.createGain();
    o.frequency.value = 2300; g.gain.value = 0.05; o.connect(g); g.connect(app.audio.destination);
    o.start(); o.stop(app.audio.currentTime + 0.2);
  } catch (e) { /* trình duyệt chặn âm thanh */ }
}

// ---------------------------------------------------------------- vòng lặp
// Logic + MQTT chạy bằng setInterval (vẫn chạy khi tab bị che, ~1 lần/giây);
// hình 3D vẽ bằng requestAnimationFrame (chỉ khi tab đang hiển thị).
let lastUi = 0, lastBeep = 0;
function simStep() {
  const now = Date.now();
  for (const s of app.sims.values()) {
    s.sim.setHand(app.scene.isPersonInZone(s.id), now);
    s.node.step(now);
    const b = viewModel(s.id);
    app.scene.apply(s.id, { actualFill: s.sim.actualFill, lidOpen: b.lidOpen, warning: b.warning, online: b.online, hand: b.hand,
      status: statusOf(b)[0], labelHtml: labelHtml(s.id, b, '3D') });
  }
  for (const id of app.twins.keys()) {
    const b = viewModel(id);
    app.scene.apply(id, { actualFill: b.actual, lidOpen: b.lidOpen, warning: b.warning, online: b.online, hand: b.hand,
      status: statusOf(b)[0], labelHtml: labelHtml(id, b, b.source === 'wokwi' ? 'Wokwi' : 'ESP32') });
  }
  if (now - lastUi > 300) { lastUi = now; renderBinList(); renderInfo(); renderLog(); renderConn(); }
  if (app.sound && now - lastBeep > 2000 && [...app.sims.values()].some(s => s.sim.warning)) { lastBeep = now; beep(); }
}
function renderLoop() { app.scene.frame(); requestAnimationFrame(renderLoop); }

// ---------------------------------------------------------------- khởi động
async function start() {
  const saved = store.get();
  const servedByNodeRed = location.protocol.startsWith('http') && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  $('#url').value = (saved && saved.url) || (servedByNodeRed ? PRESETS.local : PRESETS.hivemq);
  $('#user').value = (saved && saved.username) || '';
  $('#pass').value = (saved && saved.password) || '';
  $('#remember').checked = !!(saved && saved.password);
  $('#preset').onchange = e => { if (PRESETS[e.target.value]) $('#url').value = PRESETS[e.target.value]; };
  $('#btn-connect').onclick = connectAll;
  $('#btn-disconnect').onclick = disconnectAll;
  $('#btn-forget').onclick = () => { store.clear(); $('#pass').value = ''; $('#remember').checked = false; addLog('*', 'sys', 'Đã xóa thông tin đăng nhập đã lưu'); };
  $('#sound').onchange = e => { app.sound = e.target.checked; };
  document.querySelectorAll('[data-act]').forEach(el => { if (actions[el.dataset.act]) el.onclick = actions[el.dataset.act]; });
  $('#fill').oninput = e => { $('#fillv').textContent = e.target.value + '%'; };
  $('#fill').onchange = e => { const s = sel(); if (s) { s.sim.setActualFill(+e.target.value); s.sim._event('Đặt mức rác thực = ' + e.target.value + '%'); } };

  // Chờ module Three.js (nạp từ CDN) tối đa 8 s
  const SceneClass = await new Promise(res => {
    if (window.SmartBinScene) return res(window.SmartBinScene);
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (window.SmartBinScene) { clearInterval(iv); res(window.SmartBinScene); }
      else if (Date.now() - t0 > 8000) { clearInterval(iv); res(null); }
    }, 100);
  });
  const container = $('#view');
  app.scene = SceneClass ? new SceneClass(container, choose) : new NullScene(container);
  app.has3d = !!SceneClass;

  for (const b of SIM_BINS) {
    const sim = new BinSim(b.id);
    sim.setActualFill({ BIN001: 20, BIN002: 45, BIN003: 70 }[b.id]);    // mức rác ban đầu khác nhau
    const node = new BinNode(sim, null, {
      onStatus: (n, st, why) => { if (st !== 'sent') addLog(n.sim.id, 'sys', `${n.sim.id}: ${st} – ${why}`); },
      onLog: (id, dir, text) => addLog(id, dir, text)
    });
    app.sims.set(b.id, { id: b.id, sim, node });
    app.scene.addBin(b.id, b.x, b.color, 'sim');
  }
  choose('BIN001');
  addLog('*', 'sys', `Sẵn sàng. Ngưỡng đầy ${CFG.WARN_ON_PERCENT}% (tắt < ${CFG.WARN_OFF_PERCENT}%), đóng nắp sau ${CFG.LID_HOLD_MS / 1000} s không có người.`);
  if (new URLSearchParams(location.search).has('autoconnect') || (saved && saved.password && saved.url)) connectAll();
  setInterval(simStep, 100);
  requestAnimationFrame(renderLoop);
}
start();
