// =====================================================================
// mqtt_cloud_check.mjs - Kiểm thử thực tế phương án B (Wokwi.com/thiết bị + broker MQTT Cloud + Server).
// Không phụ thuộc nhà cung cấp (EMQX Cloud Serverless, HiveMQ...): đọc cấu hình từ .env qua mqtt_options.mjs.
//
// Điều kiện: server đang chạy với cùng file .env (npm start) và thiết bị (Wokwi.com,
// ESP32 thật hoặc simulate.mjs) đang chạy với mã thùng cần kiểm tra.
//
// Chạy:  npm run check:mqtt-cloud -- BIN_WOKWI_001              (TLS, WSS, phân quyền, gửi/nhận, điều khiển)
//        npm run check:mqtt-cloud -- BIN_WOKWI_001 --reconnect  (thêm bước mất mạng rồi tự nối lại)
// (lệnh cũ npm run check:hivemq vẫn chạy được, cùng script này)
//
// Script chỉ in kết quả từng bước, không in mật khẩu, mã phiên hay nội dung gói tin.
// =====================================================================
import mqtt from 'mqtt';
import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { brokerConnection, PUBLIC_BROKERS } from './mqtt_options.mjs';

const env = process.env;
const args = process.argv.slice(2);
const binId = args.find((arg) => !arg.startsWith('--')) || 'BIN_WOKWI_001';
const withReconnect = args.includes('--reconnect');
const dashboard = (env.DASHBOARD_URL || `http://127.0.0.1:${env.HTTP_PORT || 3080}`).replace(/\/$/, '');
const authHeader = env.DASHBOARD_PASSWORD
  ? { Authorization: `Basic ${Buffer.from(`check:${env.DASHBOARD_PASSWORD}`).toString('base64')}` } : {};
const newClientId = (tag) => `smartbin-check-${tag}-${Math.random().toString(16).slice(2, 10)}`;

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? '[ĐẠT]  ' : '[LỖI]  '} ${name}${detail ? ` - ${detail}` : ''}`);
  return ok;
}
async function waitFor(check, timeoutMs, stepMs = 500) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check().catch(() => null);
    if (value) return value;
    await delay(stepMs);
  }
  return null;
}
async function api(path, options = {}) {
  const res = await fetch(`${dashboard}${path}`, { ...options, headers: { ...authHeader, ...options.headers } });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const binState = async () => (await api('/api/status')).data?.bins?.find((bin) => bin.bin_id === binId);
// Tóm tắt chứng chỉ broker: tên máy, nhà phát hành và Root CA cuối chuỗi (không in khoá).
function tlsSummary(mqttClient) {
  const socket = mqttClient.stream?.socket ?? mqttClient.stream;
  if (typeof socket?.getPeerCertificate !== 'function') return '';
  let cert = socket.getPeerCertificate(true);
  const leaf = cert?.subject?.CN;
  const seenCerts = new Set();
  while (cert?.issuerCertificate && cert.issuerCertificate !== cert && !seenCerts.has(cert.fingerprint256)) {
    seenCerts.add(cert.fingerprint256);
    cert = cert.issuerCertificate;
  }
  return `${socket.getProtocol?.() ?? 'TLS'}, chứng chỉ ${leaf}, Root CA "${cert?.subject?.CN ?? '?'}"`;
}

// ---------------- 0. Cấu hình -------------------------------------------
if (!/^[A-Za-z0-9_-]{1,48}$/.test(binId)) throw new Error('Mã thùng không hợp lệ');
let broker;
try { broker = brokerConnection(env); } catch (error) { record('Đọc cấu hình MQTT', false, error.message); process.exit(1); }
if (!record('Cấu hình MQTT_URL dùng TLS (mqtts://)', broker.url.startsWith('mqtts://'), broker.host)) process.exit(1);
record('Không dùng broker công cộng', !PUBLIC_BROKERS.includes(broker.host), broker.host);
record('Kiểm tra chứng chỉ bật, có SNI', broker.options.rejectUnauthorized === true && broker.options.servername === broker.host,
  `SNI=${broker.options.servername}${env.MQTT_CA_FILE ? ', CA từ MQTT_CA_FILE' : ', CA từ kho Node.js'}`);
if (!env.MQTT_USERNAME || !env.MQTT_PASSWORD) {
  record('Có tài khoản MQTT của server trong .env', false, 'thiếu MQTT_USERNAME hoặc MQTT_PASSWORD');
  process.exit(1);
}

// ---------------- 1. Kết nối TLS tới broker cloud ------------------------
const seen = { telemetry: [], availability: [], probe: [] };
const root = `smartbin/${binId}`;
let client;
try {
  client = await mqtt.connectAsync(broker.url, { ...broker.options, clientId: newClientId('server'),
    connectTimeout: 10_000, reconnectPeriod: 0 });
  record('1a. Tài khoản server kết nối MQTT over TLS, chứng chỉ hợp lệ', true, tlsSummary(client));
} catch (error) {
  record('1a. Tài khoản server kết nối MQTT over TLS, chứng chỉ hợp lệ', false, error.message);
  process.exit(1);
}
// WebSocket Secure: đường kết nối của Dashboard 3D trong trình duyệt.
if (env.MQTT_WSS_URL) {
  try {
    const wssHost = new URL(env.MQTT_WSS_URL).hostname;
    const ws = await mqtt.connectAsync(env.MQTT_WSS_URL, { ...broker.options, servername: wssHost,
      clientId: newClientId('wss'), connectTimeout: 10_000, reconnectPeriod: 0 });
    record('1b. Kết nối WebSocket Secure (wss://) cho Dashboard 3D', true, new URL(env.MQTT_WSS_URL).host);
    await ws.endAsync(true);
  } catch (error) {
    record('1b. Kết nối WebSocket Secure (wss://) cho Dashboard 3D', false, error.message);
  }
} else console.log('[BỎ QUA] 1b. WSS: chưa đặt MQTT_WSS_URL trong .env');

client.on('message', (topic, bytes, packet) => {
  const at = Date.now();
  if (topic.endsWith('/acl_probe')) seen.probe.push({ at, topic, value: bytes.toString() });
  if (topic === `${root}/availability`) seen.availability.push({ at, value: bytes.toString(), retained: packet.retain });
  if (topic === `${root}/telemetry`) {
    try {
      const data = JSON.parse(bytes);
      seen.telemetry.push({ at, lid: data.lid_status, fill: data.fill_level, source: data.source });
    } catch { /* bỏ qua gói hỏng */ }
  }
});
await client.subscribeAsync([`${root}/telemetry`, `${root}/availability`, 'smartbin/+/acl_probe'], { qos: 1 });

// ---------------- 2. Server/Dashboard ------------------------------------
const status = await api('/api/status').catch((error) => ({ status: 0, error }));
if (!record('2. Dashboard trả lời và đã đăng ký topic trên broker', status.status === 200 && status.data?.mqtt === true,
  status.status === 401 ? 'sai DASHBOARD_PASSWORD' : status.status === 0 ? `không mở được ${dashboard} (đã chạy npm start?)` : `HTTP ${status.status}, mqtt=${status.data?.mqtt}`)) {
  await client.endAsync(true);
  process.exit(1);
}

// ---------------- 3. Nhận dữ liệu từ thiết bị ----------------------------
console.log(`... chờ telemetry của ${binId} (tối đa 60 s; Wokwi chạy chậm hơn thời gian thực)`);
const firstTelemetry = await waitFor(async () => seen.telemetry.at(-1), 60_000);
record('3a. Thiết bị gửi telemetry lên broker', Boolean(firstTelemetry), firstTelemetry ? `nguồn=${firstTelemetry.source}, đầy=${firstTelemetry.fill}%` : 'không nhận được');
const online = await waitFor(async () => { const bin = await binState(); return bin?.online && bin; }, 30_000);
record('3b. Server xác thực thiết bị và hiện online trên Dashboard', Boolean(online), online ? `đầy=${online.fill_level}%` : 'thiết bị chưa online (sai mật khẩu ứng dụng?)');

// ---------------- 4. Điều khiển hai chiều --------------------------------
async function command(cmd) {
  const sentAt = Date.now();
  const res = await api('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bin_id: binId, cmd }) });
  if (res.status !== 202) return { status: `HTTP ${res.status}`, ms: 0 };
  const done = await waitFor(async () => {
    const history = await api(`/api/history?bin_id=${binId}&from=${sentAt - 60_000}`);
    const row = history.data?.commands?.find((item) => item.req_id === res.data.req_id);
    return row && row.status !== 'pending' && row;
  }, 15_000);
  return { status: done?.status ?? 'không có kết quả', detail: done?.detail, ms: Date.now() - sentAt };
}
if (online) {
  const ping = await command('ping');
  record('4a. Lệnh ping: Dashboard → broker → thiết bị → phản hồi', ping.status === 'success', `${ping.status} sau ${ping.ms} ms`);
  const before = seen.telemetry.length;
  const open = await command('open_lid');
  record('4b. Lệnh open_lid được thiết bị thực hiện', open.status === 'success', `${open.status} sau ${open.ms} ms`);
  const opened = await waitFor(async () => seen.telemetry.slice(before).find((t) => t.lid === 'open'), 10_000);
  record('4c. Telemetry sau lệnh báo nắp đang mở', Boolean(opened));
  const close = await command('close_lid');
  record('4d. Lệnh close_lid có phản hồi (từ chối nếu còn tay là đúng logic)', ['success', 'rejected'].includes(close.status), `${close.status}${close.detail ? ` (${close.detail})` : ''}`);
}

// ---------------- 5. Phân quyền topic (tài khoản thiết bị) ---------------
// Cần CHECK_DEVICE_USERNAME/CHECK_DEVICE_PASSWORD (vd. smartbin-wokwi) trong .env. Mong đợi:
// được phép smartbin/<binId>/#, bị TỪ CHỐI mọi topic khác (mặc định từ chối).
if (env.CHECK_DEVICE_USERNAME && env.CHECK_DEVICE_PASSWORD) {
  let device;
  try {
    device = await mqtt.connectAsync(broker.url, { ...broker.options, username: env.CHECK_DEVICE_USERNAME,
      password: env.CHECK_DEVICE_PASSWORD, clientId: newClientId('acl'), connectTimeout: 10_000, reconnectPeriod: 0 });
    const granted = async (topic) => {
      const [grant] = await device.subscribeAsync(topic, { qos: 1 }).catch(() => [{ qos: 128 }]);
      const ok = Boolean(grant) && grant.qos !== 128;
      if (ok) await device.unsubscribeAsync(topic).catch(() => {});
      return ok;
    };
    record(`5a. Tài khoản thiết bị được subscribe ${root}/cmd`, await granted(`${root}/cmd`));
    record('5b. Tài khoản thiết bị bị chặn subscribe topic thùng khác', !(await granted('smartbin/BIN_ACL_OTHER/cmd')));
    record('5c. Tài khoản thiết bị bị chặn subscribe auth/result của mọi thùng', !(await granted('smartbin/+/auth/result')));
    const probeAt = Date.now();
    const mark = `probe-${Math.random().toString(16).slice(2, 8)}`;
    await device.publishAsync(`${root}/acl_probe`, `${mark}-own`, { qos: 1 }).catch(() => {});
    await device.publishAsync('smartbin/BIN_ACL_OTHER/acl_probe', `${mark}-other`, { qos: 1 }).catch(() => {});
    await delay(3000);
    const got = (value) => seen.probe.some((m) => m.at >= probeAt && m.value === value);
    record('5d. Tài khoản thiết bị publish được vào topic của mình', got(`${mark}-own`));
    record('5e. Tài khoản thiết bị bị chặn publish sang thùng khác', !got(`${mark}-other`));
  } catch (error) {
    record('5. Kết nối bằng tài khoản thiết bị', false, error.message);
  } finally {
    await device?.endAsync(true).catch(() => {});
  }
} else console.log('[BỎ QUA] 5. Phân quyền: đặt CHECK_DEVICE_USERNAME/CHECK_DEVICE_PASSWORD trong .env để kiểm tra');

// ---------------- 6. Mất mạng và tự kết nối lại --------------------------
if (withReconnect && online) {
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const cutAt = Date.now(); // tính từ lúc hiện lời nhắc: người dùng ngắt trước rồi mới nhấn Enter
  await ask.question('\n6. Hãy NGẮT thiết bị (Wokwi: bấm Pause; ESP32 thật: tắt Wi-Fi phát), rồi nhấn Enter...');
  console.log('... chờ broker phát Last Will "offline" và Dashboard báo offline (tối đa 150 s; Wokwi keepalive 45 s ≈ 70-90 s)');
  const will = await waitFor(async () => seen.availability.find((a) => a.at >= cutAt && a.value === 'offline'), 150_000);
  record('6a. Broker phát Last Will "offline"', Boolean(will), will ? `${Math.round((will.at - cutAt) / 1000)} s kể từ lời nhắc` : 'không thấy');
  const offline = await waitFor(async () => { const bin = await binState(); return bin && !bin.online; }, 60_000);
  record('6b. Dashboard chuyển thùng sang offline', Boolean(offline));
  const backAt = Date.now();
  await ask.question('Bây giờ BẬT LẠI thiết bị (Wokwi: bấm Resume/Play; ESP32: bật lại Wi-Fi), rồi nhấn Enter...');
  ask.close();
  console.log('... chờ thiết bị tự kết nối lại, xác thực và gửi telemetry (tối đa 120 s)');
  const back = await waitFor(async () => seen.availability.find((a) => a.at >= backAt && a.value === 'online'), 120_000);
  record('6c. Thiết bị tự kết nối lại broker (availability "online")', Boolean(back), back ? `${Math.round((back.at - backAt) / 1000)} s kể từ lời nhắc` : 'không thấy');
  const again = await waitFor(async () => { const bin = await binState(); return bin?.online && bin; }, 60_000);
  record('6d. Server xác thực lại và Dashboard báo online', Boolean(again));
  if (again) {
    const ping = await command('ping');
    record('6e. Điều khiển hoạt động lại sau khi nối lại', ping.status === 'success', `${ping.status} sau ${ping.ms} ms`);
  }
} else if (withReconnect) {
  record('6. Kiểm tra kết nối lại', false, 'bỏ qua vì thiết bị chưa online');
}

await client.endAsync(true);
const failed = results.filter((r) => !r.ok).length;
console.log(`\nTổng: ${results.length - failed}/${results.length} bước đạt${withReconnect ? '' : ' (chưa chạy bước kết nối lại: thêm --reconnect)'}.`);
process.exit(failed ? 1 : 0);
