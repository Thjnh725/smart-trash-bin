import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import mqtt from 'mqtt';
import { openStorage } from './storage.mjs';
import { DEMO_DEVICES, PARK_NAME, PARK_STATIONS, parkConfiguration } from './park.mjs';
import { brokerConnection } from './mqtt_options.mjs';
import { telegramFromEnv } from './telegram.mjs';

const BIN = /^[A-Za-z0-9_-]{1,48}$/;
const COMMANDS = ['ping', 'open_lid', 'close_lid'];
// Lệnh giả lập cảm biến từ xa (trang 3D điều khiển Wokwi / thùng giả lập). KHÔNG gửi tới ESP32 thật.
const SIM_COMMANDS = { sim_hand: (v) => typeof v === 'boolean', sim_fill: (v) => Number.isInteger(v) && v >= 0 && v <= 100,
  sim_fault: (v) => v === undefined, sim_clear: (v) => v === undefined };
const SOURCES = ['esp32', 'wokwi', 'sim3d'];
const digest = (value) => createHash('sha256').update(value).digest();
const topic = (id, kind) => `smartbin/${id}/${kind}`;
export async function startServer({ mqttUrl = 'mqtt://127.0.0.1:1883', mqttOptions = {}, port = 3080,
  passwords, mysqlUrl, sqlitePath, parkName = PARK_NAME, stations = PARK_STATIONS,
  staleMs = 30_000, commandTimeoutMs = 10_000, // 10 s: Wokwi chạy chậm hơn thời gian thực
  dashboardPassword, notify, storeEveryMs = 300_000 } = {}) {
  const remote = !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(mqttUrl).hostname);
  if (remote && (!passwords || !['mqtts:', 'wss:'].includes(new URL(mqttUrl).protocol))) {
    throw new Error('Broker từ xa cần TLS và DEVICE_PASSWORDS riêng.');
  }
  // Mật khẩu Dashboard (tuỳ chọn): bật khi chia sẻ Dashboard ra ngoài qua đường hầm HTTPS.
  if (dashboardPassword !== undefined && (typeof dashboardPassword !== 'string' || dashboardPassword.length < 8 || dashboardPassword.length > 128)) {
    throw new Error('DASHBOARD_PASSWORD cần dài 8-128 ký tự.');
  }
  const dashboardDigest = dashboardPassword ? digest(dashboardPassword) : null;
  const credentials = new Map(Object.entries(passwords ?? DEMO_DEVICES).map(([id, password]) => {
    if (!BIN.test(id) || typeof password !== 'string' || !password || password.length > 96) throw new Error('Cấu hình DEVICE_PASSWORDS không hợp lệ');
    return [id, digest(password)];
  }));
  if (stations !== PARK_STATIONS && Object.keys(stations).some((id) => !credentials.has(id))) {
    throw new Error('Mỗi mã thiết bị trong PARK_STATIONS cần có mật khẩu tương ứng.');
  }
  const codes = new Set();
  const locations = new Map(Object.entries(stations).filter(([id]) => credentials.has(id)).map(([id, station]) => {
    const { code, location, landmark, x, y } = station ?? {};
    if (![code, location, landmark].every((value) => typeof value === 'string' && value.trim()) ||
        ![x, y].every((value) => Number.isFinite(value) && value >= 10 && value <= 90)) {
      throw new Error(`Vị trí thùng ${id} không hợp lệ`);
    }
    if (codes.has(code)) throw new Error(`Mã vị trí bị trùng: ${code}`);
    codes.add(code);
    return [id, { code, location, landmark, x, y }];
  }));
  const sql = await openStorage({ mysqlUrl, sqlitePath });
  const sessions = new Map();
  const bins = new Map();
  try {
    for (const id of locations.keys()) {
      const [last] = await sql.all('SELECT at_ms, fill_level, distance_cm, lid_status, warning, sensor_ok, source FROM telemetry WHERE bin_id = ? ORDER BY at_ms DESC, seq DESC LIMIT 1', [id]);
      bins.set(id, last ? { ...last, warning: Boolean(last.warning), sensor_ok: Boolean(last.sensor_ok), bin_id: id, online: false } : { bin_id: id, online: false });
    }
  } catch (error) {
    await sql.close();
    throw error;
  }
  const pending = new Map();
  // resubscribe: false -> tự đăng ký lại trong sự kiện 'connect' để luôn nhận grants; nếu để mqtt.js tự
  // đăng ký lại, subscribe() trả grants rỗng sau khi mất mạng và Dashboard kẹt ở trạng thái MQTT lỗi.
  const client = mqtt.connect(mqttUrl, { ...mqttOptions, connectTimeout: 5000, reconnectPeriod: 2000, resubscribe: false });
  let subscribed = false;
  function publish(id, kind, data) {
    if (!client.connected) return;
    client.publish(topic(id, kind), JSON.stringify(data), { qos: 0, retain: false });
  }
  async function event(id, kind, now, detail = {}) {
    await sql.run('INSERT INTO events (id, bin_id, at_ms, kind) VALUES (?, ?, ?, ?)', [randomUUID(), id, now, kind]);
    // Thông báo ngoài (Telegram...) chạy nền: không chặn hàng đợi xử lý MQTT, lỗi không làm hỏng sự kiện.
    if (notify) Promise.resolve().then(() => notify({ binId: id, kind, at: now, station: locations.get(id) ?? null, ...detail }))
      .catch((error) => console.error('[Notify]', error.message));
  }
  let queue = Promise.resolve();
  function enqueue(work) {
    const job = queue.then(work);
    queue = job.catch((error) => console.error('[IoT]', error.message));
    return job;
  }
  async function markOffline(id, bin, now) {
    if (!bin.online) return;
    await event(id, 'offline', now);
    bin.online = false;
  }
  async function finishCommand(reqId, status, detail, now) {
    await sql.run('UPDATE commands SET status = ?, detail = ?, finished_ms = ? WHERE req_id = ? AND status = ?',
      [status, detail, now, reqId, 'pending']);
    pending.delete(reqId);
  }

  async function receive(path, bytes, retained) {
    if (retained || bytes.length > 4096) return;
    const [, id, kind] = /^smartbin\/([A-Za-z0-9_-]{1,48})\/(auth\/request|keep_alive|telemetry|response|availability)$/.exec(path) ?? [];
    if (!id) return;
    const now = Date.now();
    const current = bins.get(id);
    if (kind === 'availability') {
      if (current && bytes.toString() === 'offline') await markOffline(id, current, now);
      return;
    }
    let data;
    try { data = JSON.parse(bytes); } catch { return; }
    if (!data || data.bin_id !== id) return;
    if (kind === 'auth/request') {
      if (typeof data.req_id !== 'string' || !BIN.test(data.req_id)) return;
      const expected = credentials.get(id);
      const valid = expected && typeof data.password === 'string' && timingSafeEqual(expected, digest(data.password));
      if (!valid) {
        publish(id, 'auth/result', { req_id: data.req_id, ok: false });
        return;
      }
      const previous = sessions.get(id);
      const reuse = previous?.reqId === data.req_id && previous.expires > now;
      const key = reuse ? previous.key : randomBytes(24).toString('hex');
      const session = { reqId: data.req_id, key, hash: digest(key).toString('hex'), expires: now + 120_000 };
      if (!reuse) await event(id, 'auth_pass', now);
      sessions.set(id, session);
      publish(id, 'auth/result', { req_id: data.req_id, ok: true, key });
      return;
    }

    const session = sessions.get(id);
    if (!session || session.expires <= now || data.key !== session.key) return;
    if (kind === 'keep_alive') {
      const bin = current ?? { bin_id: id, online: false };
      if (!bin.online) await event(id, 'online', now);
      Object.assign(bin, { online: true, last_seen: now, uptime_s: Number.isSafeInteger(data.uptime_s) ? data.uptime_s : null });
      bins.set(id, bin);
    } else if (kind === 'telemetry') {
      const { seq, fill_level, distance_cm, lid_status, warning, sensor_ok, source } = data;
      if (!Number.isSafeInteger(seq) || seq < 0 || (fill_level !== null && (!Number.isInteger(fill_level) || fill_level < 0 || fill_level > 100)) ||
        (distance_cm !== null && (!Number.isFinite(distance_cm) || distance_cm < 2 || distance_cm > 400)) ||
        !['open', 'closed'].includes(lid_status) || typeof warning !== 'boolean' || typeof sensor_ok !== 'boolean' || !SOURCES.includes(source)) return;
      const bin = current ?? { bin_id: id, online: false };
      // Gói lặp (MQTT QoS 1 có thể giao lại) trong cùng phiên: bỏ qua.
      if (bin.seq_session === session.hash && seq <= bin.last_seq) return;
      const existing = await sql.all('SELECT 1 FROM telemetry WHERE bin_id = ? AND session_key_hash = ? AND seq = ?', [id, session.hash, seq]);
      if (existing.length) return;
      Object.assign(bin, { seq_session: session.hash, last_seq: seq });
      // Chống phình database: chỉ LƯU khi trạng thái đổi (mức đầy, nắp, cảnh báo, cảm biến) hoặc đã quá
      // storeEveryMs (mặc định 5 phút) kể từ lần lưu trước. Dashboard vẫn hiển thị số mới nhất mỗi gói.
      const signature = [fill_level, lid_status, warning, sensor_ok, source].join('|');
      if (signature !== bin.stored_signature || now - (bin.stored_at ?? 0) >= storeEveryMs) {
        await sql.run('INSERT INTO telemetry (bin_id, at_ms, session_key_hash, seq, fill_level, distance_cm, lid_status, warning, sensor_ok, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, now, session.hash, seq, fill_level, distance_cm, lid_status, Number(warning), Number(sensor_ok), source]);
        Object.assign(bin, { stored_signature: signature, stored_at: now });
      }
      if (warning && !bin.warning) await event(id, 'full', now, { fill_level });
      if (!warning && bin.warning) await event(id, 'cleared', now, { fill_level });
      if (!sensor_ok && bin.sensor_ok !== false) await event(id, 'sensor_error', now);
      Object.assign(bin, { at_ms: now, fill_level, distance_cm, lid_status, warning, sensor_ok, source, hand_detected: data.hand_detected === true });
      bins.set(id, bin);
    } else if (kind === 'response') {
      const req = pending.get(data.req_id);
      if (req?.id === id && req.cmd === data.cmd && typeof data.ok === 'boolean') {
        if (now >= req.deadline) await finishCommand(data.req_id, 'timeout', 'Quá thời gian chờ', now);
        else await finishCommand(data.req_id, data.ok ? 'success' : 'rejected', String(data.detail ?? '').slice(0, 160), now);
      }
    }
  }

  client.on('error', (error) => console.error('[MQTT]', error.message));
  client.on('close', () => { subscribed = false; });
  client.on('connect', () => {
    client.subscribe(['auth/request', 'keep_alive', 'telemetry', 'response', 'availability'].map((kind) => topic('+', kind)), { qos: 1 }, (error, grants) => {
      subscribed = !error && !!grants?.length && grants.every((grant) => grant.qos < 128);
    });
  });
  client.on('message', (path, bytes, packet) => { void enqueue(() => receive(path, bytes, packet.retain)); });

  await enqueue(() => sql.run('UPDATE commands SET status = ?, detail = ?, finished_ms = ? WHERE status = ?', ['timeout', 'Server đã khởi động lại', Date.now(), 'pending']));

  const scan = setInterval(() => {
    const now = Date.now();
    void enqueue(async () => {
      for (const [id, bin] of bins) if (bin.online && now - bin.last_seen > staleMs) await markOffline(id, bin, now);
      for (const [id, request] of pending) if (now >= request.deadline) await finishCommand(id, 'timeout', 'Quá thời gian chờ', now);
    });
  }, 1000);

  const assets = new Map([['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']], ['/style.css', ['style.css', 'text/css']]]);
  const reply = (res, code, data) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
  // HTTP Basic: tên đăng nhập tuỳ ý, chỉ so mật khẩu (so sánh thời gian hằng).
  function authorized(header) {
    const [scheme, value] = String(header ?? '').split(' ');
    if (scheme !== 'Basic' || !value) return false;
    const decoded = Buffer.from(value, 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    return separator >= 0 && timingSafeEqual(dashboardDigest, digest(decoded.slice(separator + 1)));
  }
  const http = createServer(async (req, res) => {
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      if (dashboardDigest && !authorized(req.headers.authorization)) {
        return res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="SmartBin Dashboard", charset="UTF-8"', 'Cache-Control': 'no-store' }).end();
      }
      if (req.method === 'GET' && assets.has(pathname)) {
        const [file, mime] = assets.get(pathname);
        const content = await readFile(new URL(`./public/${file}`, import.meta.url));
        return res.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` }).end(content);
      }
      if (req.method === 'GET' && pathname === '/sim3d') return res.writeHead(302, { Location: '/sim3d/' }).end();
      if (req.method === 'GET' && (pathname === '/sim3d/' || /^\/sim3d\/assets\/[\w.-]+\.(js|css)$/.test(pathname))) {
        const file = pathname === '/sim3d/' ? 'index.html' : pathname.slice('/sim3d/'.length);
        const mime = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
        const content = await readFile(new URL(`../3D/dist/${file}`, import.meta.url)).catch((error) => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
        if (!content) return reply(res, 404, { error: 'Cần chạy npm ci và npm run build trong thư mục 3D.' });
        return res.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` }).end(content);
      }
      if (req.method === 'GET' && pathname === '/api/status') {
        const states = [...bins.values()].map((bin) => ({ ...bin, station: locations.get(bin.bin_id) ?? null }));
        const collection = states.filter((bin) => bin.warning === true).sort((a, b) =>
          Number(b.online && b.sensor_ok !== false) - Number(a.online && a.sensor_ok !== false) ||
          (b.fill_level ?? -1) - (a.fill_level ?? -1) || a.bin_id.localeCompare(b.bin_id));
        return reply(res, 200, { mqtt: subscribed, storage: mysqlUrl ? 'MySQL' : 'SQLite', park: parkName, bins: states, collection });
      }
      // Sự kiện gần đây của MỌI thùng (bảng "Cảnh báo gần đây" trên Dashboard quản lý nhiều thùng)
      if (req.method === 'GET' && pathname === '/api/events') {
        const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 30));
        const rows = await sql.all(`SELECT bin_id, at_ms, kind FROM events WHERE kind <> 'auth_pass' ORDER BY at_ms DESC LIMIT ${limit}`);
        return reply(res, 200, rows.filter((row) => credentials.has(row.bin_id))
          .map((row) => ({ ...row, at_ms: Number(row.at_ms), station: locations.get(row.bin_id) ?? null })));
      }
      if (req.method === 'GET' && pathname === '/api/devices') {
        const ids = await sql.all('SELECT DISTINCT bin_id FROM telemetry ORDER BY bin_id');
        const known = new Set([...ids.map((row) => row.bin_id), ...bins.keys()]);
        return reply(res, 200, [...known].filter((id) => credentials.has(id)).sort());
      }
      if (req.method === 'GET' && pathname === '/api/history') {
        const id = searchParams.get('bin_id') ?? '';
        const from = Number(searchParams.get('from') ?? Date.now() - 86_400_000);
        const to = Number(searchParams.get('to') ?? Date.now());
        if (!BIN.test(id) || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from) return reply(res, 400, { error: 'Mã thùng hoặc khoảng thời gian không hợp lệ' });
        return await enqueue(async () => {
          const params = [id, from, to];
          const [telemetry, events, commands, [summary], [full]] = await Promise.all([
            sql.all('SELECT at_ms, fill_level, distance_cm, lid_status, warning, sensor_ok, source FROM telemetry WHERE bin_id = ? AND at_ms BETWEEN ? AND ? ORDER BY at_ms DESC, seq DESC LIMIT 1000', params),
            sql.all('SELECT at_ms, kind FROM events WHERE bin_id = ? AND at_ms BETWEEN ? AND ? ORDER BY at_ms DESC LIMIT 100', params),
            sql.all('SELECT req_id, cmd, at_ms, status, detail, finished_ms FROM commands WHERE bin_id = ? AND at_ms BETWEEN ? AND ? ORDER BY at_ms DESC LIMIT 100', params),
            sql.all('SELECT COUNT(*) AS samples, AVG(CASE WHEN sensor_ok = 1 THEN fill_level END) AS avg_fill, MAX(CASE WHEN sensor_ok = 1 THEN fill_level END) AS peak_fill FROM telemetry WHERE bin_id = ? AND at_ms BETWEEN ? AND ?', params),
            sql.all("SELECT COUNT(*) AS full_events FROM events WHERE bin_id = ? AND at_ms BETWEEN ? AND ? AND kind = 'full'", params),
          ]);
          return reply(res, 200, { telemetry, events, commands, summary: { ...summary, ...full } });
        });
      }
      if (req.method === 'POST' && pathname === '/api/commands') {
        // Cho phép cả https khi Dashboard được chia sẻ qua đường hầm HTTPS (cùng host).
        if (req.headers.origin && ![`http://${req.headers.host}`, `https://${req.headers.host}`].includes(req.headers.origin)) return reply(res, 403, { error: 'Origin không hợp lệ' });
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(res, 415, { error: 'Cần application/json' });
        let body = '';
        for await (const part of req) {
          body += part.toString();
          if (body.length > 4096) return reply(res, 413, { error: 'Yêu cầu quá lớn' });
        }
        let input;
        try { input = JSON.parse(body); } catch { return reply(res, 400, { error: 'JSON không hợp lệ' }); }
        const { bin_id: id, cmd, value } = input ?? {};
        const simulated = Object.hasOwn(SIM_COMMANDS, cmd);
        if (typeof id !== 'string' || !BIN.test(id) || !(COMMANDS.includes(cmd) || (simulated && SIM_COMMANDS[cmd](value)))) {
          return reply(res, 400, { error: 'Mã thùng hoặc lệnh không hợp lệ' });
        }
        return await enqueue(async () => {
          const session = sessions.get(id);
          const now = Date.now();
          const bin = bins.get(id);
          if (simulated && !['wokwi', 'sim3d'].includes(bin?.source)) {
            return reply(res, 400, { error: 'Lệnh giả lập cảm biến chỉ dùng cho thùng Wokwi hoặc thùng mô phỏng' });
          }
          if (!subscribed || !client.connected || !bin?.online || now - bin.last_seen > staleMs || !session || session.expires <= now) {
            return reply(res, 409, { error: 'Thiết bị chưa xác thực hoặc đang offline' });
          }
          const reqId = randomUUID();
          await sql.run('INSERT INTO commands (req_id, bin_id, cmd, at_ms, status) VALUES (?, ?, ?, ?, ?)', [reqId, id, cmd, now, 'pending']);
          pending.set(reqId, { id, cmd, deadline: now + commandTimeoutMs });
          client.publish(topic(id, 'cmd'), JSON.stringify(simulated && value !== undefined ? { cmd, req_id: reqId, key: session.key, value } : { cmd, req_id: reqId, key: session.key }), { qos: 1, retain: false }, (error) => {
            if (error) void enqueue(() => pending.has(reqId) && finishCommand(reqId, 'timeout', 'Không gửi được tới broker', Date.now()));
          });
          return reply(res, 202, { req_id: reqId });
        });
      }
      reply(res, 404, { error: 'Không tìm thấy' });
    } catch (error) {
      console.error('[HTTP]', error.message);
      if (!res.headersSent) reply(res, 500, { error: 'Server không xử lý được yêu cầu' });
    }
  });

  async function close() {
    clearInterval(scan);
    await client.endAsync(true);
    if (http.listening) await new Promise((resolve) => http.close(resolve));
    await queue;
    await sql.close();
  }
  try {
    await new Promise((resolve, reject) => {
      http.once('error', reject);
      http.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    await close();
    throw error;
  }
  return { port: http.address().port, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const telegram = telegramFromEnv(env); // TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID trong .env, thiếu thì tắt
  const broker = brokerConnection(env); // MQTT_URL + tài khoản + TLS/SNI/CA, không phụ thuộc nhà cung cấp
  const server = await startServer({ mqttUrl: broker.url, port: Number(env.HTTP_PORT || 3080),
    ...parkConfiguration(env),
    mysqlUrl: env.MYSQL_URL, sqlitePath: env.SQLITE_PATH,
    passwords: env.DEVICE_PASSWORDS ? JSON.parse(env.DEVICE_PASSWORDS) : undefined,
    dashboardPassword: env.DASHBOARD_PASSWORD || undefined,
    notify: telegram ?? undefined,
    mqttOptions: broker.options });
  console.log(`Dashboard: http://127.0.0.1:${server.port} (${env.MYSQL_URL ? 'MySQL' : 'SQLite'}) | Telegram: ${telegram ? 'bật' : 'tắt'}`);
  process.once('SIGINT', () => { void server.close(); });
  process.once('SIGTERM', () => { void server.close(); });
}
