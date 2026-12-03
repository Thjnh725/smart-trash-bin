// =====================================================================
// e2e_local_test.mjs - KIỂM THỬ TÍCH HỢP TỰ ĐỘNG (chạy trên máy tính, không cần ESP32)
//
// Dựng chuỗi thật:  Trang mô phỏng 3D (Chromium/Playwright)
//                     -> MQTT over WebSocket -> mini_broker.js
//                     -> "Node-RED harness": chạy ĐÚNG mã các Function node lấy từ flows_smartbin.json
//                     -> mô hình dữ liệu Dashboard (msg.payload của ui_template)
// và chiều ngược lại: lệnh từ "Dashboard" (f_command.js) -> broker -> thùng 3D -> response.
//
// GIỚI HẠN (ghi rõ trong báo cáo): không chạy runtime Node-RED và HiveMQ Cloud ở đây;
// không vẽ được hình 3D vì môi trường kiểm thử không tải được Three.js từ CDN.
//
// Chạy: node 11_Kiem_Thu_Tu_Dong/e2e_local_test.mjs   (cần: npm i -g playwright hoặc có sẵn)
// =====================================================================
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.QUIET = '1'; process.env.MQTT_PORT = '31883'; process.env.WS_PORT = '38083';
require(path.join(ROOT, '10_Cong_Cu', 'mini_broker.js'));
const { MqttWsClient } = await import(path.join(ROOT, '09_Mo_Phong_3D', 'src', 'mqtt_ws_client.js'));
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.error('Cần Playwright: npm i -g playwright'); process.exit(2); }

const WS = 'ws://127.0.0.1:38083/mqtt';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function check(id, name, cond, actual) {
  results.push({ id, name, ok: !!cond, actual });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}  ${name}  -> ${actual}`);
}

// ---------------------------------------------------------------- Node-RED harness
const flows = JSON.parse(fs.readFileSync(path.join(ROOT, '04_Dashboard_NodeRED', 'flows_smartbin.json'), 'utf8'));
const store = {};
const ctx = { flow: { get: k => store[k], set: (k, v) => { store[k] = v; } }, node: { warn() {}, status() {} } };
const fnOf = id => { const code = flows.find(n => n.id === id).func; const f = new Function('msg', 'flow', 'node', code); return msg => f(msg, ctx.flow, ctx.node); };
const F = { tel: fnOf('sb_f_tel'), av: fnOf('sb_f_av'), resp: fnOf('sb_f_resp'), render: fnOf('sb_f_render'), cmd: fnOf('sb_f_cmd'), ping: fnOf('sb_f_ping') };
let dash = null; const toasts = [];
function render() { const [o1, o2] = F.render({ topic: 'tick' }); dash = o1.payload; if (o2) toasts.push(o2.payload); }
const nr = new MqttWsClient({
  url: WS, clientId: 'nodered-harness', keepalive: 30,
  onConnect() { nr.subscribe('smartbin/+/telemetry', 1); nr.subscribe('smartbin/+/availability', 1); nr.subscribe('smartbin/+/response', 1); },
  onMessage(topic, text, meta) {
    const kind = topic.split('/')[2];
    if (kind === 'telemetry') { let p; try { p = JSON.parse(text); } catch (e) { p = text; } F.tel({ topic, payload: p, retain: meta.retain }); }
    if (kind === 'availability') F.av({ topic, payload: text, retain: meta.retain });
    if (kind === 'response') { const r = F.resp({ topic, payload: JSON.parse(text) }); if (r && r[1]) toasts.push(r[1].payload); }
    render();
  }
});
nr.connect();
setInterval(render, 1000);
const sendCmd = out => { if (out && out[0]) nr.publish(out[0].topic, out[0].payload, { qos: 1 }); };
const bin = id => dash && dash.bins.find(b => b.bin_id === id);

// ---------------------------------------------------------------- trang mô phỏng 3D thật
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 850 } });
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(e.message));
await page.goto('file://' + path.join(ROOT, '09_Mo_Phong_3D', 'index.html'));
await page.waitForFunction(() => window.smartbin && window.smartbin.sims && window.smartbin.sims.size === 3, null, { timeout: 15000 });
await page.fill('#url', WS);
await page.click('#btn-connect');
await sleep(2500);
const t0 = Date.now();

check('E2E-01', '3 thùng 3D kết nối broker', (await page.textContent('#connstate')).includes('3/3'), await page.textContent('#connstate'));
check('E2E-02', 'Node-RED nhận đủ 3 thùng, nguồn = Mô phỏng 3D', dash && dash.summary.total === 3 && dash.bins.every(b => b.source === 'sim3d'),
  dash && dash.bins.map(b => `${b.bin_id}:${b.fill_text}:${b.source}`).join(' '));
check('E2E-03', 'Mức đầy ban đầu khớp mô phỏng (20/45/70%)', ['BIN001:20', 'BIN002:45', 'BIN003:70'].every(s => { const [i, f] = s.split(':'); return bin(i) && bin(i).fill_level === +f; }),
  ['BIN001', 'BIN002', 'BIN003'].map(i => bin(i) && bin(i).fill_level).join('/'));

// Approach Bin -> nắp mở -> Dashboard thấy "Mở" -> sau khi người rời 3 s -> "Đóng"
await page.click('#bins .bin >> nth=0');
let tA = Date.now();
await page.click('text=Approach Bin');
let seenOpen = false, openAt = 0;
for (let i = 0; i < 40 && !seenOpen; i++) { await sleep(100); if (bin('BIN001') && bin('BIN001').lid_text === 'Mở') { seenOpen = true; openAt = Date.now() - tA; } }
check('E2E-04', 'Approach Bin -> Dashboard hiển thị nắp BIN001 "Mở"', seenOpen, seenOpen ? `sau ${openAt} ms (gồm 1,4 s người đi tới)` : 'không thấy');
let closedAt = 0;
for (let i = 0; i < 120 && !closedAt; i++) { await sleep(100); if (bin('BIN001').lid_text === 'Đóng') closedAt = Date.now() - tA; }
check('E2E-05', 'Người rời đi 3 s -> nắp đóng, Dashboard cập nhật', closedAt > 0, closedAt ? `đóng sau ${closedAt} ms kể từ khi bấm` : 'không đóng');

// Add Trash -> mức đầy tăng 10% (đo sau khi nắp đóng yên 1 s)
await page.click('text=Add Trash (+10%)');
let fillUp = false;
for (let i = 0; i < 150 && !fillUp; i++) { await sleep(100); fillUp = bin('BIN001').fill_level === 30; }
check('E2E-06', 'Add Trash -> BIN001 20% -> 30% trên Dashboard', fillUp, bin('BIN001').fill_text);

// Simulate Full trên BIN002 -> cảnh báo + cần thu gom + toast
await page.click('#bins .bin >> nth=1');
const toastsBefore = toasts.length;
await page.click('text=Simulate Full (95%)');
let full = false;
for (let i = 0; i < 40 && !full; i++) { await sleep(100); full = bin('BIN002') && bin('BIN002').status === 'full'; }
check('E2E-07', 'Simulate Full -> BIN002 "Đầy – cần thu gom", warning = true', full && bin('BIN002').warning, `${bin('BIN002').fill_text} ${bin('BIN002').status_text}`);
check('E2E-08', 'Dashboard: KPI Cần thu gom = 1, danh sách có BIN002', dash.summary.collect === 1 && dash.collect[0].bin_id === 'BIN002', `collect=${dash.summary.collect}`);
check('E2E-09', 'Thông báo (toast) "đã đầy"', toasts.slice(toastsBefore).some(t => /BIN002 đã đầy/.test(t)), toasts.slice(toastsBefore).join(' | '));

// Reset (thu gom) -> hết cảnh báo
await page.click('text=Reset Bin (thu gom)');
let normal = false;
for (let i = 0; i < 40 && !normal; i++) { await sleep(100); normal = bin('BIN002').status === 'normal'; }
check('E2E-10', 'Reset Bin -> BIN002 0%, "Bình thường", toast "đã được thu gom"', normal && toasts.some(t => /BIN002 đã được thu gom/.test(t)), bin('BIN002').fill_text);

// Lệnh từ Dashboard: open_lid tới BIN003 -> nắp 3D mở + response OK
F.cmd({ topic: 'select', payload: 'BIN003' });
sendCmd(F.cmd({ topic: 'cmd', payload: 'open_lid' }));
await sleep(1500);
const lid3 = await page.evaluate(() => window.smartbin.sims.get('BIN003').sim.lidOpen);
const r1 = (store.responses || [])[0];
check('E2E-11', 'Dashboard gửi open_lid -> nắp BIN003 trong 3D mở', lid3 && bin('BIN003').lid_text === 'Mở', `3D lidOpen=${lid3}, Dashboard=${bin('BIN003').lid_text}`);
check('E2E-12', 'Thùng 3D trả response OK, Node-RED tính độ trễ', r1 && r1.bin_id === 'BIN003' && r1.ok && r1.latency_ms !== null, r1 && `${r1.cmd} ok=${r1.ok} ${r1.latency_ms} ms`);

// close_lid khi có người -> bị từ chối (an toàn)
await page.click('#bins .bin >> nth=2');
await page.click('text=Approach Bin');
await sleep(1800);
sendCmd(F.cmd({ topic: 'cmd', payload: 'close_lid' }));
await sleep(1200);
const r2 = store.responses[0];
check('E2E-13', 'close_lid khi còn người -> từ chối, nắp vẫn mở', r2.cmd === 'close_lid' && r2.ok === false, `${r2.detail}`);

// Ping tất cả -> 3 phản hồi
const before = store.responses.length;
F.ping({}).flat().forEach(m => nr.publish(m.topic, m.payload, { qos: 1 }));
await sleep(1500);
const pongs = store.responses.slice(0, 3).filter(r => r.cmd === 'ping' && r.ok);
check('E2E-14', 'Ping tất cả -> 3 thùng 3D trả lời "pong"', pongs.length === 3, `${pongs.length} phản hồi, trễ ${pongs.map(p => p.latency_ms + 'ms').join(', ')}`);

// Mất kết nối: Simulate Offline -> Last Will -> Dashboard "Mất kết nối (LWT)"
await page.click('#bins .bin >> nth=0');
await page.click('#btn-offline');
let off = false;
for (let i = 0; i < 40 && !off; i++) { await sleep(100); off = bin('BIN001').status === 'offline'; }
check('E2E-15', 'Simulate Offline -> broker phát Last Will -> Dashboard "Mất kết nối (LWT)"', off && /LWT/.test(bin('BIN001').status_text), bin('BIN001').status_text);
check('E2E-16', 'Toast "mất kết nối"', toasts.some(t => /BIN001 mất kết nối/.test(t)), '');
await page.screenshot({ path: path.join(ROOT, '11_Kiem_Thu_Tu_Dong', 'ket_qua', 'E2E_mo_phong_3D_khi_kiem_thu.png') });
await page.click('#btn-offline');                 // Reconnect
let back = false;
for (let i = 0; i < 60 && !back; i++) { await sleep(100); back = bin('BIN001').status !== 'offline'; }
check('E2E-17', 'Reconnect -> Dashboard "đã kết nối lại"', back && toasts.some(t => /BIN001 đã kết nối lại/.test(t)), bin('BIN001').status_text);

// Lỗi cảm biến
await page.click('text=Lỗi cảm biến');
let sens = false;
for (let i = 0; i < 30 && !sens; i++) { await sleep(100); sens = bin('BIN001').status === 'sensor_error'; }
check('E2E-18', 'Lỗi cảm biến -> Dashboard "Lỗi cảm biến mức rác"', sens, bin('BIN001').status_text);

// Heartbeat: 3 thùng chạy đồng thời, gửi định kỳ
const seq0 = await page.evaluate(() => [...window.smartbin.sims.values()].map(s => s.sim.seq));
await sleep(11000);
const seq1 = await page.evaluate(() => [...window.smartbin.sims.values()].map(s => s.sim.seq));
check('E2E-19', '3 thùng hoạt động đồng thời, heartbeat ≤ 10 s', seq1.every((v, i) => v > seq0[i]), `seq ${seq0.join('/')} -> ${seq1.join('/')}`);
check('E2E-20', 'Trang mô phỏng không có lỗi JavaScript (pageerror)', pageErrors.length === 0, pageErrors.join(' | ') || 'không lỗi');

fs.writeFileSync(path.join(ROOT, '11_Kiem_Thu_Tu_Dong', 'ket_qua', 'e2e_local_result.json'),
  JSON.stringify({ run_at: new Date().toISOString(), duration_s: Math.round((Date.now() - t0) / 1000), results, dashboard_model: dash }, null, 2));
const failed = results.filter(r => !r.ok).length;
console.log(`\nTONG KET: ${results.length - failed} PASS, ${failed} FAIL`);
await browser.close();
process.exit(failed ? 1 : 0);
