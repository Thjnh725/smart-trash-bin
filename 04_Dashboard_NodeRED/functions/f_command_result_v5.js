// [Function] v5 - Kết quả gọi API /api/commands của Server IoT
//   202 {"req_id"} -> lệnh đã publish; ghi pendingCmds[req_id] để node "Lưu phản hồi lệnh" tính thời gian phản hồi
//   409 -> thiết bị offline / chưa xác thực; 401 -> sai DASHBOARD_PASSWORD; lỗi mạng -> server chưa chạy
const now = Date.now();
const code = msg.statusCode;
let body = msg.payload;
if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
if (code === 202 && body && typeof body.req_id === 'string') {
    const pending = flow.get('pendingCmds') || {};
    // Đo độ trễ từ lúc bấm nút (sent_at), không phải lúc server trả lời HTTP.
    pending[body.req_id] = { bin_id: msg.bin_id, cmd: msg.cmd, at: (typeof msg.sent_at === 'number') ? msg.sent_at : now };
    Object.keys(pending).forEach(function (k) { if (now - pending[k].at > 60000) delete pending[k]; });
    flow.set('pendingCmds', pending);
    node.status({ fill: 'green', shape: 'dot', text: msg.cmd + ' -> ' + msg.bin_id + ' đã gửi' });
    return { payload: '📨 Đã gửi ' + msg.cmd + ' tới ' + msg.bin_id + ', chờ thiết bị phản hồi...', topic: 'Lệnh' };
}
let reason;
if (code === 401) reason = 'sai DASHBOARD_PASSWORD (Node-RED đọc từ 13_Server_IoT/.env)';
else if (code === 409) reason = 'thiết bị đang offline hoặc chưa xác thực với server';
else if (!code) reason = 'không gọi được Server IoT - đã chạy "npm start" (hoặc "npm run local") chưa?';
else reason = 'HTTP ' + code + ((body && body.error) ? ' - ' + body.error : '');
node.status({ fill: 'red', shape: 'ring', text: msg.cmd + ' -> ' + msg.bin_id + ' lỗi' });
return { payload: '❌ ' + msg.bin_id + ' ' + msg.cmd + ': ' + reason, topic: 'Lệnh' };
