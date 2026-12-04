// Ghép các file trong functions/ (và trang mô phỏng 3D) thành flows để import vào Node-RED.
// Chạy: node build/build_flows.js   (sửa code ở functions/*.js rồi chạy lại)
// Kết quả:
//   flows_smartbin.json        -> broker HiveMQ Cloud (TLS 8883) - BẢN CHÍNH THỨC
//   flows_smartbin_local.json  -> broker cục bộ 127.0.0.1:1883 (10_Cong_Cu/mini_broker.js) - DỰ PHÒNG KHI DEMO
const fs = require('fs');
const path = require('path');
const F = f => fs.readFileSync(path.join(__dirname, '..', 'functions', f), 'utf8');
const SIM3D = path.join(__dirname, '..', '..', '09_Mo_Phong_3D', 'index.html');

const TAB = 'sb_tab_dash', SIM = 'sb_tab_sim';
const BROKER = 'sb_broker', TLS = 'sb_tls', UITAB = 'sb_ui_tab', UIGRP = 'sb_ui_grp', UICTL = 'sb_ui_grp_ctl';

const fn = (id, z, name, file, outputs, x, y, wires) => ({
  id, type: 'function', z, name, func: F(file), outputs, timeout: 0, noerr: 0,
  initialize: '', finalize: '', libs: [], x, y, wires
});
const mqttIn = (id, z, name, topic, datatype, x, y, wires) => ({
  id, type: 'mqtt in', z, name, topic, qos: '1', datatype, broker: BROKER,
  nl: false, rap: false, rh: 0, inputs: 0, x, y, wires
});
const mqttOut = (id, z, name, x, y, retain = 'false') => ({
  id, type: 'mqtt out', z, name, topic: '', qos: '1', retain, respTopic: '',
  contentType: '', userProps: '', correl: '', expiry: '', broker: BROKER, x, y, wires: []
});
const inject = (id, z, name, topic, payload, payloadType, repeat, once, x, y, wires) => ({
  id, type: 'inject', z, name,
  props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }],
  repeat: repeat || '', crontab: '', once: !!once, onceDelay: '2',
  topic, payload, payloadType, x, y, wires
});
const comment = (id, z, name, info, x, y) => ({ id, type: 'comment', z, name, info, x, y, wires: [] });
const debug = (id, z, name, x, y) => ({
  id, type: 'debug', z, name, active: false, tosidebar: true, console: false, tostatus: false,
  complete: 'true', targetType: 'full', statusVal: '', statusType: 'auto', x, y, wires: []
});
const button = (id, name, label, payload, topic, group, order, width, icon, x, y, wires, bg) => ({
  id, type: 'ui_button', z: TAB, name, group, order, width: String(width), height: '1', passthru: false,
  label, tooltip: '', color: '', bgcolor: bg || '', className: '', icon: icon || '',
  payload, payloadType: 'str', topic, topicType: 'str', x, y, wires
});

function build() {
  const sim3dHtml = fs.existsSync(SIM3D) ? fs.readFileSync(SIM3D, 'utf8')
    : '<h1>Chưa build mô phỏng 3D: chạy "node build.mjs" trong 09_Mo_Phong_3D</h1>';
  return [
    // ================= Tab 1: Dashboard =================
    { id: TAB, type: 'tab', label: 'SmartBin Dashboard', disabled: false,
      info: 'Trung tâm xử lý: nhận dữ liệu mọi thùng (ESP32 thật, Wokwi, mô phỏng 3D) từ MQTT broker và hiển thị trên /ui.\n' +
            'Topic: smartbin/<bin_id>/telemetry | availability | cmd | response\nMô phỏng 3D: http://127.0.0.1:1880/sim3d' },
    comment('sb_c1', TAB, 'BƯỚC 1: nhấp đúp node "telemetry các thùng" -> bút chì cạnh Server -> Server = Cluster URL; tab Security -> Username/Password -> Update -> Deploy',
            'Không cần sửa gì khác. Mật khẩu được Node-RED lưu trong flows_cred.json (mã hóa), không nằm trong flows.json.', 520, 40),

    // ---- Chiều thiết bị -> Dashboard
    mqttIn('sb_in_tel', TAB, 'telemetry các thùng', 'smartbin/+/telemetry', 'json', 170, 120, [['sb_f_tel', 'sb_dbg']]),
    mqttIn('sb_in_av', TAB, 'availability các thùng', 'smartbin/+/availability', 'utf8', 170, 180, [['sb_f_av', 'sb_dbg']]),
    mqttIn('sb_in_resp', TAB, 'phản hồi lệnh', 'smartbin/+/response', 'json', 150, 300, [['sb_f_resp', 'sb_dbg']]),
    inject('sb_inj_tick', TAB, 'mỗi 5 s kiểm tra mất kết nối', 'tick', '', 'date', '5', true, 190, 240, [['sb_f_render']]),
    fn('sb_f_tel', TAB, 'Lưu telemetry', 'f_telemetry.js', 1, 420, 120, [['sb_f_render']]),
    fn('sb_f_av', TAB, 'Lưu availability', 'f_availability.js', 1, 420, 180, [['sb_f_render']]),
    fn('sb_f_resp', TAB, 'Lưu phản hồi lệnh', 'f_response.js', 2, 400, 300, [['sb_f_render'], ['sb_ui_toast']]),
    fn('sb_f_render', TAB, 'Tính trạng thái + tổng hợp', 'f_render.js', 3, 690, 200, [['sb_ui_tpl'], ['sb_ui_toast'], ['sb_ui_dd']]),
    debug('sb_dbg', TAB, 'MQTT thô (bật khi cần)', 430, 60),
    {
      id: 'sb_ui_tpl', type: 'ui_template', z: TAB, group: UIGRP, name: 'Bảng giám sát', order: 1,
      width: '0', height: '0', format: F('ui_dashboard_template.html'), storeOutMessages: true,
      fwdInMessages: false, resendOnRefresh: true, templateScope: 'local', className: '', x: 960, y: 160, wires: [[]]
    },
    {
      id: 'sb_ui_toast', type: 'ui_toast', z: TAB, position: 'top right', displayTime: '6', highlight: '',
      sendall: true, outputs: 0, ok: 'OK', cancel: '', raw: true, className: '', topic: '', name: 'Thông báo',
      x: 950, y: 260, wires: []
    },

    // ---- Chiều Dashboard -> thiết bị (lệnh)
    comment('sb_c3', TAB, 'ĐIỀU KHIỂN: chọn thùng -> Mở nắp / Đóng nắp / Ping. Lệnh KHÔNG retained, thiết bị trả lời ở .../response',
            'Chống vòng lặp: thiết bị chỉ subscribe smartbin/<id của nó>/cmd; Node-RED chỉ publish lên cmd, không publish telemetry.', 470, 380),
    {
      id: 'sb_ui_dd', type: 'ui_dropdown', z: TAB, name: 'Chọn thùng', label: 'Thùng', tooltip: '', place: 'Chọn thùng...',
      group: UICTL, order: 1, width: '6', height: '1', passthru: false, multiple: false, options: [], payload: '',
      topic: 'select', topicType: 'str', className: '', x: 690, y: 440, wires: [['sb_f_cmd']]
    },
    button('sb_ui_open', 'Mở nắp', 'Mở nắp (10 s)', 'open_lid', 'cmd', UICTL, 2, 4, 'lock_open', 150, 440, [['sb_f_cmd']]),
    button('sb_ui_close', 'Đóng nắp', 'Đóng nắp', 'close_lid', 'cmd', UICTL, 3, 3, 'lock', 150, 480, [['sb_f_cmd']]),
    button('sb_ui_pingone', 'Ping thùng chọn', 'Ping thùng này', 'ping', 'cmd', UICTL, 4, 3, 'wifi_tethering', 160, 520, [['sb_f_cmd']]),
    fn('sb_f_cmd', TAB, 'Tạo lệnh cho thùng đang chọn', 'f_command.js', 2, 440, 480, [['sb_out_cmd'], ['sb_ui_toast']]),
    button('sb_ui_btn', 'Ping tất cả thùng', 'Ping tất cả thùng', 'ping', '', UICTL, 5, 4, 'refresh', 170, 580, [['sb_f_ping']]),
    fn('sb_f_ping', TAB, 'Tạo lệnh ping tất cả', 'f_ping_all.js', 1, 420, 580, [['sb_out_cmd']]),
    mqttOut('sb_out_cmd', TAB, 'gửi lệnh cmd (QoS 1, không retained)', 760, 540),

    // ---- Phục vụ trang mô phỏng 3D
    comment('sb_c4', TAB, 'MÔ PHỎNG 3D: mở http://127.0.0.1:1880/sim3d (nội dung = 09_Mo_Phong_3D/index.html)', '', 360, 660),
    { id: 'sb_http_sim', type: 'http in', z: TAB, name: 'GET /sim3d', url: '/sim3d', method: 'get', upload: false, swaggerDoc: '', x: 140, y: 700, wires: [['sb_tpl_sim']] },
    { id: 'sb_tpl_sim', type: 'template', z: TAB, name: 'Trang mô phỏng 3D', field: 'payload', fieldType: 'msg', format: 'html', syntax: 'plain',
      template: sim3dHtml, output: 'str', x: 350, y: 700, wires: [['sb_http_sim_res']] },
    { id: 'sb_http_sim_res', type: 'http response', z: TAB, name: '', statusCode: '200',
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, x: 550, y: 700, wires: [] },

    // ================= Tab 2: Thùng ảo kiểu cũ (TẮT) =================
    { id: SIM, type: 'tab', label: 'Thùng ảo kiểu cũ (đã TẮT)', disabled: true,
      info: 'ĐÃ TẮT từ v2: thay bằng mô phỏng 3D (BIN001–BIN003). Giữ lại để tham khảo/dự phòng.\n' +
            'Nếu bật lại, đổi tên thùng thành BIN_FLOW_xxx để không trùng với thùng 3D.' },
    comment('sb_c2', SIM, 'THÙNG ẢO KIỂU CŨ - ĐÃ TẮT (dùng mô phỏng 3D thay thế). Bật lại: nhấp đúp tab -> Enabled.',
            'Dùng khi không mở được mô phỏng 3D. Dữ liệu ghi nhãn "Thùng ảo (flow)".', 380, 40),
    inject('sb_s1', SIM, 'BIN_FLOW_01 = 45%', 'BIN_FLOW_01', '{"fill":45,"online":true}', 'json', '', true, 150, 100, [['sb_f_sim']]),
    inject('sb_s2', SIM, 'BIN_FLOW_01 = 95% (đầy)', 'BIN_FLOW_01', '{"fill":95,"online":true}', 'json', '', false, 160, 140, [['sb_f_sim']]),
    inject('sb_s3', SIM, 'BIN_FLOW_01 = 10% (đã thu gom)', 'BIN_FLOW_01', '{"fill":10,"online":true}', 'json', '', false, 180, 200, [['sb_f_sim']]),
    inject('sb_s5', SIM, 'BIN_FLOW_01 mất kết nối', 'BIN_FLOW_01', '{"online":false}', 'json', '', false, 160, 280, [['sb_f_sim']]),
    inject('sb_s6', SIM, 'BIN_FLOW_01 kết nối lại', 'BIN_FLOW_01', '{"online":true}', 'json', '', false, 160, 320, [['sb_f_sim']]),
    inject('sb_s7', SIM, 'heartbeat thùng ảo 10 s', 'tick', '{}', 'json', '10', true, 180, 380, [['sb_f_sim']]),
    fn('sb_f_sim', SIM, 'Thùng ảo', 'f_simulator.js', 1, 430, 240, [['sb_out_sim']]),
    mqttOut('sb_out_sim', SIM, 'publish thùng ảo', 640, 240, ''),

    // ================= Cấu hình dùng chung =================
    {
      id: BROKER, type: 'mqtt-broker', name: 'HiveMQ Cloud',
      broker: 'your-cluster-id.s1.eu.hivemq.cloud', port: '8883', tls: TLS, clientid: '',
      autoConnect: true, usetls: true, protocolVersion: '4', keepalive: '30', cleansession: true,
      autoUnsubscribe: true, birthTopic: '', birthQos: '0', birthRetain: 'false', birthPayload: '', birthMsg: {},
      closeTopic: '', closeQos: '0', closeRetain: 'false', closePayload: '', closeMsg: {},
      willTopic: '', willQos: '0', willRetain: 'false', willPayload: '', willMsg: {},
      userProps: '', sessionExpiry: ''
    },
    {
      id: TLS, type: 'tls-config', name: 'HiveMQ Cloud TLS', cert: '', key: '', ca: '',
      certname: '', keyname: '', caname: '', servername: '', verifyservercert: true, alpnprotocol: ''
    },
    { id: UITAB, type: 'ui_tab', name: 'Smart Trash Bin', icon: 'dashboard', order: 1, disabled: false, hidden: false },
    { id: UIGRP, type: 'ui_group', name: 'Giám sát', tab: UITAB, order: 1, disp: false, width: '20', collapse: false, className: '' },
    { id: UICTL, type: 'ui_group', name: 'Điều khiển', tab: UITAB, order: 2, disp: true, width: '20', collapse: false, className: '' }
  ];
}

function validate(flows) {
  const ids = new Set();
  flows.forEach(n => { if (ids.has(n.id)) throw new Error('Trùng id ' + n.id); ids.add(n.id); });
  flows.forEach(n => (n.wires || []).flat().forEach(t => { if (!ids.has(t)) throw new Error(n.id + ' nối tới node không tồn tại: ' + t); }));
  flows.forEach(n => ['group', 'tls'].forEach(k => { if (n[k] && !ids.has(n[k])) throw new Error(n.id + ' thiếu ' + k + ' ' + n[k]); }));
  flows.filter(n => n.broker && n.type !== 'mqtt-broker').forEach(n => { if (!ids.has(n.broker)) throw new Error('thiếu broker'); });
  flows.filter(n => n.type === 'function').forEach(n => {
    const outs = n.wires.length;
    if (outs !== n.outputs) throw new Error(n.id + ': outputs=' + n.outputs + ' nhưng có ' + outs + ' dây ra');
    new Function('msg', 'flow', 'node', n.func);                 // lỗi cú pháp -> dừng build
  });
}

// Bản v5 (build_flows_v5.js) dùng lại build()/validate() mà không ghi đè 2 file v4 bên dưới.
if (require.main === module) {
const flows = build();
validate(flows);
const dir = path.join(__dirname, '..');
fs.writeFileSync(path.join(dir, 'flows_smartbin.json'), JSON.stringify(flows, null, 2));

// Bản dự phòng: broker cục bộ, không TLS
const local = JSON.parse(JSON.stringify(flows)).filter(n => n.type !== 'tls-config');
const b = local.find(n => n.id === BROKER);
Object.assign(b, { name: 'Broker cục bộ (mini_broker.js)', broker: '127.0.0.1', port: '1883', tls: '', usetls: false });
local.find(n => n.id === 'sb_c1').name = 'BẢN DỰ PHÒNG: broker cục bộ 127.0.0.1:1883 - chạy 10_Cong_Cu/chay_broker_cuc_bo.bat trước';
validate(local);
fs.writeFileSync(path.join(dir, 'flows_smartbin_local.json'), JSON.stringify(local, null, 2));
console.log('Đã ghi flows_smartbin.json và flows_smartbin_local.json -', flows.length, 'node');
}
module.exports = { build, validate, F };
