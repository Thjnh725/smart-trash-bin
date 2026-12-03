const $ = (id) => document.getElementById(id);
const date = (ms) => new Date(Number(ms)).toLocaleString('vi-VN');
const percent = (value) => value == null ? '—' : `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
const commandLabel = { ping: 'Ping', open_lid: 'Mở nắp', close_lid: 'Đóng nắp' };
const resultLabel = { pending: 'Đang chờ', success: 'Thành công', rejected: 'Từ chối', timeout: 'Quá thời gian' };
const eventLabel = { auth_pass: 'Xác thực thành công', online: 'Kết nối', offline: 'Mất kết nối', full: 'Báo đầy', cleared: 'Hết báo đầy', sensor_error: 'Lỗi cảm biến' };
const lid = (state) => ({ open: 'Mở', closed: 'Đóng' })[state] ?? '—';
let latest = [];
let historyVersion = 0;
let statusBusy = false;
let collectionVersion = '';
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
async function command(binId, cmd) {
  try {
    await api('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bin_id: binId, cmd }) });
    $('bin').value = binId;
    $('to').value = '';
    $('message').textContent = `Đã gửi ${commandLabel[cmd]} đến ${binId}`;
    void history();
  } catch (err) { $('message').textContent = err.message; }
}
const liveCards = new Map();
const mapMarkers = new Map();
const binTitle = (bin) => bin.station?.code ?? bin.bin_id;
const binLocation = (bin) => bin.station?.location ?? 'Chưa gán vị trí';
const binState = (bin) => !bin.online ? 'offline' : bin.warning ? 'full' : bin.sensor_ok === false ? 'fault' : 'normal';
function selectBin(id, focus = false) {
  $('bin').value = id;
  $('to').value = '';
  void history();
  if (focus) liveCards.get(id)?.root.focus();
}

function updateCollection(bins, anyOnline) {
  $('collection-count').textContent = bins.length;
  const message = bins.length ? `${bins.length} thùng ghi nhận cần thu gom` :
    anyOnline ? 'Chưa có thùng nào báo đầy.' : 'Đang chờ dữ liệu trực tiếp từ thiết bị.';
  if ($('collection-status').textContent !== message) $('collection-status').textContent = message;
  const version = JSON.stringify(bins.map((bin) => [bin.bin_id, bin.fill_level, bin.online, bin.sensor_ok, bin.station]));
  if (collectionVersion === version) return;
  collectionVersion = version;
  $('collection').replaceChildren(...bins.map((bin) => {
    const item = make('li');
    const button = make('button', undefined, 'collection-item');
    button.type = 'button';
    button.addEventListener('click', () => selectBin(bin.bin_id, true));
    const status = !bin.online ? 'Mất kết nối · số đo cuối' : bin.sensor_ok === false ? 'Lỗi cảm biến · cảnh báo trước đó' : 'Đang báo đầy';
    button.append(make('strong', `${binTitle(bin)} · ${binLocation(bin)}`),
      make('span', `${bin.station?.landmark ?? 'Kiểm tra vị trí đã đăng ký của thiết bị'} · ${status}`),
      make('span', percent(bin.fill_level), 'collection-fill'));
    item.append(button);
    return item;
  }));
}

function updateMap(bins) {
  const placed = bins.filter((bin) => bin.station);
  $('park-map').hidden = !placed.length;
  $('map-caption').textContent = placed.length ? 'Sơ đồ minh họa. Cam: cần thu gom. Xám: mất kết nối. Chọn mã thùng để xem chi tiết.' : 'Chưa có thùng được gán vị trí trên sơ đồ.';
  for (const bin of placed) {
    let marker = mapMarkers.get(bin.bin_id);
    if (!marker) {
      marker = make('button', undefined, 'map-marker');
      marker.type = 'button';
      marker.addEventListener('click', () => selectBin(bin.bin_id, true));
      mapMarkers.set(bin.bin_id, marker);
      $('map-markers').append(marker);
    }
    marker.style.left = `${bin.station.x}%`;
    marker.style.top = `${bin.station.y}%`;
    marker.dataset.state = bin.warning ? 'full' : binState(bin);
    marker.textContent = binTitle(bin);
    marker.title = `${binLocation(bin)} · ${bin.station.landmark}`;
    marker.setAttribute('aria-label', `${binTitle(bin)}, ${binLocation(bin)}${bin.warning ? ', cần thu gom' : ''}${!bin.online ? ', mất kết nối' : ''}`);
  }
}

function updateDevice(bin, mqttUp) {
  let card = liveCards.get(bin.bin_id);
  if (!card) {
    const root = make('article', undefined, 'card');
    root.tabIndex = -1;
    const title = make('strong');
    const location = make('p', undefined, 'station-location');
    const details = make('span');
    const actions = make('div', undefined, 'actions');
    const buttons = Object.entries(commandLabel).map(([name, label]) => {
      const btn = make('button', label);
      btn.addEventListener('click', () => command(bin.bin_id, name));
      return btn;
    });
    actions.append(...buttons);
    root.append(title, location, details, actions);
    card = { root, title, location, details, buttons };
    liveCards.set(bin.bin_id, card);
  }
  card.root.dataset.state = bin.warning ? 'full' : binState(bin);
  card.title.textContent = bin.station ? `${binTitle(bin)} · ${binLocation(bin)}` : bin.bin_id;
  card.location.textContent = [bin.station && bin.bin_id, bin.station?.landmark].filter(Boolean).join(' · ');
  card.details.textContent = [bin.online ? 'Online' : 'Offline', bin.source, percent(bin.fill_level),
    `Nắp ${lid(bin.lid_status).toLowerCase()}`, bin.warning ? 'Cần thu gom' : null, bin.sensor_ok === false ? 'Lỗi cảm biến' : null].filter(Boolean).join(' · ');
  for (const btn of card.buttons) btn.disabled = !mqttUp || !bin.online;
  return card.root;
}
async function status() {
  if (statusBusy) return;
  statusBusy = true;
  try {
    const [live, knownIds] = await Promise.all([api('/api/status'), api('/api/devices')]);
    $('connection').textContent = `${live.mqtt ? 'MQTT đã kết nối' : 'Đang chờ MQTT'} · ${live.storage}`;
    $('park-name').textContent = live.park;
    $('device-count').textContent = live.bins.length;
    updateMap(live.bins);
    updateCollection(live.collection, live.bins.some((bin) => bin.online));
    const cards = live.bins.map((bin) => updateDevice(bin, live.mqtt));
    if (!cards.length) {
      if (!$('devices').firstChild || liveCards.size) $('devices').replaceChildren(make('p', 'Đang chờ thiết bị xác thực và gửi heartbeat.'));
    } else if (cards.some((card) => card.parentNode !== $('devices'))) $('devices').replaceChildren(...cards);
    const selected = $('bin').value;
    const byId = new Map(live.bins.map((bin) => [bin.bin_id, bin]));
    const ids = [...new Set([...byId.keys(), ...knownIds])];
    if (Array.from($('bin').options, (o) => o.value).join(',') !== ids.join(',')) {
      $('bin').replaceChildren(...ids.map((id) => {
        const bin = byId.get(id);
        const option = make('option', bin?.station ? `${binTitle(bin)} · ${binLocation(bin)}` : id);
        option.value = id;
        return option;
      }));
      if (ids.includes(selected)) $('bin').value = selected;
    }
    if (!$('to').value || !selected) void history();
  } catch (err) { $('connection').textContent = err.message; }
  finally { statusBusy = false; }
}
function draw(rows) {
  const canvas = $('chart');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const points = rows.toReversed();
  ctx.clearRect(0, 0, width, height);
  ctx.font = '15px system-ui';
  const y = (fill) => 15 + (height - 48) * (1 - fill / 100);
  for (const pct of [0, 25, 50, 75, 100]) {
    ctx.fillStyle = '#42645a';
    ctx.fillText(`${pct}%`, 0, y(pct) + 5);
    ctx.fillStyle = '#dce8df';
    ctx.fillRect(50, y(pct), width - 66, 1);
  }
  if (!points.length) return;
  const start = Number(points[0].at_ms);
  const end = Number(points.at(-1).at_ms);
  ctx.fillStyle = '#42645a';
  ctx.fillText(date(start), 50, height - 6);
  if (end !== start) ctx.fillText(date(end), width - 180, height - 6);
  ctx.strokeStyle = ctx.fillStyle = '#147259';
  ctx.lineWidth = 3;
  let prev;
  for (const row of points) {
    if (row.fill_level == null || !Number(row.sensor_ok)) { prev = undefined; continue; }
    const x = 50 + (width - 66) * (Number(row.at_ms) - start) / (end - start || 1);
    const py = y(row.fill_level);
    if (prev) {
      ctx.beginPath(); ctx.moveTo(...prev); ctx.lineTo(x, py); ctx.stroke();
    }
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
    $('summary').replaceChildren(...[
      ['Số mẫu', summary.samples], ['Mức đầy trung bình', percent(summary.avg_fill)], ['Mức đầy cao nhất', percent(summary.peak_fill)], ['Lần báo đầy', summary.full_events],
    ].map(([name, value]) => {
      const card = make('div', undefined, 'card');
      card.append(make('span', name), make('strong', value));
      return card;
    }));
    draw(telemetry);
    $('history-caption').textContent = `${telemetry.length} mẫu gần nhất (tối đa 1.000). Thống kê tính trên cả khoảng đã chọn.`;
    table('readings', telemetry.slice(0, 12).map((r) => [date(r.at_ms), percent(r.fill_level), lid(r.lid_status), Number(r.sensor_ok) ? 'OK' : 'Lỗi']));
    table('events', events.slice(0, 12).map((r) => [date(r.at_ms), eventLabel[r.kind] ?? r.kind]));
    table('commands', commands.map((r) => [date(r.at_ms), commandLabel[r.cmd], resultLabel[r.status], r.detail ?? '—']));
  } catch (err) {
    if (version !== historyVersion) return;
    latest = [];
    $('export').disabled = true;
    $('summary').replaceChildren();
    $('history-caption').textContent = err.message;
    for (const id of ['readings', 'events', 'commands']) table(id, []);
    draw([]);
  }
}
$('filters').addEventListener('submit', (event) => { event.preventDefault(); void history(); });
$('bin').addEventListener('change', history);
$('export').addEventListener('click', () => {
  const rows = latest.map((r) => [new Date(Number(r.at_ms)).toISOString(), r.fill_level ?? '', r.distance_cm ?? '', r.lid_status, r.warning, r.sensor_ok, r.source].join(','));
  const url = URL.createObjectURL(new Blob([['time_utc,fill_level,distance_cm,lid_status,warning,sensor_ok,source', ...rows].join('\r\n')], { type: 'text/csv' }));
  const anchor = make('a');
  anchor.href = url;
  anchor.download = `${$('bin').value}-telemetry.csv`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
void status();
setInterval(status, 2000);
