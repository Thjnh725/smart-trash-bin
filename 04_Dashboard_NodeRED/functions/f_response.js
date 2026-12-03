// [Function] Nhận phản hồi lệnh: smartbin/<bin_id>/response
// {"bin_id","req_id","cmd","ok","detail"} -> lưu 10 phản hồi gần nhất, tính thời gian phản hồi
const id = String(msg.topic || '').split('/')[1];
let p = msg.payload;
if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = null; } }
if (!id || !p || typeof p !== 'object') { node.warn('Bỏ qua response không hợp lệ: ' + msg.topic); return null; }
const now = Date.now();
const pending = flow.get('pendingCmds') || {};
const req = pending[p.req_id];
const latency = req ? (now - req.at) : null;
if (req) delete pending[p.req_id];
flow.set('pendingCmds', pending);
const list = flow.get('responses') || [];
list.unshift({
    bin_id: id, cmd: String(p.cmd || '?'), ok: p.ok === true, detail: String(p.detail || ''),
    latency_ms: latency, at: now
});
flow.set('responses', list.slice(0, 10));
const text = (p.ok === true ? '✅ ' : '❌ ') + id + ' ' + p.cmd + ': ' + (p.detail || '') +
    (latency !== null ? ' (' + latency + ' ms)' : '');
return [{ topic: 'render' }, { payload: text, topic: 'Phản hồi lệnh' }];
