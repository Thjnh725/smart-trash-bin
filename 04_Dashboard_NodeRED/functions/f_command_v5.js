// [Function] v5 - Điều khiển MỘT thùng từ Dashboard Node-RED
//   msg.topic = "select" (ô Chọn thùng) -> nhớ thùng đang chọn
//   msg.topic = "cmd"    (các nút)      -> payload = "ping" | "open_lid" | "close_lid"
// Firmware v5 chỉ nhận lệnh có MÃ PHIÊN (key) do Server IoT cấp lúc xác thực thiết bị.
// Node-RED KHÔNG giữ mã phiên, nên gửi lệnh qua API của server:
//   POST <SMARTBIN_API_URL>/api/commands {"bin_id","cmd"}  (HTTP Basic, mật khẩu = DASHBOARD_PASSWORD)
// Server thêm mã phiên, publish smartbin/<id>/cmd (QoS 1, không retained) và trả {"req_id"}.
// Thiết bị trả lời ở smartbin/<id>/response -> node "Lưu phản hồi lệnh" ghép theo req_id.
const ALLOWED = ['ping', 'open_lid', 'close_lid'];
if (msg.topic === 'select') {
    flow.set('selectedBin', String(msg.payload || ''));
    node.status({ fill: 'grey', shape: 'ring', text: 'đang chọn: ' + (msg.payload || '—') });
    return null;
}
const id = flow.get('selectedBin');
const cmd = String(msg.payload || '');
if (!id) { node.warn('Chưa chọn thùng'); return [null, { payload: 'Hãy chọn thùng trước khi gửi lệnh', topic: 'Smart Trash Bin' }]; }
if (ALLOWED.indexOf(cmd) < 0) { node.warn('Lệnh không hợp lệ: ' + cmd); return null; }
const base = String(env.get('SMARTBIN_API_URL') || 'http://127.0.0.1:3080').replace(/\/$/, '');
const headers = { 'Content-Type': 'application/json' };
const pass = env.get('DASHBOARD_PASSWORD');
if (pass) headers.Authorization = 'Basic ' + Buffer.from('nodered:' + pass).toString('base64');
node.status({ fill: 'blue', shape: 'dot', text: cmd + ' -> ' + id });
return [{ method: 'POST', url: base + '/api/commands', headers: headers,
    payload: JSON.stringify({ bin_id: id, cmd: cmd }), bin_id: id, cmd: cmd, sent_at: Date.now() }, null];
