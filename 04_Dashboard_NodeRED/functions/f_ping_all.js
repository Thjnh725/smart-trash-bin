// [Function] Nút "Ping tất cả thùng": gửi lệnh ping tới smartbin/<bin_id>/cmd của MỌI thùng đã biết
// (ESP32 thật, Wokwi, thùng mô phỏng 3D - tất cả đều là MQTT client và đều trả lời).
// Payload JSON có req_id -> thiết bị trả lời ở smartbin/<bin_id>/response kèm req_id này.
// Bỏ qua "thùng ảo" kiểu cũ (source = "sim", do flow tự giả lập, không có client nhận lệnh).
const bins = flow.get('bins') || {};
const pending = flow.get('pendingCmds') || {};
const now = Date.now();
const msgs = Object.keys(bins)
    .filter(function (id) { return bins[id].source !== 'sim'; })
    .map(function (id) {
        const req = 'p' + now.toString(36) + '-' + id;
        pending[req] = { bin_id: id, cmd: 'ping', at: now };
        return { topic: 'smartbin/' + id + '/cmd', payload: JSON.stringify({ cmd: 'ping', req_id: req }) };
    });
flow.set('pendingCmds', pending);
if (msgs.length === 0) node.warn('Chưa có thùng nào để ping (chưa nhận telemetry từ thùng nào)');
else node.status({ fill: 'blue', shape: 'dot', text: 'đã ping ' + msgs.length + ' thùng lúc ' + new Date(now).toLocaleTimeString() });
return [msgs];
