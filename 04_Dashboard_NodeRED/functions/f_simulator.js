// [Function] THÙNG ẢO - mô phỏng thêm thùng khi nhóm chỉ có 1 ESP32.
// Dữ liệu có "simulated": true để Dashboard ghi rõ là thùng ảo (không phải thiết bị thật).
// msg.topic = "BIN00x" (thùng) | "tick" (heartbeat định kỳ 10 s)
// msg.payload = { fill: <0..100> } | { online: true/false }
const sim = flow.get('sim') || {};
const out = [];

function publish(id) {
    const s = sim[id];
    if (!s.online) return;                       // thùng ảo "mất kết nối" thì im lặng
    out.push({
        topic: 'smartbin/' + id + '/telemetry',
        retain: true,
        payload: {
            bin_id: id,
            fill_level: s.fill,
            distance_cm: Math.round((40 - s.fill / 100 * 35) * 10) / 10,   // cùng công thức firmware
            lid_status: 'closed',
            hand_detected: false,
            warning: s.fill >= 90,
            sensor_ok: true,
            rssi: -55,
            uptime_s: 0,
            ts: Math.floor(Date.now() / 1000),
            seq: 0,
            fw: 'sim',
            simulated: true
        }
    });
}

if (msg.topic === 'tick') {
    Object.keys(sim).forEach(publish);
} else {
    const id = msg.topic;
    const s = sim[id] || { fill: 0, online: true };
    if (typeof msg.payload.fill === 'number') s.fill = Math.max(0, Math.min(100, msg.payload.fill));
    if (typeof msg.payload.online === 'boolean' && msg.payload.online !== s.online) {
        s.online = msg.payload.online;
        out.push({ topic: 'smartbin/' + id + '/availability', retain: true,
                   payload: s.online ? 'online' : 'offline' });
    }
    sim[id] = s;
    publish(id);
}
flow.set('sim', sim);
return [out];
