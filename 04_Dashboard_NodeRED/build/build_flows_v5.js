// =====================================================================
// build_flows_v5.js - Flow Node-RED cho firmware v5 (dùng lại toàn bộ Dashboard v4).
// Chạy: node build/build_flows_v5.js
//
// Khác v4 ở đúng một điểm: firmware v5 chỉ nhận lệnh có MÃ PHIÊN do Server IoT cấp.
//   - Chiều thiết bị -> Dashboard: GIỮ NGUYÊN (mqtt in telemetry/availability/response -> f_*.js -> /ui)
//   - Chiều Dashboard -> thiết bị: KHÔNG publish thẳng smartbin/<id>/cmd nữa, mà gọi
//     POST /api/commands của Server IoT (server thêm mã phiên rồi publish cmd). Node-RED chỉ SUBSCRIBE.
// Kiến trúc 4 tầng: Thiết bị (ESP32/Wokwi) -> MQTT Broker (EMQX/local) -> Node-RED + Server IoT -> Dashboard/Telegram.
//
// Kết quả:
//   flows_smartbin_v5.json        -> broker cloud TLS (EMQX Serverless...): host/cổng lấy từ biến môi trường
//   flows_smartbin_v5_local.json  -> broker cục bộ 127.0.0.1:1883 (npm run local trong 13_Server_IoT)
// Không có mật khẩu trong file flow: tài khoản MQTT và mật khẩu Dashboard đọc từ 13_Server_IoT/.env
// qua chay_node_red_v5.mjs (ghi flows_cred.json trong .node-red-v5/ lúc khởi động; thư mục này nằm trong .gitignore).
// =====================================================================
const fs = require('fs');
const path = require('path');
const { build, validate, F } = require('./build_flows');

const BROKER = 'sb_broker', TLS = 'sb_tls';

function buildV5() {
  const flows = build()
    // Bỏ tab "thùng ảo kiểu cũ" (nó publish telemetry không có mã phiên) và node publish lệnh trực tiếp.
    .filter((n) => n.z !== 'sb_tab_sim' && n.id !== 'sb_tab_sim' && n.id !== 'sb_out_cmd');
  const byId = (id) => flows.find((n) => n.id === id);

  const tab = byId('sb_tab_dash');
  tab.label = 'SmartBin Dashboard v5';
  tab.info = 'v5: nhận dữ liệu mọi thùng từ MQTT broker (chỉ subscribe), gửi lệnh qua Server IoT (/api/commands) để có mã phiên.\n' +
    'Topic: smartbin/<bin_id>/telemetry | availability | response (đọc), cmd do Server IoT publish.';
  byId('sb_c1').name = 'v5: broker + tài khoản lấy từ 13_Server_IoT/.env - khởi động bằng "npm run start:v5" trong 04_Dashboard_NodeRED';
  byId('sb_c1').info = 'Không nhập mật khẩu vào flow. chay_node_red_v5.mjs đọc .env và truyền qua biến môi trường.';
  byId('sb_c3').name = 'ĐIỀU KHIỂN v5: nút -> POST /api/commands của Server IoT (server thêm mã phiên) -> thiết bị trả lời ở .../response';
  byId('sb_c3').info = 'Node-RED không publish lên topic cmd. Server IoT phải đang chạy (npm start hoặc npm run local).';

  Object.assign(byId('sb_f_cmd'), { name: 'Tạo lệnh v5 (gọi API server)', func: F('f_command_v5.js'),
    wires: [['sb_http_cmd'], ['sb_ui_toast']] });
  Object.assign(byId('sb_f_ping'), { name: 'Ping tất cả v5 (gọi API server)', func: F('f_ping_all_v5.js'),
    wires: [['sb_http_cmd']] });

  flows.push(
    { id: 'sb_http_cmd', type: 'http request', z: 'sb_tab_dash', name: 'POST /api/commands (Server IoT)',
      method: 'use', ret: 'txt', paytoqs: 'ignore', url: '', tls: '', persist: false, proxy: '', insecureHTTPParser: false,
      authType: '', senderr: false, headers: [], x: 760, y: 520, wires: [['sb_f_cmdres']] },
    { id: 'sb_f_cmdres', type: 'function', z: 'sb_tab_dash', name: 'Kết quả gửi lệnh', func: F('f_command_result_v5.js'),
      outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x: 990, y: 520, wires: [['sb_ui_toast']] },
  );

  // Biểu đồ mức đầy theo thời gian (nhóm riêng trên Dashboard, nằm giữa "Giám sát" và "Điều khiển").
  byId('sb_in_tel').wires[0].push('sb_f_chart');
  byId('sb_ui_grp_ctl').order = 3;
  flows.push(
    { id: 'sb_ui_grp_chart', type: 'ui_group', name: 'Mức đầy theo thời gian', tab: 'sb_ui_tab', order: 2, disp: true,
      width: '20', collapse: false, className: '' },
    { id: 'sb_f_chart', type: 'function', z: 'sb_tab_dash', name: 'Điểm biểu đồ mức đầy', func: F('f_chart_v5.js'),
      outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x: 420, y: 60, wires: [['sb_ui_chart']] },
    { id: 'sb_ui_chart', type: 'ui_chart', z: 'sb_tab_dash', name: 'Biểu đồ mức đầy', group: 'sb_ui_grp_chart', order: 1,
      width: '0', height: '6', label: 'Mức đầy (%) - 1 giờ gần nhất', chartType: 'line', legend: 'true', xformat: 'HH:mm:ss',
      interpolate: 'step', nodata: 'Chưa có dữ liệu - chờ thiết bị gửi telemetry', dot: true, ymin: '0', ymax: '100',
      removeOlder: '1', removeOlderPoints: '500', removeOlderUnit: '3600', cutout: 0, useOneColor: false, useUTC: false,
      colors: ['#1f77b4', '#2ca02c', '#ff7f0e', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#d62728'],
      outputs: 1, useDifferentColor: false, className: '', x: 680, y: 60, wires: [[]] },
  );

  // Broker cloud: tham số từ biến môi trường (Node-RED thay ${...} lúc khởi động). Luôn kiểm tra chứng chỉ.
  Object.assign(byId(BROKER), { name: 'MQTT Cloud (từ .env)', broker: '${MQTT_HOST}', port: '${MQTT_PORT}',
    clientid: '', usetls: true, tls: TLS, keepalive: '30' });
  Object.assign(byId(TLS), { name: 'TLS (kiểm tra chứng chỉ, SNI)', servername: '${MQTT_HOST}', verifyservercert: true,
    ca: '${MQTT_CA_FILE}' });
  return flows;
}

function localVariant(flows) {
  const local = JSON.parse(JSON.stringify(flows)).filter((n) => n.type !== 'tls-config');
  Object.assign(local.find((n) => n.id === BROKER), { name: 'Broker cục bộ (npm run local)', broker: '127.0.0.1', port: '1883',
    tls: '', usetls: false });
  local.find((n) => n.id === 'sb_c1').name = 'v5 DỰ PHÒNG: broker cục bộ 127.0.0.1:1883 - chạy "npm run local" trong 13_Server_IoT trước';
  return local;
}

if (require.main === module) {
  const flows = buildV5();
  validate(flows);
  const local = localVariant(flows);
  validate(local);
  const dir = path.join(__dirname, '..');
  fs.writeFileSync(path.join(dir, 'flows_smartbin_v5.json'), JSON.stringify(flows, null, 2));
  fs.writeFileSync(path.join(dir, 'flows_smartbin_v5_local.json'), JSON.stringify(local, null, 2));
  console.log('Đã ghi flows_smartbin_v5.json và flows_smartbin_v5_local.json -', flows.length, 'node');
}
module.exports = { buildV5, localVariant };
