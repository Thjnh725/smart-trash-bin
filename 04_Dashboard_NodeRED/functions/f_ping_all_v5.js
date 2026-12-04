// [Function] v5 - Nút "Ping tất cả thùng": gửi lệnh ping qua API Server IoT cho MỌI thùng đã biết
// (server thêm mã phiên; Node-RED không publish thẳng lên topic cmd).
const bins = flow.get('bins') || {};
const base = String(env.get('SMARTBIN_API_URL') || 'http://127.0.0.1:3080').replace(/\/$/, '');
const headers = { 'Content-Type': 'application/json' };
const pass = env.get('DASHBOARD_PASSWORD');
if (pass) headers.Authorization = 'Basic ' + Buffer.from('nodered:' + pass).toString('base64');
const msgs = Object.keys(bins)
    .filter(function (id) { return bins[id].source !== 'sim'; })
    .map(function (id) {
        return { method: 'POST', url: base + '/api/commands', headers: Object.assign({}, headers),
            payload: JSON.stringify({ bin_id: id, cmd: 'ping' }), bin_id: id, cmd: 'ping', sent_at: Date.now() };
    });
if (msgs.length === 0) node.warn('Chưa có thùng nào để ping (chưa nhận telemetry từ thùng nào)');
else node.status({ fill: 'blue', shape: 'dot', text: 'đã ping ' + msgs.length + ' thùng lúc ' + new Date().toLocaleTimeString() });
return [msgs];
