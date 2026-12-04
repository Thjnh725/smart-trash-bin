// Kiểm thử đơn vị các Function node của Dashboard (chạy bằng Node.js, không cần Node-RED)
// Chạy: node test/test_functions.js
// Mô phỏng môi trường Node-RED: msg, flow (context), node (warn)
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, cond) { if (cond) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); } }

function makeEnv() {
    const store = {};
    return {
        flow: { get: k => store[k], set: (k, v) => { store[k] = v; } },
        node: { warns: [], warn(m) { this.warns.push(m); }, status() {} },
        store
    };
}
function load(file) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'functions', file), 'utf8');
    const fn = new Function('msg', 'flow', 'node', code);
    return (env, msg) => fn(msg, env.flow, env.node);
}
const telemetry = load('f_telemetry.js');
const availability = load('f_availability.js');
const render = load('f_render.js');
const pingAll = load('f_ping_all.js');
const simulator = load('f_simulator.js');
const command = load('f_command.js');
const response = load('f_response.js');

let fakeNow = 1_000_000;
Date.now = () => fakeNow;

const env = makeEnv();
const T = (id, obj, retain = false) => telemetry(env, { topic: `smartbin/${id}/telemetry`, payload: obj, retain });
const A = (id, v, retain = false) => availability(env, { topic: `smartbin/${id}/availability`, payload: v, retain });
const R = () => render(env, {});

// 1) Một thùng bình thường
A('BIN001', 'online');
T('BIN001', { bin_id: 'BIN001', fill_level: 42, distance_cm: 25.3, lid_status: 'closed', warning: false, sensor_ok: true, rssi: -60 });
let [o1, o2] = R();
check('1 thung: tong = 1, binh thuong = 1', o1.payload.summary.total === 1 && o1.payload.summary.normal === 1);
check('lan dau khong thong bao', o2 === null);
check('hien thi % va nap', o1.payload.bins[0].fill_text === '42%' && o1.payload.bins[0].lid_text === 'Đóng');

// 2) Thùng 2 đầy 92% -> có thông báo khi chuyển trạng thái
T('BIN002', { fill_level: 50, warning: false, lid_status: 'closed' }); R();
fakeNow += 1000;
T('BIN002', { fill_level: 92, warning: true, lid_status: 'closed' });
[o1, o2] = R();
check('BIN002 day -> full = 1', o1.payload.summary.full === 1);
check('BIN002 dung dau danh sach', o1.payload.bins[0].bin_id === 'BIN002');
check('can thu gom co BIN002', o1.payload.collect.length === 1 && o1.payload.collect[0].bin_id === 'BIN002');
check('thong bao day', o2 && /BIN002 đã đầy 92%/.test(o2.payload));

// 3) Đúng 90% nhưng thiếu cờ warning (dữ liệu cũ) -> dashboard vẫn coi là đầy
T('BIN003', { fill_level: 90, warning: false });
[o1] = R();
check('90% duoc coi la day', o1.payload.bins.find(b => b.bin_id === 'BIN003').status === 'full');
T('BIN003', { fill_level: 89, warning: false });
[o1] = R();
check('89% binh thuong', o1.payload.bins.find(b => b.bin_id === 'BIN003').status === 'normal');

// 4) Last Will offline
[o1, o2] = (A('BIN001', 'offline'), R());
check('LWT offline -> mat ket noi', o1.payload.summary.offline === 1 && o2 && /BIN001 mất kết nối/.test(o2.payload));
check('nhan LWT', o1.payload.bins.find(b => b.bin_id === 'BIN001').status_text === 'Mất kết nối (LWT)');

// 5) Online lại
fakeNow += 1000;
A('BIN001', 'online');
T('BIN001', { fill_level: 43, warning: false, lid_status: 'open' });
[o1, o2] = R();
check('ket noi lai -> thong bao', o2 && /BIN001 đã kết nối lại/.test(o2.payload));
check('nap mo hien thi', o1.payload.bins.find(b => b.bin_id === 'BIN001').lid_text === 'Mở');

// 6) Im lặng > 30 s (không có LWT) -> quá hạn
fakeNow += 31000;
T('BIN002', { fill_level: 92, warning: true });   // BIN002 vẫn gửi
[o1] = R();
const b1 = o1.payload.bins.find(b => b.bin_id === 'BIN001');
check('qua 30 s -> mat ket noi (qua han)', b1.status === 'offline' && /quá 30 s/.test(b1.status_text));
check('BIN002 van online', o1.payload.bins.find(b => b.bin_id === 'BIN002').status === 'full');

// 7) Tin retained cũ khi Node-RED mới khởi động không được coi là "đang sống"
const env2 = makeEnv();
fakeNow = 5_000_000;
telemetry(env2, { topic: 'smartbin/BIN009/telemetry', payload: { fill_level: 10, ts: 0 }, retain: true });
let r = render(env2, {})[0];
check('retained moi nhan: chua qua 30 s -> tam online', r.payload.bins[0].online === true);
fakeNow += 31000;
r = render(env2, {})[0];
check('retained khong co heartbeat -> offline sau 30 s', r.payload.bins[0].online === false);

// 8) Lỗi cảm biến
T('BIN004', { fill_level: 20, warning: false, sensor_ok: false });
[o1] = R();
check('sensor_ok=false -> loi cam bien', o1.payload.bins.find(b => b.bin_id === 'BIN004').status === 'sensor_error');

// 9) Dữ liệu sai
const before = Object.keys(env.store.bins).length;
T('BIN005', 'khong-phai-json');
A('BIN005', 'maybe');
check('bo qua payload sai, co canh bao', Object.keys(env.store.bins).length === before && env.node.warns.length === 2);
check('fill null hien thi gach ngang', (T('BIN006', { warning: false }), R()[0].payload.bins.find(b => b.bin_id === 'BIN006').fill_text === '—'));

// 10) Ping chỉ gửi thùng thật
T('BIN007', { fill_level: 5, simulated: true });
const pings = pingAll(env, {})[0];
check('ping bo qua thung ao', pings.every(m => !/BIN007/.test(m.topic)) && pings.some(m => m.topic === 'smartbin/BIN001/cmd'));

// 11) Simulator
const env3 = makeEnv();
let s = simulator(env3, { topic: 'BIN002', payload: { fill: 95 } })[0];
check('sim: tao telemetry dung topic', s.length === 1 && s[0].topic === 'smartbin/BIN002/telemetry' && s[0].payload.warning === true && s[0].payload.simulated === true);
check('sim: distance theo cong thuc (95% -> 6.8 cm)', s[0].payload.distance_cm === 6.8);
s = simulator(env3, { topic: 'BIN002', payload: { online: false } })[0];
check('sim: offline -> availability offline, khong gui telemetry', s.length === 1 && s[0].payload === 'offline' && s[0].retain === true);
s = simulator(env3, { topic: 'tick', payload: {} })[0];
check('sim: tick khong gui thung offline', s.length === 0);
s = simulator(env3, { topic: 'BIN002', payload: { online: true } })[0];
check('sim: online lai -> availability + telemetry', s.length === 2 && s[0].payload === 'online');
// Vòng kín: simulator -> telemetry function -> render
const env4 = makeEnv();
s.forEach(m => (/telemetry$/.test(m.topic) ? telemetry : availability)(env4, { topic: m.topic, payload: m.payload, retain: false }));
r = render(env4, {})[0];
check('vong kin sim -> dashboard: BIN002 day, la thung ao', r.payload.summary.full === 1 && r.payload.bins[0].simulated === true);

// ===================== v2: nguồn dữ liệu, lệnh, phản hồi =====================
const e5 = makeEnv();
fakeNow = 9_000_000;
telemetry(e5, { topic: 'smartbin/BIN001/telemetry', payload: { fill_level: 95, warning: true, lid_status: 'closed', source: 'sim3d', simulated: true }, retain: false });
telemetry(e5, { topic: 'smartbin/BIN_REAL_001/telemetry', payload: { fill_level: 30, warning: false, lid_status: 'open', hand_detected: true, source: 'esp32' }, retain: false });
let [q1, , q3] = render(e5, {});
const real = q1.payload.bins.find(b => b.bin_id === 'BIN_REAL_001');
check('v2: nguon sim3d -> "Mô phỏng 3D"', q1.payload.bins.find(b => b.bin_id === 'BIN001').source_text === 'Mô phỏng 3D');
check('v2: nguon esp32 -> "ESP32 thật", co nguoi', real.source_text === 'ESP32 thật' && real.hand_text === 'Có người');
check('v2: KPI can thu gom = 1', q1.payload.summary.collect === 1);
check('v2: dropdown nhan danh sach thung', q3 && q3.options.join() === 'BIN001,BIN_REAL_001');
check('v2: dropdown khong gui lai khi khong doi', render(e5, {})[2] === null);
check('v2: lenh khi chua chon thung -> nhac', command(e5, { topic: 'cmd', payload: 'open_lid' })[1].payload.includes('chọn thùng'));
command(e5, { topic: 'select', payload: 'BIN001' });
let [c1] = command(e5, { topic: 'cmd', payload: 'open_lid' });
const cj = JSON.parse(c1.payload);
check('v2: lenh open_lid dung topic + JSON', c1.topic === 'smartbin/BIN001/cmd' && cj.cmd === 'open_lid' && cj.req_id);
check('v2: lenh la khong hop le bi chan', command(e5, { topic: 'cmd', payload: 'rm -rf' }) === null);
fakeNow += 140;
let [rr1, rr2] = response(e5, { topic: 'smartbin/BIN001/response', payload: { bin_id: 'BIN001', req_id: cj.req_id, cmd: 'open_lid', ok: true, detail: 'nap mo 10 s' } });
check('v2: phan hoi -> tinh do tre 140 ms', e5.store.responses[0].latency_ms === 140 && rr2.payload.includes('140 ms'));
check('v2: phan hoi hien tren dashboard', render(e5, {})[0].payload.responses[0].cmd === 'open_lid');
check('v2: response JSON sai bi bo qua', response(e5, { topic: 'smartbin/BIN001/response', payload: 'abc' }) === null);
const pa = pingAll(e5, {})[0];
check('v2: ping tat ca gom ca thung 3D (JSON co req_id)', pa.length === 2 && pa.every(m => JSON.parse(m.payload).cmd === 'ping'));

// ===== v5: Node-RED gui lenh qua API Server IoT (server them ma phien) =====
function loadV5(file) {
    const code = fs.readFileSync(path.join(__dirname, '..', 'functions', file), 'utf8');
    const fn = new Function('msg', 'flow', 'node', 'env', code);
    return (e, msg, vars) => fn(msg, e.flow, e.node, { get: k => (vars || {})[k] });
}
const commandV5 = loadV5('f_command_v5.js');
const resultV5 = loadV5('f_command_result_v5.js');
const pingAllV5 = loadV5('f_ping_all_v5.js');
const VARS = { SMARTBIN_API_URL: 'http://127.0.0.1:3080/', DASHBOARD_PASSWORD: 'mat-khau-dashboard' };
const e6 = makeEnv();
const noSel = commandV5(e6, { topic: 'cmd', payload: 'open_lid' }, VARS);
check('v5: chua chon thung -> nhac chon thung, khong goi API', noSel[0] === null && /chọn thùng/.test(noSel[1].payload));
commandV5(e6, { topic: 'select', payload: 'BIN_WOKWI_001' }, VARS);
const req5 = commandV5(e6, { topic: 'cmd', payload: 'open_lid' }, VARS)[0];
check('v5: goi POST /api/commands cua server (khong publish thang len cmd)',
    req5.method === 'POST' && req5.url === 'http://127.0.0.1:3080/api/commands' && !req5.topic);
check('v5: body chi co bin_id + cmd (ma phien do server them)', req5.payload === JSON.stringify({ bin_id: 'BIN_WOKWI_001', cmd: 'open_lid' }));
check('v5: gui HTTP Basic tu DASHBOARD_PASSWORD',
    req5.headers.Authorization === 'Basic ' + Buffer.from('nodered:mat-khau-dashboard').toString('base64'));
check('v5: lenh la bi tu choi', commandV5(e6, { topic: 'cmd', payload: 'reboot' }, VARS) === null);
const noPass = commandV5(e6, { topic: 'cmd', payload: 'ping' }, { })[0];
check('v5: mac dinh API 127.0.0.1:3080, khong co mat khau thi khong gui Authorization',
    noPass.url === 'http://127.0.0.1:3080/api/commands' && !noPass.headers.Authorization);

fakeNow = 5_000_000;
check('v5: lenh ghi thoi diem bam nut (sent_at)', typeof req5.sent_at === 'number');
const ok202 = resultV5(e6, { statusCode: 202, payload: '{"req_id":"r-123"}', bin_id: 'BIN_WOKWI_001', cmd: 'open_lid', sent_at: fakeNow - 20 });
check('v5: 202 -> ghi pendingCmds theo req_id cua server', e6.store.pendingCmds['r-123'].cmd === 'open_lid' && /Đã gửi/.test(ok202.payload));
fakeNow += 480;
const rr5 = response(e6, { topic: 'smartbin/BIN_WOKWI_001/response', payload: { req_id: 'r-123', cmd: 'open_lid', ok: true, detail: 'nap mo 10 s', key: 'x'.repeat(48) } })[1];
check('v5: phan hoi thiet bi ghep dung req_id, do tre tinh tu luc bam nut', rr5.payload.includes('500 ms') && e6.store.responses[0].ok === true);
check('v5: khong luu ma phien (key) vao Dashboard', JSON.stringify(e6.store).indexOf('xxxxxxxx') < 0);
check('v5: 409 -> bao thiet bi offline',
    /offline/.test(resultV5(e6, { statusCode: 409, payload: '{"error":"x"}', bin_id: 'B', cmd: 'ping' }).payload));
check('v5: 401 -> bao sai DASHBOARD_PASSWORD',
    /DASHBOARD_PASSWORD/.test(resultV5(e6, { statusCode: 401, payload: '', bin_id: 'B', cmd: 'ping' }).payload));
check('v5: khong goi duoc server -> nhac chay server',
    /npm start/.test(resultV5(e6, { payload: 'ECONNREFUSED', bin_id: 'B', cmd: 'ping' }).payload));
T('BIN_WOKWI_001', { fill_level: 10, lid_status: 'closed', source: 'wokwi', key: 'k'.repeat(48) });
e6.store.bins = { BIN_FLOW_01: { bin_id: 'BIN_FLOW_01', source: 'sim' }, BIN_WOKWI_001: env.store.bins.BIN_WOKWI_001 };
const pv5 = pingAllV5(e6, {}, VARS)[0];
check('v5: ping tat ca goi API cho moi thung that, bo thung ao kieu cu',
    pv5.length === 1 && JSON.parse(pv5[0].payload).bin_id === 'BIN_WOKWI_001' && pv5[0].url.endsWith('/api/commands'));
check('v5: telemetry co key -> khong luu key', JSON.stringify(env.store.bins.BIN_WOKWI_001).indexOf('kkkk') < 0);

// Bieu do muc day v5
const chartV5 = loadV5('f_chart_v5.js');
const pts = chartV5(e6, { topic: 'smartbin/BIN_WOKWI_001/telemetry', payload: { fill_level: 95, key: 'k' } })[0];
check('v5 chart: diem theo ma thung + duong nguong 90%', pts[0].topic === 'BIN_WOKWI_001' && pts[0].payload === 95 && pts[1].payload === 90);
check('v5 chart: bo qua retained va muc day null',
    chartV5(e6, { topic: 'smartbin/B/telemetry', payload: { fill_level: 50 }, retain: true }) === null &&
    chartV5(e6, { topic: 'smartbin/B/telemetry', payload: { fill_level: null } }) === null);

// Flow v5 da build: khong publish truc tiep, khong chua mat khau
const v5flows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'flows_smartbin_v5.json'), 'utf8'));
const v5local = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'flows_smartbin_v5_local.json'), 'utf8'));
check('v5 flow: khong co node mqtt out (Node-RED chi subscribe)', !v5flows.concat(v5local).some(n => n.type === 'mqtt out'));
check('v5 flow: co node http request goi API server', v5flows.some(n => n.type === 'http request' && n.method === 'use'));
check('v5 flow: khong chua thong tin dang nhap', !v5flows.concat(v5local).some(n => n.credentials) &&
    !/password"\s*:\s*"[^"$]/.test(JSON.stringify(v5flows)));
const brk = v5flows.find(n => n.type === 'mqtt-broker'), tls = v5flows.find(n => n.type === 'tls-config');
check('v5 flow cloud: TLS bat, kiem tra chung chi, SNI theo host', brk.usetls === true && tls.verifyservercert === true && tls.servername === '${MQTT_HOST}');
check('v5 flow local: 127.0.0.1:1883 khong TLS', (() => { const b = v5local.find(n => n.type === 'mqtt-broker'); return b.broker === '127.0.0.1' && b.port === '1883' && !b.usetls; })());

console.log(`\nTONG KET: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
