import mqtt from 'mqtt';
import { createInterface } from 'node:readline';
import { SmartBinStateMachine } from '../3D/src/sim/binStateMachine.js';
import { DeviceSession } from '../3D/src/mqtt/deviceSession.js';
import { DEMO_DEVICES, PARK_STATIONS } from './park.mjs';
import { brokerConnection } from './mqtt_options.mjs';

const env = process.env;
// Tài khoản MQTT của thiết bị giả lập: SIM_MQTT_USERNAME/PASSWORD nếu có (nên dùng tài khoản riêng
// được phép smartbin/BIN_SIM_.../#), nếu không thì dùng tài khoản trong MQTT_USERNAME.
const { url, options: brokerOptions } = brokerConnection({ ...env,
  MQTT_USERNAME: env.SIM_MQTT_USERNAME || env.MQTT_USERNAME, MQTT_PASSWORD: env.SIM_MQTT_PASSWORD || env.MQTT_PASSWORD });
const brokerUrl = new URL(url);
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(brokerUrl.hostname);

// Danh sách thùng giả lập:
//   SIM_BIN_IDS=BIN_SIM_002,BIN_SIM_003,...  (nhiều thùng)  |  SIM_BIN_ID=BIN_SIM_001 (một thùng)
//   bỏ trống -> mọi thùng trong PARK_STATIONS mặc định (chỉ dùng với broker cục bộ)
// Mật khẩu ứng dụng từng thùng: SIM_DEVICE_PASSWORD (một thùng) hoặc lấy từ DEVICE_PASSWORDS trong .env.
const configured = JSON.parse(env.DEVICE_PASSWORDS || '{}');
const listed = env.SIM_BIN_IDS ? env.SIM_BIN_IDS.split(',').map((id) => id.trim()).filter(Boolean)
  : env.SIM_BIN_ID ? [env.SIM_BIN_ID] : null;
const ids = listed ?? Object.keys(PARK_STATIONS);
const passwordFor = (id) => (ids.length === 1 && env.SIM_DEVICE_PASSWORD) || configured[id] || (local ? DEMO_DEVICES[id] : undefined);
if (!local && (!['mqtts:', 'wss:'].includes(brokerUrl.protocol) || !listed || ids.some((id) => !passwordFor(id)))) {
  throw new Error('Broker từ xa cần TLS, SIM_BIN_IDS (hoặc SIM_BIN_ID) và mật khẩu riêng của từng thùng trong DEVICE_PASSWORDS.');
}
if (ids.some((id) => /^BIN_(REAL|WOKWI)_/.test(id))) throw new Error('Không giả lập trùng mã thiết bị thật/Wokwi.');

function simulateBin(id, password, initialFill) {
  const root = `smartbin/${id}`;
  const client = mqtt.connect(url, { ...brokerOptions,
    will: { topic: `${root}/availability`, payload: 'offline', qos: 1, retain: true } });
  const bin = new SmartBinStateMachine();
  if (initialFill > 0) bin.setPhysicalFill(initialFill);
  const send = (name, payload) => client.publish(`${root}/${name}`, JSON.stringify(payload), { qos: 0, retain: false });
  let session;

  function telemetry() {
    if (!session?.key || !client.connected) return;
    send('telemetry', { ...bin.toTelemetryPayload(id), key: session.key });
    bin.markTelemetryPublished();
  }

  client.on('connect', () => {
    client.subscribe([`${root}/auth/result`, `${root}/cmd`], { qos: 1 }, (err) => {
      if (err || !client.connected) return;
      session?.stop();
      session = new DeviceSession({ binId: id, password, send,
        uptime: () => Math.floor(bin.uptimeMs / 1000), onResult: (ok) => {
          console.log(`[${id}] AUTH ${ok ? 'PASS' : 'FAIL'}`);
          if (ok) telemetry();
        } });
      client.publish(`${root}/availability`, 'online', { retain: true });
      session.start();
    });
  });
  client.on('close', () => { session?.stop(); session = undefined; });
  client.on('error', (err) => console.error(`[${id}] MQTT: ${err.message}`));
  client.on('message', (topic, bytes, packet) => {
    if (!session || packet.retain) return;
    let data;
    try { data = JSON.parse(bytes); } catch { return; }
    if (topic === `${root}/auth/result`) return session.authResult(data);
    if (topic !== `${root}/cmd` || !session.accepts(data)) return;
    let response = { ok: true, message: 'pong' };
    if (data.cmd === 'open_lid') response = bin.openLid(true, bin.config.remoteOpenHoldMs);
    else if (data.cmd === 'close_lid') response = bin.closeLid();
    // Giả lập cảm biến từ xa (trang 3D) - giống lệnh sim_* của firmware Wokwi
    else if (data.cmd === 'sim_hand') { if (data.value) bin.approachHand(); else bin.leaveHand(); response = { ok: true, message: data.value ? 'gia lap: co tay' : 'gia lap: rut tay' }; }
    else if (data.cmd === 'sim_fill' && Number.isInteger(data.value)) { bin.setPhysicalFill(data.value); response = { ok: true, message: 'gia lap muc rac' }; }
    else if (data.cmd === 'sim_fault') { bin.setSensorError(true); response = { ok: true, message: 'gia lap loi cam bien' }; }
    else if (data.cmd === 'sim_clear') { bin.recover(); bin.leaveHand(); response = { ok: true, message: 'het gia lap' }; }
    else if (data.cmd !== 'ping') response = { ok: false, message: 'lenh khong ho tro' };
    send('response', { bin_id: id, req_id: data.req_id, cmd: data.cmd, key: session.key, ok: response.ok, detail: response.message });
    telemetry();
  });

  return {
    bin,
    tick(elapsed) {
      bin.tick(elapsed);
      if (bin.dueTelemetryReason()) telemetry();
    },
    async stop() {
      session?.stop();
      if (client.connected) await client.publishAsync(`${root}/availability`, 'offline', { qos: 1, retain: true });
      await client.endAsync(true);
    },
  };
}

const levels = [25, 95, 60, 40, 15, 72, 86, 50];
const devices = new Map(ids.map((id, index) => [id, simulateBin(id, passwordFor(id) || DEMO_DEVICES.BIN_SIM_001,
  ids.length === 1 ? 0 : levels[index % levels.length])]));

// Chế độ tự chạy (mặc định bật khi giả lập nhiều thùng, tắt bằng SIM_AUTO=0): người dân bỏ rác làm mức đầy
// tăng dần ở tốc độ khác nhau; thùng đầy khoảng 2 phút thì đội vệ sinh thu gom về 0%.
const auto = env.SIM_AUTO ? env.SIM_AUTO !== '0' : ids.length > 1;
const fullSince = new Map();
const autoTimer = auto ? setInterval(() => {
  const now = Date.now();
  for (const [index, [id, device]] of [...devices].entries()) {
    const fill = device.bin.physicalFillPct;
    if (fill >= 90) {
      if (!fullSince.has(id)) fullSince.set(id, now);
      if (now - fullSince.get(id) > 120_000) { device.bin.collectTrash(); fullSince.delete(id); console.log(`[${id}] đội vệ sinh đã thu gom`); }
      continue;
    }
    fullSince.delete(id);
    const busy = 0.25 + (index % 4) * 0.15; // mỗi vị trí đông người khác nhau
    if (Math.random() < busy) device.bin.setPhysicalFill(Math.min(100, fill + 2 + Math.random() * 6));
  }
}, 15_000) : null;
if (auto) console.log('Chế độ tự chạy: mức rác tăng dần, thùng đầy ~2 phút sẽ được thu gom (SIM_AUTO=0 để tắt).');

let last = Date.now();
const timer = setInterval(() => {
  const now = Date.now();
  for (const device of devices.values()) device.tick(now - last);
  last = now;
}, 50);
const consoleInput = createInterface({ input: process.stdin });
for (const [index, id] of ids.entries()) {
  const station = PARK_STATIONS[id];
  console.log(`${index + 1}. ${id}${station ? ` · ${station.code} · ${station.location}` : ''}`);
}
console.log('Nhập lệnh và số thùng, ví dụ: full 1 hoặc empty 2. Lệnh: full, empty, add, hand, leave, fault, recover.');
const actions = { full: (bin) => bin.fillTo95(), empty: (bin) => bin.collectTrash(), add: (bin) => bin.addTrash(),
  hand: (bin) => bin.approachHand(), leave: (bin) => bin.leaveHand(), fault: (bin) => bin.setSensorError(true), recover: (bin) => bin.recover() };
consoleInput.on('line', (line) => {
  const [action = '', target = '1', ...extra] = line.trim().split(/\s+/);
  if (!action) return;
  const targetId = /^\d+$/.test(target) ? ids[Number(target) - 1] : target.toUpperCase();
  const device = devices.get(targetId);
  if (device && Object.hasOwn(actions, action.toLowerCase()) && !extra.length) {
    actions[action.toLowerCase()](device.bin);
    console.log(`[${targetId}] ${action}`);
  } else console.log('Lệnh hoặc thùng không hợp lệ. Ví dụ: full 1 hoặc empty 2.');
});
process.once('SIGINT', async () => {
  clearInterval(timer);
  if (autoTimer) clearInterval(autoTimer);
  consoleInput.close();
  await Promise.allSettled([...devices.values()].map((device) => device.stop()));
});
