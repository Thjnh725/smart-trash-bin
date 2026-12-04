// =====================================================================
// Dashboard quản lý nhiều thùng rác (Server IoT v5)
// - Tổng quan: số thùng, online, cần thu gom, sắp đầy, mất kết nối, lỗi cảm biến, mức đầy trung bình
// - Bản đồ vị trí, lộ trình thu gom (ưu tiên thùng đầy nhất), cảnh báo gần đây của mọi thùng
// - Bảng danh sách có tìm kiếm / lọc / sắp xếp và điều khiển từng thùng
// - Chi tiết + lịch sử một thùng (biểu đồ, số đo, sự kiện, lệnh, xuất CSV)
// Dữ liệu: /api/status (2 s), /api/events (5 s), /api/history, /api/commands
// =====================================================================
const $ = (id) => document.getElementById(id);
const date = (ms) => new Date(Number(ms)).toLocaleString('vi-VN');
const clock = (ms) => new Date(Number(ms)).toLocaleTimeString('vi-VN');
const percent = (value) => value == null ? '—' : `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const commandLabel = { ping: 'Ping', open_lid: 'Mở nắp', close_lid: 'Đóng nắp' };
const historyCommandLabel = { ...commandLabel, sim_hand: 'Giả lập tay (3D)', sim_fill: 'Giả lập mức rác (3D)', sim_fault: 'Giả lập lỗi cảm biến (3D)', sim_clear: 'Hết giả lập (3D)' };
const resultLabel = { pending: 'Đang chờ', success: 'Thành công', rejected: 'Từ chối', timeout: 'Quá thời gian' };
const eventLabel = { auth_pass: 'Xác thực thành công', online: 'Kết nối lại', offline: 'Mất kết nối', full: 'Báo đầy', cleared: 'Đã thu gom / hết đầy', sensor_error: 'Lỗi cảm biến' };
const eventIcon = { online: '🟢', offline: '📴', full: '🗑️', cleared: '✅', sensor_error: '🛠️' };
const sourceLabel = { esp32: 'ESP32 thật', wokwi: 'Wokwi', sim3d: 'Mô phỏng' };
const stateLabel = { ok: 'Bình thường', soon: 'Sắp đầy', full: 'Cần thu gom', fault: 'Lỗi cảm biến', offline: 'Mất kết nối' };
const lid = (state) => ({ open: 'Mở', closed: 'Đóng' })[state] ?? '—';
const ago = (ms) => {
  if (!ms) return 'chưa có dữ liệu';
  const s = Math.max(0, Math.round((Date.now() - Number(ms)) / 1000));
  return s < 60 ? `${s} giây trước` : s < 3600 ? `${Math.floor(s / 60)} phút trước` : date(ms);
};

let latest = [];
let historyVersion = 0;
let statusBusy = false;
let liveBins = [];
let mqttUp = false;
let filter = 'all';
const initial = new Date(Date.now() - 86_400_000);
initial.setMinutes(initial.getMinutes() - initial.getTimezoneOffset());
$('from').value = initial.toISOString().slice(0, 16);

async function api(path, options) {
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw Error(data.error ?? res.statusText);
  return data;
}
function make(tag, contents, className) {
  const el = document.createElement(tag);
  if (contents !== undefined) el.textContent = contents;
  if (className) el.className = className;
  return el;
}
function table(id, rows) {
  $(id).replaceChildren(...rows.map((cells) => {
    const row = make('tr');
    row.append(...cells.map((cell) => make('td', cell)));
    return row;
  }));
}

// ---------------- Phân loại trạng thái thùng ----------------
const binTitle = (bin) => bin.station?.code ?? bin.bin_id;
const binLocation = (bin) => bin.station?.location ?? 'Chưa gán vị trí';
function binState(bin) {
  if (!bin.online) return 'offline';
  if (bin.sensor_ok === false) return 'fault';
  if (bin.warning || (bin.fill_level ?? 0) >= 90) return 'full';
  if ((bin.fill_level ?? 0) >= 70) return 'soon';
  return 'ok';
}
const matches = (bin, f) => f === 'all' || (f === 'online' ? bin.online : binState(bin) === f);

async function command(binId, cmd) {
  try {
    await api('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bin_id: binId, cmd }) });
    $('message').textContent = `Đã gửi lệnh ${commandLabel[cmd]} tới ${binId}. Kết quả xem ở "Lịch sử điều khiển".`;
    selectBin(binId);
  } catch (err) { $('message').textContent = `${binId}: ${err.message}`; }
}
function selectBin(id, scroll = false) {
  $('bin').value = id;
  $('to').value = '';
  void history();
  if (scroll) $('history-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------- Tổng quan (KPI) ----------------
function updateKpis(bins) {
  const count = (s) => bins.filter((b) => binState(b) === s).length;
  const online = bins.filter((b) => b.online).length;
  const fills = bins.filter((b) => b.online && b.sensor_ok !== false && b.fill_level != null).map((b) => b.fill_level);
  const avg = fills.length ? fills.reduce((a, b) => a + b, 0) / fills.length : null;
  $('kpi-total').textContent = bins.length;
  const sources = Object.entries(bins.reduce((acc, b) => ({ ...acc, [b.source ?? '?']: (acc[b.source ?? '?'] ?? 0) + 1 }), {}))
    .map(([s, n]) => `${n} ${sourceLabel[s] ?? s}`).join(' · ');
  $('kpi-total-sub').textContent = sources || ' ';
  $('kpi-online').textContent = `${online}/${bins.length}`;
  $('kpi-online-sub').textContent = bins.length ? `${Math.round(online * 100 / bins.length)}% thiết bị trực tuyến` : ' ';
  $('kpi-full').textContent = count('full');
  $('kpi-soon').textContent = count('soon');
  $('kpi-offline').textContent = count('offline');
  $('kpi-fault').textContent = count('fault');
  $('kpi-avg').textContent = percent(avg == null ? null : Math.round(avg));
  $('kpi-avg-bar').style.width = `${avg ?? 0}%`;
}

// ---------------- Bản đồ ----------------
const mapMarkers = new Map();
function updateMap(bins) {
  const placed = bins.filter((bin) => bin.station);
  for (const [id, marker] of mapMarkers) if (!placed.some((b) => b.bin_id === id)) { marker.remove(); mapMarkers.delete(id); }
  for (const bin of placed) {
    let marker = mapMarkers.get(bin.bin_id);
    if (!marker) {
      marker = make('button', undefined, 'map-marker');
      marker.type = 'button';
      marker.append(make('b'), make('span'));
      marker.addEventListener('click', () => selectBin(bin.bin_id, true));
      mapMarkers.set(bin.bin_id, marker);
      $('map-markers').append(marker);
    }
    const state = binState(bin);
    marker.style.left = `${bin.station.x}%`;
    marker.style.top = `${bin.station.y}%`;
    marker.dataset.state = state;
    marker.dataset.filtered = matches(bin, filter) ? '' : 'out';
    marker.firstChild.textContent = binTitle(bin);
    marker.lastChild.textContent = bin.online && bin.sensor_ok !== false ? percent(bin.fill_level) : state === 'fault' ? 'lỗi' : 'off';
    marker.title = `${binTitle(bin)} · ${binLocation(bin)} · ${bin.station.landmark} · ${stateLabel[state]}`;
    marker.setAttribute('aria-label', marker.title);
  }
}

// ---------------- Lộ trình thu gom ----------------
let collectionVersion = '';
function updateCollection(bins) {
  const due = bins.filter((b) => binState(b) === 'full' || (b.warning && !b.online))
    .sort((a, b) => (b.fill_level ?? -1) - (a.fill_level ?? -1) || binTitle(a).localeCompare(binTitle(b)));
  const soon = bins.filter((b) => binState(b) === 'soon').length;
  $('collection-count').textContent = due.length;
  $('collection-status').textContent = due.length
    ? `Đi lần lượt theo thứ tự ưu tiên (đầy nhất trước).${soon ? ` Có thêm ${soon} thùng sắp đầy.` : ''}`
    : bins.some((b) => b.online) ? `Chưa có thùng nào cần thu gom.${soon ? ` ${soon} thùng sắp đầy.` : ''}` : 'Đang chờ dữ liệu trực tiếp từ thiết bị.';
  const version = JSON.stringify(due.map((b) => [b.bin_id, b.fill_level, b.online]));
  if (version === collectionVersion) return;
  collectionVersion = version;
  $('collection').replaceChildren(...due.map((bin) => {
    const item = make('li');
    const button = make('button', undefined, 'collection-item');
    button.type = 'button';
    button.addEventListener('click', () => selectBin(bin.bin_id, true));
    button.append(make('strong', `${binTitle(bin)} · ${binLocation(bin)}`),
      make('span', `${bin.station?.landmark ?? bin.bin_id}${bin.online ? '' : ' · mất kết nối, số đo cuối'}`),
      make('span', percent(bin.fill_level), 'collection-fill'));
    item.append(button);
    return item;
  }));
}

// ---------------- Cảnh báo gần đây ----------------
async function alerts() {
  try {
    const rows = await api('/api/events?limit=12');
    $('alerts').replaceChildren(...(rows.length ? rows.map((e) => {
      const li = make('li', undefined, `alert alert-${e.kind}`);
      li.append(make('span', eventIcon[e.kind] ?? '•', 'alert-icon'),
        make('span', `${e.station?.code ?? e.bin_id} · ${eventLabel[e.kind] ?? e.kind}`, 'alert-text'),
        make('time', clock(e.at_ms), 'alert-time'));
      li.title = `${e.bin_id}${e.station ? ` · ${e.station.location}` : ''} · ${date(e.at_ms)}`;
      return li;
    }) : [make('li', 'Chưa có sự kiện.', 'muted small')]));
  } catch { /* giữ danh sách cũ khi lỗi mạng */ }
}

// ---------------- Bảng danh sách thùng ----------------
const rows = new Map();
function rowFor(bin) {
  let r = rows.get(bin.bin_id);
  if (r) return r;
  const tr = make('tr');
  const place = make('td'); const dev = make('td'); const fill = make('td'); const lidCell = make('td');
  const stateCell = make('td'); const seen = make('td'); const actions = make('td', undefined, 'row-actions');
  const bar = make('div', undefined, 'meter'); const barFill = make('i'); bar.append(barFill);
  const fillText = make('span', undefined, 'fill-text'); fill.append(fillText, bar);
  const badge = make('span', undefined, 'badge'); stateCell.append(badge);
  const buttons = Object.entries(commandLabel).map(([name, label]) => {
    const btn = make('button', label, 'small-btn');
    btn.type = 'button';
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); void command(bin.bin_id, name); });
    return btn;
  });
  const view3d = make('a', '3D', 'small-btn secondary link-3d');
  view3d.href = `/sim3d/?bin=${encodeURIComponent(bin.bin_id)}`;
  view3d.target = '_blank';
  view3d.rel = 'noopener';
  view3d.title = 'Mở mô hình 3D đồng bộ với thùng này';
  view3d.addEventListener('click', (ev) => ev.stopPropagation());
  const detail = make('button', 'Chi tiết', 'small-btn secondary');
  detail.type = 'button';
  detail.addEventListener('click', (ev) => { ev.stopPropagation(); selectBin(bin.bin_id, true); });
  actions.append(...buttons, view3d, detail);
  tr.append(place, dev, fill, lidCell, stateCell, seen, actions);
  tr.addEventListener('click', () => selectBin(bin.bin_id, true));
  r = { tr, place, dev, fillText, barFill, lidCell, badge, seen, buttons };
  rows.set(bin.bin_id, r);
  return r;
}
// Thứ tự hàng chỉ đổi khi người dùng đổi bộ lọc/sắp xếp/tìm kiếm, hoặc thêm/bớt thùng.
// Số liệu mỗi hàng vẫn cập nhật 2 s/lần nhưng hàng không nhảy chỗ (tránh bấm nhầm nút).
let orderKey = '';
let order = [];
let pointerInTable = false;
function updateFleet(bins) {
  const q = $('search').value.trim().toLowerCase();
  const sort = $('sort').value;
  const visible = bins.filter((b) => matches(b, filter) && (!q || [b.bin_id, b.station?.code, b.station?.location, b.station?.landmark, sourceLabel[b.source]]
    .some((v) => String(v ?? '').toLowerCase().includes(q))));
  // Sắp đầy trước / cập nhật: xếp lại mỗi 10 s (không xếp lại lúc chuột đang trên bảng); theo mã vị trí: cố định.
  const bucket = sort === 'code' ? 0 : Math.floor(Date.now() / 10_000);
  const key = [filter, q, sort, visible.map((b) => b.bin_id).sort().join(','), bucket].join('|');
  if (key !== orderKey && !(pointerInTable && key.split('|').slice(0, 3).join('|') === orderKey.split('|').slice(0, 3).join('|'))) {
    orderKey = key;
    order = [...visible].sort((a, b) => sort === 'code' ? binTitle(a).localeCompare(binTitle(b))
      : sort === 'seen' ? (b.last_seen ?? b.at_ms ?? 0) - (a.last_seen ?? a.at_ms ?? 0)
        : (b.fill_level ?? -1) - (a.fill_level ?? -1) || binTitle(a).localeCompare(binTitle(b))).map((b) => b.bin_id);
  }
  const rank = new Map(order.map((id, i) => [id, i]));
  visible.sort((a, b) => (rank.get(a.bin_id) ?? 1e9) - (rank.get(b.bin_id) ?? 1e9));
  for (const bin of visible) {
    const r = rowFor(bin);
    const state = binState(bin);
    r.tr.dataset.state = state;
    r.place.replaceChildren(make('strong', binTitle(bin)), make('small', `${binLocation(bin)}${bin.station ? ` · ${bin.station.landmark}` : ''}`));
    r.dev.replaceChildren(make('span', bin.bin_id, 'mono'), make('small', sourceLabel[bin.source] ?? bin.source ?? '—', `src src-${bin.source ?? 'na'}`));
    r.fillText.textContent = percent(bin.fill_level);
    r.barFill.style.width = `${Math.max(0, Math.min(100, bin.fill_level ?? 0))}%`;
    r.barFill.dataset.state = state;
    r.lidCell.textContent = lid(bin.lid_status);
    r.badge.textContent = stateLabel[state];
    r.badge.dataset.state = state;
    r.seen.textContent = ago(bin.last_seen ?? bin.at_ms);
    for (const btn of r.buttons) btn.disabled = !mqttUp || !bin.online;
  }
  const ordered = visible.map((b) => rows.get(b.bin_id).tr);
  if (!ordered.length) {
    $('fleet').replaceChildren(make('tr', undefined, 'empty'));
    $('fleet').firstChild.append(Object.assign(make('td', bins.length ? 'Không có thùng nào khớp bộ lọc.' : 'Đang chờ thiết bị xác thực và gửi heartbeat.', 'muted'), { colSpan: 7 }));
  } else if (ordered.some((tr, i) => $('fleet').children[i] !== tr) || $('fleet').children.length !== ordered.length) {
    $('fleet').replaceChildren(...ordered);
  }
  $('device-count').textContent = visible.length === bins.length ? bins.length : `${visible.length}/${bins.length}`;
}

function setFilter(next) {
  filter = next;
  for (const chip of document.querySelectorAll('.chip')) chip.classList.toggle('is-active', chip.dataset.filter === next);
  for (const kpi of document.querySelectorAll('.kpi[data-filter]')) kpi.classList.toggle('is-active', kpi.dataset.filter === next && next !== 'all');
  render();
}
function render() {
  updateKpis(liveBins);
  updateMap(liveBins);
  updateCollection(liveBins);
  updateFleet(liveBins);
}

async function status() {
  if (statusBusy) return;
  statusBusy = true;
  try {
    const [live, knownIds] = await Promise.all([api('/api/status'), api('/api/devices')]);
    mqttUp = live.mqtt;
    liveBins = live.bins;
    $('connection').textContent = `${live.mqtt ? '● MQTT đã kết nối' : '○ Đang chờ MQTT'} · ${live.storage}`;
    $('connection').dataset.ok = live.mqtt ? 'yes' : 'no';
    $('updated').textContent = `Cập nhật ${clock(Date.now())}`;
    $('park-name').textContent = live.park;
    // Nút "Mô hình 3D" mở Digital Twin của thùng thật (Wokwi / ESP32) nếu có
    const real = live.bins.find((b) => b.online && ['wokwi', 'esp32'].includes(b.source)) ?? live.bins.find((b) => ['wokwi', 'esp32'].includes(b.source));
    $('link-3d').href = real ? `/sim3d/?bin=${encodeURIComponent(real.bin_id)}` : '/sim3d/';
    $('link-3d').title = real ? `Mô hình 3D đồng bộ với ${real.bin_id}` : 'Mô hình 3D (mô phỏng cục bộ)';
    render();
    const selected = $('bin').value;
    const byId = new Map(live.bins.map((bin) => [bin.bin_id, bin]));
    const ids = [...new Set([...byId.keys(), ...knownIds])].sort((a, b) =>
      String(byId.get(a)?.station?.code ?? a).localeCompare(String(byId.get(b)?.station?.code ?? b)));
    if (Array.from($('bin').options, (o) => o.value).join(',') !== ids.join(',')) {
      $('bin').replaceChildren(...ids.map((id) => {
        const bin = byId.get(id);
        const option = make('option', bin?.station ? `${binTitle(bin)} · ${binLocation(bin)} (${id})` : id);
        option.value = id;
        return option;
      }));
      if (ids.includes(selected)) $('bin').value = selected;
    }
    if (!$('to').value || !selected) void history();
  } catch (err) { $('connection').textContent = err.message; $('connection').dataset.ok = 'no'; }
  finally { statusBusy = false; }
}

// ---------------- Chi tiết + lịch sử một thùng ----------------
function draw(rowsData) {
  const canvas = $('chart');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const points = rowsData.toReversed();
  ctx.clearRect(0, 0, width, height);
  ctx.font = '15px system-ui';
  const y = (fill) => 15 + (height - 48) * (1 - fill / 100);
  for (const pct of [0, 25, 50, 75, 100]) {
    ctx.fillStyle = '#5b6f7a';
    ctx.fillText(`${pct}%`, 0, y(pct) + 5);
    ctx.fillStyle = '#e3e9ee';
    ctx.fillRect(50, y(pct), width - 66, 1);
  }
  ctx.fillStyle = '#e8a33d';
  ctx.fillRect(50, y(90), width - 66, 2);
  ctx.fillText('Ngưỡng 90%', width - 110, y(90) - 6);
  if (!points.length) return;
  const start = Number(points[0].at_ms);
  const end = Number(points.at(-1).at_ms);
  ctx.fillStyle = '#5b6f7a';
  ctx.fillText(date(start), 50, height - 6);
  if (end !== start) ctx.fillText(date(end), width - 180, height - 6);
  ctx.strokeStyle = ctx.fillStyle = '#0f766e';
  ctx.lineWidth = 3;
  let prev;
  for (const row of points) {
    if (row.fill_level == null || !Number(row.sensor_ok)) { prev = undefined; continue; }
    const x = 50 + (width - 66) * (Number(row.at_ms) - start) / (end - start || 1);
    const py = y(row.fill_level);
    if (prev) { ctx.beginPath(); ctx.moveTo(...prev); ctx.lineTo(x, py); ctx.stroke(); }
    ctx.fillRect(x - 2, py - 2, 4, 4);
    prev = [x, py];
  }
}
async function history() {
  const id = $('bin').value;
  if (!id || !$('from').value) return;
  const version = ++historyVersion;
  const from = new Date($('from').value).getTime();
  const to = $('to').value ? new Date($('to').value).getTime() : Date.now();
  try {
    const query = new URLSearchParams({ bin_id: id, from, to });
    const { telemetry, events, commands, summary } = await api(`/api/history?${query}`);
    if (version !== historyVersion) return;
    latest = telemetry;
    $('export').disabled = !latest.length;
    const bin = liveBins.find((b) => b.bin_id === id);
    $('history-title').textContent = bin?.station ? `Chi tiết ${binTitle(bin)} · ${binLocation(bin)} (${id})` : `Chi tiết ${id}`;
    $('summary').replaceChildren(...[
      ['Trạng thái', bin ? stateLabel[binState(bin)] : '—'], ['Số mẫu', summary.samples], ['Mức đầy trung bình', percent(summary.avg_fill)],
      ['Mức đầy cao nhất', percent(summary.peak_fill)], ['Lần báo đầy', summary.full_events],
    ].map(([name, value]) => {
      const card = make('div', undefined, 'card');
      card.append(make('span', name), make('strong', value));
      return card;
    }));
    draw(telemetry);
    $('history-caption').textContent = `${telemetry.length} mẫu gần nhất (tối đa 1.000). Thống kê tính trên cả khoảng đã chọn.`;
    table('readings', telemetry.slice(0, 12).map((r) => [date(r.at_ms), percent(r.fill_level), lid(r.lid_status), Number(r.sensor_ok) ? 'OK' : 'Lỗi']));
    table('events', events.slice(0, 12).map((r) => [date(r.at_ms), eventLabel[r.kind] ?? r.kind]));
    table('commands', commands.map((r) => [date(r.at_ms), historyCommandLabel[r.cmd] ?? r.cmd, resultLabel[r.status], r.detail ?? '—']));
  } catch (err) {
    if (version !== historyVersion) return;
    latest = [];
    $('export').disabled = true;
    $('summary').replaceChildren();
    $('history-caption').textContent = err.message;
    for (const tid of ['readings', 'events', 'commands']) table(tid, []);
    draw([]);
  }
}

$('filters').addEventListener('submit', (event) => { event.preventDefault(); void history(); });
$('bin').addEventListener('change', history);
$('search').addEventListener('input', render);
$('sort').addEventListener('change', () => { orderKey = ''; render(); });
$('fleet').addEventListener('pointerenter', () => { pointerInTable = true; });
$('fleet').addEventListener('pointerleave', () => { pointerInTable = false; });
for (const el of document.querySelectorAll('[data-filter]')) el.addEventListener('click', () => setFilter(filter === el.dataset.filter && el.classList.contains('kpi') ? 'all' : el.dataset.filter));
$('export').addEventListener('click', () => {
  const csv = latest.map((r) => [new Date(Number(r.at_ms)).toISOString(), r.fill_level ?? '', r.distance_cm ?? '', r.lid_status, r.warning, r.sensor_ok, r.source].join(','));
  const url = URL.createObjectURL(new Blob([['time_utc,fill_level,distance_cm,lid_status,warning,sensor_ok,source', ...csv].join('\r\n')], { type: 'text/csv' }));
  const anchor = make('a');
  anchor.href = url;
  anchor.download = `${$('bin').value}-telemetry.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
void status();
void alerts();
setInterval(status, 2000);
setInterval(alerts, 5000);
