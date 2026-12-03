// Sinh Slide_Thuyet_Trinh_Smart_Trash_Bin.pptx   Chạy: node 07_Slide_Thuyet_Trinh/src/build_slides.js
const path = require('path');
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');
const React = require('react');
const RDS = require('react-dom/server');
const fa = require('react-icons/fa');
const { applyTheme } = require(process.env.PPTX_SKILL + '/scripts/apply_theme.js');
const SPEECH = require('./noi_dung');
const tc = require('../../05_Kiem_Thu/testcases.json');
const ROOT = path.resolve(__dirname, '..', '..');
const R = p => path.join(ROOT, p);

const THEME = { name: 'Smart Trash Bin', headFontFace: 'Cambria', bodyFontFace: 'Calibri',
  colors: { dk1: '0F172A', lt1: 'FFFFFF', dk2: '1F3A8A', lt2: 'EEF3FA', accent1: '1F3A8A', accent2: '16A34A',
    accent3: 'C62828', accent4: 'EA580C', accent5: '64748B', accent6: '0E7490', hlink: '1F3A8A', folHlink: '6D28D9' } };
const HEX = THEME.colors;

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';            // 13.33 x 7.5 in
  pres.title = 'Smart Trash Bin – Thùng rác thông minh';
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  pres.defineSlideMaster({ title: 'TITLE', background: { color: 'FFFFFF' }, objects: [
    { placeholder: { options: { name: 'title', type: 'title', x: 0.8, y: 2.2, w: 11.7, h: 1.6, fontSize: 44, bold: true, color: C.text2, valign: 'bottom', align: 'left' }, text: '' } },
    { placeholder: { options: { name: 'body', type: 'body', x: 0.8, y: 3.9, w: 11.7, h: 1.2, fontSize: 20, color: C.text1, valign: 'top' }, text: '' } }
  ] });
  pres.defineSlideMaster({ title: 'CONTENT', background: { color: 'FFFFFF' },
    slideNumber: { x: 12.4, y: 7.0, w: 0.6, h: 0.3, fontSize: 11, color: '64748B', align: 'right' },
    objects: [
      { text: { text: 'Smart Trash Bin · Đồ án IoT', options: { x: 0.6, y: 7.0, w: 6, h: 0.3, fontSize: 11, color: '64748B', isTextBox: true } } },
      { placeholder: { options: { name: 'title', type: 'title', x: 0.6, y: 0.35, w: 12.1, h: 0.85, fontSize: 36, bold: true, color: C.text2, valign: 'middle', align: 'left' }, text: '' } }
    ] });

  async function icon(Comp, color, px = 256) {
    const svg = RDS.renderToStaticMarkup(React.createElement(Comp, { color: '#' + color, size: px }));
    const buf = await sharp(Buffer.from(svg)).png().toBuffer();
    return 'image/png;base64,' + buf.toString('base64');
  }
  async function img(slide, rel, x, y, w, h, name) {
    const m = await sharp(R(rel)).metadata();
    const s = Math.min(w / m.width, h / m.height);
    const iw = m.width * s, ih = m.height * s;
    slide.addImage({ path: R(rel), x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih, objectName: name, altText: name });
  }
  const shadow = () => ({ type: 'outer', color: '94A3B8', opacity: 0.35, blur: 6, offset: 2, angle: 90 });
  function card(slide, x, y, w, h, name, fill = C.background2) {
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: 'D8E0EC', width: 0.75 }, objectName: name });
  }
  async function iconDot(slide, Comp, x, y, color, name, d = 0.7) {
    slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color }, line: { color }, objectName: name + ' nền' });
    slide.addImage({ data: await icon(Comp, 'FFFFFF'), x: x + d * 0.22, y: y + d * 0.22, w: d * 0.56, h: d * 0.56, objectName: name });
  }
  const T = (slide, text, o) => slide.addText(text, Object.assign({ isTextBox: true, color: C.text1, fontSize: 16, valign: 'top', margin: 0 }, o));
  const notes = (slide, i) => { const s = SPEECH[i]; slide.addNotes(`[${s.nguoi} – ~${s.phut} phút]\n${s.loi}\n\nChuyển tiếp: ${s.chuyen}`); };
  const add = (sec, master = 'CONTENT') => pres.addSlide({ masterName: master, sectionTitle: sec });

  // 1. Bìa
  pres.addSection({ title: 'Mở đầu' });
  let s = add('Mở đầu', 'TITLE');
  s.addText('SMART TRASH BIN', { placeholder: 'title' });
  s.addText([{ text: 'Thùng rác thông minh tự mở nắp, giám sát mức đầy và cảnh báo khi cần thu gom', options: { breakLine: true } },
             { text: 'ESP32 · MQTT · HiveMQ Cloud · Node-RED · Mô phỏng 3D', options: { color: C.accent5, fontSize: 18 } }], { placeholder: 'body' });
  await iconDot(s, fa.FaTrashAlt, 0.8, 1.0, C.accent2, 'Biểu tượng thùng rác', 0.95);
  T(s, 'Đồ án môn Internet vạn vật (IoT)  ·  Nhóm: Ngọc · Quỳnh · Thịnh  ·  GVHD: ……………', { x: 0.8, y: 6.3, w: 11.7, h: 0.4, fontSize: 16, color: C.accent5, objectName: 'Thông tin nhóm' });
  notes(s, 0);

  // 2. Bối cảnh
  pres.addSection({ title: 'Đặt vấn đề' });
  s = add('Đặt vấn đề'); s.addText('Thu gom theo lịch cố định gây lãng phí', { placeholder: 'title' });
  const probs = [[fa.FaDumpster, C.accent3, 'Tràn hoặc rỗng', 'Thùng đã đầy chưa tới lịch thu gom; thùng gần rỗng vẫn phải đi kiểm tra'],
                 [fa.FaHandPaper, C.accent4, 'Chạm tay vào nắp', 'Người dùng phải mở nắp bẩn bằng tay, mất vệ sinh'],
                 [fa.FaEyeSlash, C.accent5, 'Thiếu tổng quan', 'Nhiều thùng nhưng không biết thùng nào đầy, hỏng hay mất kết nối']];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.1;
    card(s, x, 1.7, 3.8, 4.6, 'Thẻ vấn đề ' + (i + 1));
    await iconDot(s, probs[i][0], x + 0.4, 2.1, probs[i][1], 'Biểu tượng vấn đề ' + (i + 1), 0.9);
    T(s, probs[i][2], { x: x + 0.4, y: 3.3, w: 3.0, h: 0.6, fontSize: 22, bold: true, color: C.text2, fontFace: 'Cambria' });
    T(s, probs[i][3], { x: x + 0.4, y: 4.0, w: 3.0, h: 2.0, fontSize: 16 });
  }
  notes(s, 1);

  // 3. Mục tiêu
  s = add('Đặt vấn đề'); s.addText('Năm mục tiêu của hệ thống', { placeholder: 'title' });
  const goals = [['Tự mở / đóng nắp', 'Có người ≤ 20 cm → mở; hết người 3 s → đóng'], ['Đo mức đầy, cảnh báo', '% đầy từ siêu âm; ≥ 90 % → LED + buzzer'],
    ['Truyền MQTT', 'Wi-Fi + TLS tới HiveMQ Cloud; Last Will khi mất kết nối'], ['Giám sát nhiều thùng', 'Node-RED Dashboard, cần thu gom, gửi lệnh'],
    ['Mô phỏng 3D', '3 thùng là MQTT client thật – demo khi chỉ có 1 ESP32']];
  goals.forEach((g, i) => {
    const y = 1.55 + i * 1.05;
    s.addShape(pres.shapes.OVAL, { x: 0.8, y, w: 0.75, h: 0.75, fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: 'Số ' + (i + 1) });
    T(s, String(i + 1), { x: 0.8, y, w: 0.75, h: 0.75, fontSize: 24, bold: true, color: C.background1, align: 'center', valign: 'middle', objectName: 'Số mục tiêu ' + (i + 1) });
    T(s, g[0], { x: 1.85, y: y + 0.02, w: 4.0, h: 0.7, fontSize: 22, bold: true, color: C.text2, valign: 'middle', fontFace: 'Cambria' });
    T(s, g[1], { x: 5.9, y: y + 0.02, w: 6.8, h: 0.7, fontSize: 18, valign: 'middle' });
  });
  notes(s, 2);

  // 4. Use case
  pres.addSection({ title: 'Thiết kế' });
  s = add('Thiết kế'); s.addText('Chức năng theo sơ đồ Use Case', { placeholder: 'title' });
  await img(s, '02_So_Do/H08_usecase_smartbin_nhieu_thung.png', 0.5, 1.35, 8.0, 5.5, 'Sơ đồ Use Case');
  const actors = [[fa.FaUser, C.accent2, 'Người dùng', 'Mở / đóng nắp tự động'], [fa.FaUserTie, C.accent1, 'Lao công / Quản lý', 'Cảnh báo, giám sát, cần thu gom, mất kết nối'], [fa.FaServer, C.accent6, 'MQTT Broker', 'Trung chuyển dữ liệu']];
  for (let i = 0; i < 3; i++) {
    const y = 1.6 + i * 1.75;
    card(s, 8.8, y, 4.0, 1.5, 'Thẻ tác nhân ' + (i + 1));
    await iconDot(s, actors[i][0], 9.05, y + 0.4, actors[i][1], 'Biểu tượng tác nhân ' + (i + 1));
    T(s, actors[i][2], { x: 9.95, y: y + 0.25, w: 2.7, h: 0.45, fontSize: 18, bold: true, color: C.text2 });
    T(s, actors[i][3], { x: 9.95, y: y + 0.72, w: 2.7, h: 0.65, fontSize: 14 });
  }
  notes(s, 3);

  // 5. Kiến trúc
  s = add('Thiết kế'); s.addText('Kiến trúc IoT 4 tầng', { placeholder: 'title' });
  await img(s, '02_So_Do/H01_kien_truc_iot.png', 0.4, 1.3, 12.5, 4.1, 'Sơ đồ kiến trúc');
  const layers = [['Sensing', 'ESP32 thật · Wokwi · 3 thùng 3D'], ['Network', 'Wi-Fi TLS 8883 · WSS 8884'], ['Middleware', 'HiveMQ Cloud (+ broker dự phòng)'], ['Application', 'Node-RED + Dashboard']];
  layers.forEach((l, i) => {
    const x = 0.6 + i * 3.1;
    card(s, x, 5.6, 2.9, 1.2, 'Tầng ' + l[0], C.background2);
    T(s, l[0], { x: x + 0.2, y: 5.72, w: 2.5, h: 0.4, fontSize: 18, bold: true, color: C.text2 });
    T(s, l[1], { x: x + 0.2, y: 6.15, w: 2.5, h: 0.55, fontSize: 14 });
  });
  notes(s, 4);

  // 6. Phần cứng
  s = add('Thiết kế'); s.addText('Phần cứng một thùng', { placeholder: 'title' });
  await img(s, '02_So_Do/H03_so_do_dau_noi.png', 0.4, 1.3, 7.8, 5.5, 'Sơ đồ đấu nối GPIO');
  const hw = [['HC-SR04 #1', 'Phát hiện tay ≤ 20 cm · GPIO 5/18'], ['HC-SR04 #2', 'Mức rác: 40 cm = 0 %, 5 cm = 100 % · GPIO 19/21'], ['Servo SG90', 'Nắp 0° / 90° · GPIO 13'], ['LED + Buzzer', 'Nháy / bíp khi ≥ 90 % · GPIO 27/14']];
  hw.forEach((h, i) => {
    const y = 1.45 + i * 1.3;
    card(s, 8.5, y, 4.3, 1.1, 'Linh kiện ' + h[0]);
    T(s, h[0], { x: 8.75, y: y + 0.12, w: 3.9, h: 0.4, fontSize: 18, bold: true, color: C.text2 });
    T(s, h[1], { x: 8.75, y: y + 0.55, w: 3.9, h: 0.45, fontSize: 14 });
  });
  T(s, 'Cảnh báo trễ 90 % / 80 % · đo khi nắp đóng yên 1 s · lọc trung vị 5 mẫu', { x: 8.5, y: 6.5, w: 4.3, h: 0.4, fontSize: 12, italic: true, color: C.accent5 });
  notes(s, 5);

  // 7. MQTT
  s = add('Thiết kế'); s.addText('Thiết kế MQTT: 4 topic cho mỗi thùng', { placeholder: 'title' });
  const hdr = o => ({ text: o, options: { bold: true, color: 'FFFFFF', fill: { color: HEX.dk2 } } });
  s.addTable([[hdr('Topic'), hdr('Chiều'), hdr('Nội dung'), hdr('QoS'), hdr('Retained')],
    ['smartbin/<id>/telemetry', 'Thùng → Node-RED', 'JSON: fill_level, lid_status, warning, source…', '0', 'Có'],
    ['smartbin/<id>/availability', 'Thùng → Node-RED', '"online" / "offline" (Last Will)', '1', 'Có'],
    ['smartbin/<id>/cmd', 'Node-RED → thùng', '{"cmd":"open_lid","req_id":"…"}', '1', 'Không'],
    ['smartbin/<id>/response', 'Thùng → Node-RED', '{"ok":true,"detail":"…"}', '1', 'Không']],
    { x: 0.6, y: 1.5, w: 12.1, colW: [3.2, 2.2, 4.7, 0.9, 1.1], fontSize: 15, fontFace: 'Calibri', color: HEX.dk1, border: { type: 'solid', pt: 0.75, color: 'D8E0EC' }, rowH: 0.55, objectName: 'Bảng topic MQTT' });
  const mq = [[fa.FaIdBadge, 'Mã thùng duy nhất', 'BIN001–003 (3D) · BIN_REAL_001 · BIN_WOKWI_001'], [fa.FaSync, 'Chống vòng lặp', 'Thùng chỉ nghe cmd của mình; Node-RED không gửi telemetry'], [fa.FaLock, 'Bảo mật', 'TLS · mật khẩu trong secrets.h / flows_cred.json']];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.1;
    await iconDot(s, mq[i][0], x, 4.7, C.accent1, 'Biểu tượng ' + mq[i][1]);
    T(s, mq[i][1], { x: x + 0.9, y: 4.7, w: 3.0, h: 0.4, fontSize: 18, bold: true, color: C.text2 });
    T(s, mq[i][2], { x: x + 0.9, y: 5.15, w: 3.0, h: 1.0, fontSize: 14 });
  }
  notes(s, 6);

  // 8. Node-RED
  pres.addSection({ title: 'Triển khai' });
  s = add('Triển khai'); s.addText('Node-RED: trung tâm xử lý', { placeholder: 'title' });
  await img(s, '11_Kiem_Thu_Tu_Dong/ket_qua/RT05_node_red_editor_flow_v2.jpg', 0.5, 1.35, 8.3, 5.5, 'Ảnh flow Node-RED');
  const nr = ['Nhận telemetry · availability · response', 'Xếp loại: Đầy / Mất kết nối / Lỗi cảm biến / Bình thường', 'Quá 30 s không có dữ liệu → mất kết nối', 'Gửi lệnh cho thùng đang chọn', 'Phục vụ mô phỏng 3D tại /sim3d'];
  s.addText(nr.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < nr.length - 1 } })), { x: 9.1, y: 1.5, w: 3.8, h: 4.0, fontSize: 16, color: C.text1, paraSpaceAfter: 10, valign: 'top', isTextBox: true, objectName: 'Vai trò Node-RED' });
  T(s, 'Lỗi "connecting" ban đầu: node broker còn địa chỉ mẫu your-cluster-id… → đã sửa', { x: 9.1, y: 5.7, w: 3.8, h: 1.0, fontSize: 13, italic: true, color: C.accent3 });
  notes(s, 7);

  // 9. Dashboard
  s = add('Triển khai'); s.addText('Dashboard giám sát nhiều thùng', { placeholder: 'title' });
  await img(s, '11_Kiem_Thu_Tu_Dong/ket_qua/RT02_dashboard_nhan_du_lieu_3D.jpg', 0.5, 1.35, 8.6, 5.55, 'Ảnh Dashboard');
  [['6', 'chỉ số tổng quan'], ['3', 'nguồn dữ liệu: ESP32, Wokwi, 3D'], ['1 chạm', 'Mở nắp · Đóng nắp · Ping']].forEach((k, i) => {
    const y = 1.5 + i * 1.75;
    T(s, k[0], { x: 9.5, y, w: 3.3, h: 0.9, fontSize: 48, bold: true, color: i === 0 ? C.accent3 : C.text2, fontFace: 'Cambria' });
    T(s, k[1], { x: 9.5, y: y + 0.9, w: 3.3, h: 0.5, fontSize: 15, color: C.accent5 });
  });
  notes(s, 8);

  // 10. 3D
  s = add('Triển khai'); s.addText('Mô phỏng 3D có dữ liệu MQTT thật', { placeholder: 'title' });
  await img(s, '11_Kiem_Thu_Tu_Dong/ket_qua/RT01_mo_phong_3D_tren_may_that.jpg', 0.5, 1.35, 8.6, 5.55, 'Ảnh mô phỏng 3D');
  const sim = [[fa.FaCube, 'Three.js trên trình duyệt', 'Không cài đặt, chạy từ Node-RED /sim3d'], [fa.FaNetworkWired, 'Mỗi thùng 1 MQTT client', 'Last Will riêng, logic giống firmware'], [fa.FaMousePointer, 'Nút điều khiển', 'Approach · Add Trash · Full · Offline'], [fa.FaClone, 'Digital twin', 'ESP32 / Wokwi hiện thành thùng tím']];
  for (let i = 0; i < 4; i++) {
    const y = 1.45 + i * 1.35;
    await iconDot(s, sim[i][0], 9.4, y, [C.accent2, C.accent1, C.accent4, C.accent6][i], 'Biểu tượng ' + sim[i][1], 0.65);
    T(s, sim[i][1], { x: 10.2, y: y - 0.02, w: 2.8, h: 0.4, fontSize: 16, bold: true, color: C.text2 });
    T(s, sim[i][2], { x: 10.2, y: y + 0.4, w: 2.8, h: 0.6, fontSize: 13 });
  }
  notes(s, 9);

  // 11. Luồng
  s = add('Triển khai'); s.addText('Luồng hoạt động hai chiều', { placeholder: 'title' });
  const up = ['Thùng 3D / ESP32', 'MQTT Broker', 'Node-RED', 'Dashboard'];
  const flowRow = (y, items, color, label, name) => {
    T(s, label, { x: 0.6, y: y - 0.55, w: 8, h: 0.4, fontSize: 18, bold: true, color });
    items.forEach((t, i) => {
      const x = 0.6 + i * 3.15;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 2.6, h: 1.0, rectRadius: 0.12, fill: { color: C.background2 }, line: { color, width: 1.5 }, objectName: `${name} ${i + 1}` });
      T(s, t, { x, y, w: 2.6, h: 1.0, fontSize: 16, bold: true, color: C.text2, align: 'center', valign: 'middle' });
      if (i < items.length - 1) s.addShape(pres.shapes.RIGHT_ARROW, { x: x + 2.68, y: y + 0.33, w: 0.4, h: 0.34, fill: { color }, line: { color }, objectName: `${name} mũi tên ${i + 1}` });
    });
  };
  flowRow(1.95, up, C.accent2, '① Telemetry: Add Trash → % đầy → cảnh báo → cần thu gom', 'Luồng lên');
  flowRow(4.15, ['Lao công bấm "Mở nắp"', 'Node-RED tạo cmd + req_id', 'Đúng 1 thùng mở nắp 10 s', 'Response → độ trễ (ms)'], C.accent1, '② Lệnh: Dashboard → thùng → phản hồi', 'Luồng xuống');
  T(s, 'An toàn: lệnh đóng nắp bị từ chối khi còn người trước cảm biến · Lệnh không retained', { x: 0.6, y: 5.75, w: 12, h: 0.5, fontSize: 15, italic: true, color: C.accent3 });
  notes(s, 10);

  // 12. Kiểm thử
  pres.addSection({ title: 'Kết quả' });
  s = add('Kết quả'); s.addText('Kiểm thử ở bốn cấp', { placeholder: 'title' });
  const pass = tc.filter(r => r.status.startsWith('Pass')).length, nt = tc.length - pass;
  [['56/56', 'test logic firmware (g++)'], ['39/39', 'test hàm Node-RED'], ['20/20', 'kịch bản tích hợp tự động'], ['5', 'ảnh chạy thật trên laptop nhóm']].forEach((k, i) => {
    const x = 0.6 + i * 3.1;
    card(s, x, 1.55, 2.9, 2.2, 'Thẻ số liệu ' + (i + 1));
    T(s, k[0], { x: x + 0.25, y: 1.75, w: 2.4, h: 1.0, fontSize: 48, bold: true, color: C.accent2, fontFace: 'Cambria' });
    T(s, k[1], { x: x + 0.25, y: 2.85, w: 2.4, h: 0.7, fontSize: 15, color: C.text1 });
  });
  s.addChart(pres.charts.BAR, [{ name: 'Test case', labels: ['Pass', 'Not Tested', 'Fail'], values: [pass, nt, 0] }], {
    x: 0.6, y: 4.0, w: 7.2, h: 2.85, barDir: 'bar', chartColors: [HEX.accent2, HEX.accent5, HEX.accent3], varyColors: true,
    showValue: true, dataLabelPosition: 'outEnd', dataLabelFontSize: 14, dataLabelColor: HEX.dk1, dataLabelFontFace: '+mn-lt',
    showTitle: true, title: `${tc.length} test case end-to-end`, titleFontSize: 15, titleColor: HEX.dk2, titleFontFace: '+mn-lt',
    catAxisLabelColor: HEX.dk1, catAxisLabelFontSize: 13, catAxisLabelFontFace: '+mn-lt', valAxisHidden: true,
    valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, showLegend: false, objectName: 'Biểu đồ test case' });
  T(s, 'Chưa chạy = ghi "Not Tested", không ghi đạt: ESP32 thật, Wokwi, HiveMQ Cloud, MQTTX', { x: 8.2, y: 4.4, w: 4.6, h: 1.5, fontSize: 16, color: C.text1 });
  notes(s, 11);

  // 13. Kết quả
  s = add('Kết quả'); s.addText('Chạy thật trên laptop nhóm', { placeholder: 'title' });
  await img(s, '11_Kiem_Thu_Tu_Dong/ket_qua/RT03_dashboard_gui_lenh_open_lid.jpg', 0.5, 1.4, 6.0, 4.2, 'Ảnh gửi lệnh mở nắp');
  await img(s, '11_Kiem_Thu_Tu_Dong/ket_qua/RT04_dashboard_LWT_va_ping.jpg', 6.85, 1.4, 6.0, 4.2, 'Ảnh mất kết nối và ping');
  T(s, [{ text: '32 ms', options: { bold: true, color: C.accent2, fontSize: 28 } }, { text: '  lệnh "Mở nắp" → BIN003 3D mở nắp và phản hồi', options: { fontSize: 16 } }], { x: 0.5, y: 5.8, w: 6.0, h: 0.8 });
  T(s, [{ text: 'LWT', options: { bold: true, color: C.accent3, fontSize: 28 } }, { text: '  BIN001 ngắt đột ngột → Dashboard "Mất kết nối"', options: { fontSize: 16 } }], { x: 6.85, y: 5.8, w: 6.0, h: 0.8 });
  notes(s, 12);

  // 14. Hạn chế
  s = add('Kết quả'); s.addText('Đã chạy thật và chưa kiểm thử', { placeholder: 'title' });
  const col = async (x, Ic, color, head, items, name) => {
    card(s, x, 1.5, 5.9, 5.2, name);
    await iconDot(s, Ic, x + 0.35, 1.8, color, 'Biểu tượng ' + head);
    T(s, head, { x: x + 1.25, y: 1.85, w: 4.4, h: 0.6, fontSize: 22, bold: true, color: C.text2 });
    s.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1 } })), { x: x + 0.35, y: 2.8, w: 5.3, h: 3.7, fontSize: 17, color: C.text1, paraSpaceAfter: 10, valign: 'top', isTextBox: true, objectName: head });
  };
  await col(0.6, fa.FaCheck, C.accent2, 'Đã chạy thật', ['Mô phỏng 3D ba thùng (Three.js)', 'Broker cục bộ mini_broker.js', 'Node-RED 5.0.9 + Dashboard', 'Lệnh 2 chiều, Last Will, Ping'], 'Cột đã chạy');
  await col(6.8, fa.FaHourglassHalf, C.accent5, 'Chưa kiểm thử', ['Firmware trên ESP32 thật', 'Firmware trên Wokwi', 'Kết nối HiveMQ Cloud (cần tài khoản)', 'Biên dịch bằng toolchain ESP32'], 'Cột chưa kiểm thử');
  notes(s, 13);

  // 15. Kết luận
  s = add('Kết quả'); s.addText('Kết luận và hướng phát triển', { placeholder: 'title' });
  const concl = [[fa.FaMicrochip, 'Firmware ESP32 v4', 'Mở nắp, % đầy, cảnh báo, MQTT/TLS, lệnh'], [fa.FaCube, 'Mô phỏng 3D', '3 thùng, luồng MQTT thật, digital twin'], [fa.FaChartBar, 'Node-RED Dashboard', 'Nhiều thùng, cần thu gom, 2 chiều']];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.1;
    card(s, x, 1.5, 3.8, 2.6, 'Kết quả ' + (i + 1));
    await iconDot(s, concl[i][0], x + 0.35, 1.8, C.accent1, 'Biểu tượng ' + concl[i][1]);
    T(s, concl[i][1], { x: x + 0.35, y: 2.65, w: 3.2, h: 0.5, fontSize: 20, bold: true, color: C.text2 });
    T(s, concl[i][2], { x: x + 0.35, y: 3.2, w: 3.2, h: 0.8, fontSize: 15 });
  }
  T(s, 'Hướng phát triển', { x: 0.6, y: 4.5, w: 6, h: 0.5, fontSize: 22, bold: true, color: C.text2, fontFace: 'Cambria' });
  const nx = ['Kiểm thử trên ESP32 thật, Wokwi và HiveMQ Cloud', 'Lưu lịch sử, dự đoán thời điểm đầy', 'Cảnh báo qua Telegram / Zalo', 'Pin + ngủ sâu, cảm biến ToF'];
  s.addText(nx.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < nx.length - 1 } })), { x: 0.6, y: 5.05, w: 12, h: 1.8, fontSize: 17, color: C.text1, paraSpaceAfter: 6, valign: 'top', isTextBox: true, objectName: 'Hướng phát triển' });
  notes(s, 14);

  // 16. Q&A
  s = add('Kết quả', 'TITLE');
  s.addText('Cảm ơn thầy cô và các bạn', { placeholder: 'title' });
  s.addText('Hỏi & đáp  ·  Demo trực tiếp: mô phỏng 3D → Node-RED Dashboard', { placeholder: 'body' });
  await iconDot(s, fa.FaComments, 0.8, 1.0, C.accent1, 'Biểu tượng hỏi đáp', 0.95);
  notes(s, 15);

  const out = R('07_Slide_Thuyet_Trinh/Slide_Thuyet_Trinh_Smart_Trash_Bin.pptx');
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log('wrote', out);
})().catch(e => { console.error(e); process.exit(1); });
