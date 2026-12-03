// [Function] Nhận trạng thái kết nối: smartbin/<bin_id>/availability
// "online"  : ESP32 vừa kết nối broker
// "offline" : Last Will do broker phát khi ESP32 mất kết nối đột ngột
const id = String(msg.topic || '').split('/')[1];
const v = String(msg.payload).trim().toLowerCase();
if (!id || (v !== 'online' && v !== 'offline')) {
    node.warn('Bỏ qua availability không hợp lệ: ' + msg.topic + ' = ' + msg.payload);
    return null;
}
const now = Date.now();
const bins = flow.get('bins') || {};
const b = bins[id] || { bin_id: id, known_since: now, last_seen: null };
b.availability = v;
if (v === 'online' && !msg.retain) b.last_seen = now;
bins[id] = b;
flow.set('bins', bins);
return { topic: 'render' };
