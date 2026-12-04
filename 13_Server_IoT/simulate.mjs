import mqtt from 'mqtt';
import { createInterface } from 'node:readline';
import { SmartBinStateMachine } from '../3D/src/sim/binStateMachine.js';
import { DeviceSession } from '../3D/src/mqtt/deviceSession.js';
import { DEMO_DEVICES, PARK_STATIONS } from './park.mjs';
import { brokerConnection } from './mqtt_options.mjs';

const env = process.env;
// Thiết bị giả lập trên broker cloud nên dùng tài khoản THIẾT BỊ riêng (SIM_MQTT_USERNAME/PASSWORD),
// không dùng tài khoản smartbin-server.
const { url, options: brokerOptions } = brokerConnection({ ...env,
  MQTT_USERNAME: env.SIM_MQTT_USERNAME || env.MQTT_USERNAME, MQTT_PASSWORD: env.SIM_MQTT_PASSWORD || env.MQTT_PASSWORD });
const brokerUrl = new URL(url);
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(brokerUrl.hostname);
if (!local && (!['mqtts:', 'wss:'].includes(brokerUrl.protocol) || !env.SIM_BIN_ID || !env.SIM_DEVICE_PASSWORD)) {
  throw new Error('Broker từ xa cần TLS, SIM_BIN_ID và SIM_DEVICE_PASSWORD riêng.');
}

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

const single = Boolean(env.SIM_BIN_ID || env.SIM_DEVICE_PASSWORD);
const ids = single ? [env.SIM_BIN_ID || 'BIN_SIM_001'] : Object.keys(PARK_STATIONS);
const levels = [25, 95, 60];
const devices = new Map(ids.map((id, index) => [id, simulateBin(id,
  env.SIM_DEVICE_PASSWORD || DEMO_DEVICES[id] || DEMO_DEVICES.BIN_SIM_001, single ? 0 : levels[index])]));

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
  consoleInput.close();
  await Promise.allSettled([...devices.values()].map((device) => device.stop()));
});
