// [Function] Điều khiển MỘT thùng từ Dashboard
//   msg.topic = "select" (từ ô Chọn thùng)  -> nhớ thùng đang chọn
//   msg.topic = "cmd"    (từ các nút)       -> payload = "ping" | "open_lid" | "close_lid"
// Gửi: smartbin/<id>/cmd  {"cmd":"open_lid","req_id":"..."}  (QoS 1, KHÔNG retained)
// Không retained -> khi thiết bị khởi động lại sẽ KHÔNG nhận lại lệnh cũ (tránh mở nắp ngoài ý muốn).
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
const bins = flow.get('bins') || {};
if (bins[id] && bins[id].source === 'sim') {
    return [null, { payload: id + ' là thùng ảo kiểu cũ, không nhận lệnh', topic: 'Smart Trash Bin' }];
}
const now = Date.now();
const req = 'c' + now.toString(36);
const pending = flow.get('pendingCmds') || {};
pending[req] = { bin_id: id, cmd: cmd, at: now };
// dọn yêu cầu quá 60 s
Object.keys(pending).forEach(function (k) { if (now - pending[k].at > 60000) delete pending[k]; });
flow.set('pendingCmds', pending);
node.status({ fill: 'blue', shape: 'dot', text: cmd + ' -> ' + id });
return [{ topic: 'smartbin/' + id + '/cmd', payload: JSON.stringify({ cmd: cmd, req_id: req }) }, null];
