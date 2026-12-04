import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import mqtt from 'mqtt';
import { request as httpRequest } from 'node:http';
import { startServer } from './server.mjs';
import { PARK_STATIONS } from './park.mjs';

async function waitFor(check) {
  for (let i = 0; i < 170; i++) {
    const value = await check();
    if (value) return value;
    await delay(35);
  }
  assert.fail('Hết thời gian chờ kết quả tích hợp');
}

test('MQTT, xác thực, cảnh báo thu gom độc lập cho ba vị trí, lịch sử và điều khiển', async () => {
  process.env.QUIET = '1';
  process.env.MQTT_PORT = '0';
  process.env.WS_PORT = '0';
  const broker = createRequire(import.meta.url)('../10_Cong_Cu/mini_broker.js');
  await Promise.all([broker.tcp, broker.web].map((s) => s.listening ? null : once(s, 'listening')));
  const mqttUrl = `mqtt://127.0.0.1:${broker.tcp.address().port}`;
  const id = `BIN_TEST_${randomUUID().slice(0, 8)}`;
  const ids = [id, `${id}_2`, `${id}_3`];
  const directory = await mkdtemp(join(tmpdir(), 'smartbin-'));
  const config = { mqttUrl, port: 0, passwords: Object.fromEntries(ids.map((bin) => [bin, 'test-password'])),
    stations: Object.fromEntries(Object.values(PARK_STATIONS).slice(0, ids.length).map((station, i) => [ids[i], station])),
    sqlitePath: join(directory, 'test.sqlite'),
    mysqlUrl: process.env.SMARTBIN_TEST_MYSQL, staleMs: 1400, commandTimeoutMs: 450,
    notify: (event) => { notified.push(event); } };
  const notified = [];
  let server;
  let device;
  try {
    server = await startServer(config);
    const request = async (path, options) => {
      const res = await fetch(`http://127.0.0.1:${server.port}${path}`, options);
      return { status: res.status, data: await res.json() };
    };
    const history = async () => (await request(`/api/history?bin_id=${id}&from=0`)).data;
    const control = (cmd) => request('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bin_id: id, cmd }) });
    await waitFor(async () => (await request('/api/status')).data.mqtt);
    const live = async () => (await request('/api/status')).data;
    assert.equal((await live()).bins.length, 3);
    assert.deepEqual((await live()).collection, []);
    const prefix = `smartbin/${id}/`;
    device = await mqtt.connectAsync(mqttUrl);
    const incoming = [];
    device.on('message', (topic, body) => incoming.push({ topic, ...JSON.parse(body) }));
    await device.subscribeAsync(['smartbin/+/auth/result', `${prefix}cmd`], { qos: 1 });
    const publish = (kind, payload, bin = id) => device.publishAsync(`smartbin/${bin}/${kind}`, JSON.stringify({ bin_id: bin, ...payload }), { qos: 1 });

    const sample = { seq: 1, fill_level: 94, distance_cm: 7.1, lid_status: 'closed', warning: true, sensor_ok: true, source: 'sim3d' };
    await publish('telemetry', sample);
    await publish('auth/request', { req_id: 'wrong', password: 'wrong-password' });
    assert.equal((await waitFor(() => incoming.find((m) => m.req_id === 'wrong'))).ok, false);
    assert.equal((await history()).telemetry.length, 0);
    assert.equal((await control('open_lid')).status, 409);
    assert.deepEqual((await live()).collection, []);

    await publish('auth/request', { req_id: 'correct', password: 'test-password' });
    const { key } = await waitFor(() => incoming.find((m) => m.req_id === 'correct'));
    assert.match(key, /^[a-f\d]{48}$/);
    await publish('keep_alive', { uptime_s: 1, key });
    await publish('telemetry', { ...sample, key });
    await publish('telemetry', { ...sample, key });
    await publish('telemetry', { ...sample, seq: 2, fill_level: 101, key });
    const saved = await waitFor(async () => { const data = await history(); return data.telemetry.length && data; });
    assert.equal(Number(saved.summary.samples), 1);
    assert.equal(Number(saved.summary.peak_fill), 94);
    assert.equal(Number(saved.summary.full_events), 1);
    assert.equal('key' in saved.telemetry[0], false);
    // Số đo không đổi -> không lưu thêm dòng (chống phình database), nhưng vẫn cập nhật trạng thái trực tiếp
    await publish('telemetry', { ...sample, seq: 3, distance_cm: 7.2, key });
    await publish('telemetry', { ...sample, seq: 4, key });
    await waitFor(async () => (await live()).bins.some((bin) => bin.bin_id === id && bin.distance_cm === 7.1 && bin.at_ms));
    await delay(200);
    assert.equal(Number((await history()).summary.samples), 1);

    const command = await control('open_lid');
    assert.equal(command.status, 202);
    const sent = await waitFor(() => incoming.find((m) => m.req_id === command.data.req_id));
    assert.equal(sent.key, key);
    await publish('response', { req_id: sent.req_id, cmd: sent.cmd, key, ok: true, detail: 'nap mo' });
    await waitFor(async () => (await history()).commands.some((m) => m.req_id === sent.req_id && m.status === 'success'));
    // Lệnh giả lập cảm biến (trang 3D) cho thùng mô phỏng: kiểm tra giá trị và chuyển kèm value
    const sim = (cmd, value) => request('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bin_id: id, cmd, value }) });
    assert.equal((await sim('sim_fill', 150)).status, 400);
    assert.equal((await sim('sim_hand', 'yes')).status, 400);
    const simFill = await sim('sim_fill', 50);
    assert.equal(simFill.status, 202);
    const simSent = await waitFor(() => incoming.find((m) => m.req_id === simFill.data.req_id));
    assert.equal(simSent.value, 50);
    assert.equal(simSent.key, key);
    const timed = await control('ping');
    assert.equal(timed.status, 202);
    await waitFor(async () => (await history()).commands.some((m) => m.req_id === timed.data.req_id && m.status === 'timeout'));

    const [key2, key3] = await Promise.all(ids.slice(1).map(async (bin) => {
      await publish('auth/request', { req_id: bin, password: 'test-password' }, bin);
      return (await waitFor(() => incoming.find((m) => m.req_id === bin))).key;
    }));
    await publish('keep_alive', { uptime_s: 1, key: key2 }, ids[1]);
    await publish('keep_alive', { uptime_s: 1, key: key3 }, ids[2]);
    await publish('telemetry', { ...sample, key: key2, fill_level: 96 }, ids[1]);
    await publish('telemetry', { ...sample, key: key3, fill_level: 62, warning: false }, ids[2]);
    const full = await waitFor(async () => {
      const state = await live();
      return state.collection.length === 2 && state.bins.some((bin) => bin.bin_id === ids[2] && bin.fill_level === 62) && state;
    });
    assert.deepEqual(full.collection.map((bin) => bin.station.code).sort(), ['CV-01', 'CV-02']);
    assert.equal(full.collection.find((bin) => bin.bin_id === ids[1]).station.location, 'Ven hồ');
    await publish('telemetry', { ...sample, seq: 3, key: key2, fill_level: 84 }, ids[1]);
    await waitFor(async () => (await live()).collection.some((bin) => bin.bin_id === ids[1] && bin.fill_level === 84));
    await publish('telemetry', { ...sample, seq: 4, key: key2, fill_level: 0, warning: false }, ids[1]);
    await waitFor(async () => (await live()).collection.map((bin) => bin.bin_id).join() === id);
    await waitFor(async () => (await request('/api/status')).data.bins.some((bin) => bin.bin_id === id && !bin.online));
    // Cảnh báo gần đây của mọi thùng (Dashboard quản lý nhiều thùng)
    const recent = (await request('/api/events?limit=50')).data;
    assert.ok(recent.some((e) => e.bin_id === id && e.kind === 'full' && e.station.code === 'CV-01'));
    assert.ok(recent.some((e) => e.bin_id === ids[1] && e.kind === 'cleared'));
    assert.equal(recent.some((e) => e.kind === 'auth_pass'), false);
    assert.ok(recent.every((e, i) => i === 0 || recent[i - 1].at_ms >= e.at_ms));
    // Thông báo ngoài (Telegram) nhận đúng các sự kiện đổi trạng thái, kèm vị trí và mức đầy.
    await waitFor(() => notified.some((e) => e.binId === id && e.kind === 'offline'));
    const fullEvent = notified.find((e) => e.binId === id && e.kind === 'full');
    assert.equal(fullEvent.fill_level, 94);
    assert.equal(fullEvent.station.code, 'CV-01');
    assert.ok(notified.some((e) => e.binId === ids[1] && e.kind === 'cleared' && e.fill_level === 0));
    assert.equal(notified.some((e) => e.kind === 'auth_pass'), true); // server chuyển mọi sự kiện, notifier tự lọc
    // Mất kết nối broker: server phải tự nối lại VÀ đăng ký lại topic (trước đây kẹt mqtt=false).
    for (const session of broker.clients.values()) session.end('test network loss', false);
    await waitFor(async () => !(await live()).mqtt);
    await waitFor(async () => (await live()).mqtt);
    await server.close();
    server = await startServer(config);
    assert.equal((await history()).telemetry.length, 1);
    const afterRestart = (await live()).collection;
    assert.equal(afterRestart.length, 1);
    assert.equal(afterRestart[0].bin_id, id);
    assert.equal(afterRestart[0].online, false);
  } finally {
    await device?.endAsync(true);
    await server?.close();
    await Promise.all([broker.tcp, broker.web].map((s) => new Promise((resolve) => s.close(resolve))));
    await rm(directory, { recursive: true, force: true });
  }
});

test('Mật khẩu Dashboard khi chia sẻ qua đường hầm HTTPS', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smartbin-'));
  // Broker không tồn tại: chỉ kiểm tra lớp HTTP, client MQTT tự thử kết nối lại ở nền.
  const base = { mqttUrl: 'mqtt://127.0.0.1:9', port: 0, sqlitePath: join(directory, 'auth.sqlite') };
  await assert.rejects(startServer({ ...base, dashboardPassword: 'ngan' }), /DASHBOARD_PASSWORD/);
  const server = await startServer({ ...base, dashboardPassword: 'mat-khau-giang-vien' });
  try {
    const url = `http://127.0.0.1:${server.port}`;
    const basic = (password) => ({ Authorization: `Basic ${Buffer.from(`gv:${password}`).toString('base64')}` });
    assert.equal((await fetch(`${url}/api/status`)).status, 401);
    assert.equal((await fetch(`${url}/`)).headers.get('www-authenticate')?.startsWith('Basic'), true);
    assert.equal((await fetch(`${url}/api/status`, { headers: basic('sai-mat-khau') })).status, 401);
    assert.equal((await fetch(`${url}/api/status`, { headers: basic('mat-khau-giang-vien') })).status, 200);
    // fetch không cho đổi Host -> dùng node:http để giả lập yêu cầu đi qua đường hầm (Host công khai).
    const post = (origin) => new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port: server.port, path: '/api/commands', method: 'POST',
        headers: { ...basic('mat-khau-giang-vien'), 'Content-Type': 'application/json', Origin: origin, Host: 'demo.example.test' } },
      (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
      req.end(JSON.stringify({ bin_id: 'BIN_WOKWI_001', cmd: 'ping' }));
    });
    assert.equal(await post('https://evil.example'), 403);
    assert.equal(await post('https://demo.example.test'), 409); // qua được kiểm tra Origin, thiết bị offline
  } finally {
    await server.close();
    await rm(directory, { recursive: true, force: true });
  }
});
