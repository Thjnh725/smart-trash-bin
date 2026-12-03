// [Function] Tính trạng thái từng thùng + tổng hợp cho Dashboard
// Chạy khi có dữ liệu mới và mỗi 5 s (inject) để phát hiện thùng im lặng quá lâu.
// Output 1 -> ui_template (bảng giám sát) | Output 2 -> ui_toast (thông báo)
// Output 3 -> ui_dropdown "Chọn thùng" (chỉ gửi khi danh sách thùng thay đổi)
const STALE_MS = 30000;            // > 30 s không có dữ liệu -> coi là mất kết nối
const WARN_PERCENT = 90;           // phải trùng WARN_ON_PERCENT trong firmware

const now = Date.now();
const bins = flow.get('bins') || {};
const prevStatus = flow.get('prevStatus') || {};
const notes = [];

function pad(n) { return (n < 10 ? '0' : '') + n; }
function clock(ms) {
    if (!ms) return '—';
    const d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}
function ago(ms) {
    if (!ms) return 'chưa có dữ liệu mới';
    const s = Math.max(0, Math.round((now - ms) / 1000));
    if (s < 60) return s + ' giây trước';
    if (s < 3600) return Math.floor(s / 60) + ' phút trước';
    return Math.floor(s / 3600) + ' giờ trước';
}

const list = Object.keys(bins).sort().map(function (id) {
    const b = bins[id];
    const ref = b.last_seen || b.known_since || now;
    const stale = (now - ref) > STALE_MS;
    const online = b.availability !== 'offline' && !stale;
    const full = b.warning === true ||
                 (typeof b.fill_level === 'number' && b.fill_level >= WARN_PERCENT);

    let status, statusText;
    if (!online)            { status = 'offline';      statusText = b.availability === 'offline' ? 'Mất kết nối (LWT)' : 'Mất kết nối (quá 30 s)'; }
    else if (full)          { status = 'full';         statusText = 'Đầy – cần thu gom'; }
    else if (!b.sensor_ok)  { status = 'sensor_error'; statusText = 'Lỗi cảm biến mức rác'; }
    else                    { status = 'normal';       statusText = 'Bình thường'; }

    // Thông báo khi trạng thái đổi (không báo lần đầu thấy thùng)
    const before = prevStatus[id];
    if (before && before !== status) {
        if (status === 'full')         notes.push('⚠️ ' + id + ' đã đầy ' + b.fill_level + '% – cần thu gom');
        if (status === 'offline')      notes.push('📴 ' + id + ' mất kết nối');
        if (status === 'sensor_error') notes.push('🛠 ' + id + ' lỗi cảm biến mức rác');
        if (before === 'offline' && status !== 'offline') notes.push('✅ ' + id + ' đã kết nối lại');
        if (before === 'full' && status === 'normal')     notes.push('✅ ' + id + ' đã được thu gom');
    }
    prevStatus[id] = status;

    return {
        bin_id: id,
        fill_level: b.fill_level,
        fill_text: (typeof b.fill_level === 'number') ? b.fill_level + '%' : '—',
        bar: (typeof b.fill_level === 'number') ? b.fill_level : 0,
        lid_text: b.lid_status === 'open' ? 'Mở' : (b.lid_status === 'closed' ? 'Đóng' : '—'),
        warning: full,
        online: online,
        sensor_ok: b.sensor_ok !== false,
        simulated: b.simulated === true,
        source: b.source || 'esp32',
        source_text: ({ sim3d: 'Mô phỏng 3D', wokwi: 'Wokwi', esp32: 'ESP32 thật', sim: 'Thùng ảo (flow)' })[b.source] || b.source || 'ESP32 thật',
        hand_text: b.hand_detected ? 'Có người' : '',
        status: status,
        status_text: statusText,
        rssi_text: (typeof b.rssi === 'number') ? b.rssi + ' dBm' : '—',
        last_text: clock(b.last_seen) + ' (' + ago(b.last_seen) + ')'
    };
});
flow.set('prevStatus', prevStatus);

// Ưu tiên hiển thị: đầy -> mất kết nối -> lỗi cảm biến -> bình thường; cùng nhóm thì % cao trước
const rank = { full: 0, offline: 1, sensor_error: 2, normal: 3 };
list.sort(function (a, b) {
    return (rank[a.status] - rank[b.status]) || ((b.bar || 0) - (a.bar || 0)) || (a.bin_id < b.bin_id ? -1 : 1);
});

const summary = {
    total: list.length,
    normal: list.filter(function (x) { return x.status === 'normal'; }).length,
    full: list.filter(function (x) { return x.status === 'full'; }).length,
    offline: list.filter(function (x) { return x.status === 'offline'; }).length,
    sensor_error: list.filter(function (x) { return x.status === 'sensor_error'; }).length,
    collect: list.filter(function (x) { return x.warning; }).length
};
// Cần thu gom: thùng có cảnh báo đầy (kể cả thùng đang mất kết nối nhưng lần cuối báo đầy)
const collect = list.filter(function (x) { return x.warning; });

// Phản hồi lệnh gần nhất (từ smartbin/<id>/response) để hiện trên Dashboard
const responses = (flow.get('responses') || []).slice(0, 6).map(function (r) {
    return Object.assign({}, r, { time_text: clock(r.at) });
});
const out1 = { payload: { summary: summary, bins: list, collect: collect, responses: responses, updated: clock(now) } };
const out2 = notes.length ? { payload: notes.join('<br>'), topic: 'Smart Trash Bin' } : null;

// Danh sách cho ô "Chọn thùng" - chỉ gửi khi thay đổi để không làm mất lựa chọn của người dùng
const ids = Object.keys(bins).sort();
let out3 = null;
if (ids.join(',') !== (flow.get('dropdownIds') || '')) {
    flow.set('dropdownIds', ids.join(','));
    out3 = { options: ids, payload: flow.get('selectedBin') || '' };
}
return [out1, out2, out3];
