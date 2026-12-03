// [Function] Nhận telemetry: smartbin/<bin_id>/telemetry (payload JSON)
// Lưu trạng thái mới nhất của từng thùng vào flow context "bins".
const parts = String(msg.topic || '').split('/');
const id = parts[1];
const p = msg.payload;
if (!id || typeof p !== 'object' || p === null) {
    node.warn('Bỏ qua telemetry không hợp lệ: ' + msg.topic);
    return null;
}
const now = Date.now();
const bins = flow.get('bins') || {};
const prev = bins[id] || { known_since: now };

// Tin retained do broker gửi lại lúc Node-RED vừa kết nối: là dữ liệu CŨ,
// không được coi là bằng chứng thiết bị đang sống.
let lastSeen = prev.last_seen || null;
if (!msg.retain) lastSeen = now;
else if (!lastSeen && typeof p.ts === 'number' && p.ts > 0) lastSeen = p.ts * 1000;

bins[id] = Object.assign({}, prev, {
    bin_id: id,
    fill_level: (typeof p.fill_level === 'number') ? p.fill_level : null,
    distance_cm: (typeof p.distance_cm === 'number') ? p.distance_cm : null,
    lid_status: (p.lid_status === 'open' || p.lid_status === 'closed') ? p.lid_status : 'unknown',
    warning: p.warning === true,
    sensor_ok: p.sensor_ok !== false,
    rssi: (typeof p.rssi === 'number') ? p.rssi : null,
    seq: p.seq,
    simulated: p.simulated === true,
    // v2: nguồn dữ liệu - "esp32" (thiết bị thật) | "wokwi" | "sim3d" (mô phỏng 3D)
    source: (typeof p.source === 'string' && p.source) ? p.source : (p.simulated === true ? 'sim' : 'esp32'),
    hand_detected: p.hand_detected === true,
    fw: (typeof p.fw === 'string') ? p.fw : '',
    last_seen: lastSeen
});
// Có telemetry thật (không retained) -> thiết bị đang online
if (!msg.retain) bins[id].availability = 'online';
flow.set('bins', bins);
return { topic: 'render' };
