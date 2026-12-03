import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SmartBinStateMachine } from '../src/sim/binStateMachine.js';
import { SmartBinMqttClient, MQTT_ROLES } from '../src/mqtt/mqttClient.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');

function waitFor(predicate, timeoutMs = 4000, intervalMs = 30) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timeout waiting for condition'));
      }
    }, intervalMs);
  });
}

describe('Kiểm thử tích hợp MQTT hai chiều với mini_broker.js & Node-RED functions', () => {
  let broker;
  const wsPort = 38183;
  const tcpPort = 31983;
  const wsUrl = `ws://127.0.0.1:${wsPort}/mqtt`;

  beforeAll(() => {
    process.env.QUIET = '1';
    process.env.MQTT_PORT = String(tcpPort);
    process.env.WS_PORT = String(wsPort);
    broker = require(path.join(PROJECT_ROOT, '10_Cong_Cu', 'mini_broker.js'));
  });

  afterAll(() => {
    broker?.tcp?.close();
    broker?.web?.close();
  });

  it('trao đổi hai chiều giữa Thiết bị mô phỏng 3D, Digital Twin và hàm Node-RED thật qua WebSocket broker', async () => {
    const smSim = new SmartBinStateMachine();
    smSim.fillTo95();
    for (let i = 0; i < 12; i++) smSim.tick(200);

    const smTwin = new SmartBinStateMachine();
    const twinResponses = [];
    const twinAvail = [];

    const simClient = new SmartBinMqttClient({
      onCommand: (cmdObj) => {
        if (cmdObj.cmd === 'open_lid') {
          const res = smSim.openLid(true, 10000);
          simClient.publishTelemetry(smSim.toTelemetryPayload('BIN001'));
          simClient.publishResponse({
            bin_id: 'BIN001',
            req_id: cmdObj.req_id,
            cmd: cmdObj.cmd,
            ok: res.ok,
            detail: res.message,
          });
        }
      },
    });

    const twinClient = new SmartBinMqttClient({
      onTelemetry: (p) => smTwin.applyExternalTelemetry(p),
      onAvailability: (a) => twinAvail.push(a),
      onResponse: (r) => twinResponses.push(r),
    });

    simClient.connect({ url: wsUrl, binId: 'BIN001', role: MQTT_ROLES.SIMULATED });
    await waitFor(() => simClient.isConnected());

    const payload = smSim.toTelemetryPayload('BIN001');
    simClient.publishTelemetry(payload);

    twinClient.connect({ url: wsUrl, binId: 'BIN001', role: MQTT_ROLES.TWIN });
    await waitFor(() => twinClient.isConnected());
    await waitFor(() => smTwin.getSnapshot().measuredFillPct === 95);

    expect(smTwin.getSnapshot().alertActive).toBe(true);
    expect(twinAvail).toContain('online');

    // Gửi lệnh open_lid từ Digital Twin -> Thiết bị mô phỏng nhận, mở nắp và trả response đúng req_id
    const reqId = twinClient.sendCommand('open_lid');
    await waitFor(() => twinResponses.some((r) => r.req_id === reqId));
    const resp = twinResponses.find((r) => r.req_id === reqId);
    expect(resp.ok).toBe(true);
    expect(smSim.lidState).not.toBe('CLOSED');

    // Kiểm tra tương thích trực tiếp với các Function node của Node-RED trong 04_Dashboard_NodeRED
    const store = {};
    const flow = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
    const node = { warn() {}, status() {} };
    const loadFn = (f) => {
      const code = fs.readFileSync(path.join(PROJECT_ROOT, '04_Dashboard_NodeRED', 'functions', f), 'utf8');
      return new Function('msg', 'flow', 'node', code);
    };
    const fTel = loadFn('f_telemetry.js');
    const fAvail = loadFn('f_availability.js');
    const fResp = loadFn('f_response.js');
    const fRender = loadFn('f_render.js');

    fAvail({ topic: 'smartbin/BIN001/availability', payload: 'online', retain: false }, flow, node);
    fTel({ topic: 'smartbin/BIN001/telemetry', payload, retain: false }, flow, node);
    fResp({ topic: 'smartbin/BIN001/response', payload: resp }, flow, node);

    const [renderOut] = fRender({}, flow, node);
    const binRow = renderOut.payload.bins.find((b) => b.bin_id === 'BIN001');
    expect(binRow).toBeTruthy();
    expect(binRow.source_text).toBe('Mô phỏng 3D');
    expect(binRow.fill_level).toBe(95);
    expect(binRow.warning).toBe(true);
    expect(renderOut.payload.responses[0].detail).toBe('nap mo 10 s');

    // Kiểm tra simulateConnectionLoss() kích hoạt Last Will "offline" trên broker
    simClient.simulateConnectionLoss();
    await waitFor(() => twinAvail.includes('offline'));
    expect(twinAvail[twinAvail.length - 1]).toBe('offline');

    twinClient.disconnect(true);
  });
});
