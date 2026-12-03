// Sinh Loi_Thuyet_Trinh_Smart_Trash_Bin.docx và Kich_Ban_Demo_Smart_Trash_Bin.docx
const L = require('../../06_Bao_Cao/src/docs_lib');
const { D, P, H1n, H2, H3, B, N, center, TABLE, save, styles, numbering, page } = L;
const SPEECH = require('../../07_Slide_Thuyet_Trinh/src/noi_dung');

(async () => {
  // ===================== LỜI THUYẾT TRÌNH =====================
  const total = SPEECH.reduce((a, s) => a + s.phut, 0);
  const a = [];
  a.push(center('LỜI THUYẾT TRÌNH', { bold: true, size: 36, color: '1F3A8A' }),
    center('SMART TRASH BIN – THÙNG RÁC THÔNG MINH', { bold: true, size: 28 }),
    center(`Thời lượng nói ≈ ${Math.round(total)} phút (16 slide) + demo 5–7 phút + hỏi đáp`, { italics: true, after: 300 }));
  a.push(H2('Phân công trình bày'));
  a.push(...TABLE([['Người', 'Slide', 'Nội dung'],
    ['Ngọc', '2, 3, 4, 6, 15', 'Bối cảnh, mục tiêu, Use Case, phần cứng, kết luận'],
    ['Quỳnh', '5, 7, 8, 9, 12', 'Kiến trúc, MQTT, Node-RED, Dashboard, kiểm thử'],
    ['Thịnh', '1, 10, 11, 13, 14', 'Mở đầu, mô phỏng 3D, luồng hoạt động, kết quả, hạn chế; điều khiển demo']], [1.5, 2, 6.5]));
  a.push(H2('Mẹo khi nói'));
  a.push(B('Nói chậm, nhìn giảng viên; chỉ tay vào sơ đồ khi nói "tầng", "topic", "luồng".'));
  a.push(B('Không đọc slide: slide chỉ có từ khóa, phần giải thích nằm trong lời nói dưới đây.'));
  a.push(B('Khi nói về kết quả, luôn tách rõ "đã chạy thật" và "chưa kiểm thử".'));
  for (const s of SPEECH) {
    a.push(H2(`Slide ${s.so} – ${s.ten}`));
    a.push(P(`**Người nói:** ${s.nguoi}   ·   **Thời gian:** khoảng ${s.phut} phút`));
    a.push(P(s.loi, { indent: true }));
    if (s.chuyen) a.push(P(`**Câu chuyển tiếp:** “${s.chuyen}”`, { run: { italics: true } }));
  }
  a.push(H2('Câu hỏi giảng viên có thể hỏi và gợi ý trả lời'));
  [['Vì sao telemetry dùng QoS 0 mà lệnh dùng QoS 1?', 'Telemetry gửi lại mỗi 10 s nên mất một gói không ảnh hưởng; lệnh phải tới nơi đúng một lần đối với người dùng nên dùng QoS 1 và có response xác nhận.'],
   ['Last Will hoạt động thế nào?', 'Khi CONNECT, thiết bị đăng ký sẵn tin "offline" cho topic availability. Nếu thiết bị mất kết nối mà không gửi DISCONNECT (mất điện, mất Wi-Fi), sau khoảng 1,5 lần keepalive broker tự phát tin đó.'],
   ['Nếu broker không phát Last Will thì sao?', 'Node-RED có lớp dự phòng: quá 30 s không nhận dữ liệu từ thùng thì coi là mất kết nối.'],
   ['Mô phỏng 3D có phải chỉ là hình ảnh?', 'Không. Mỗi thùng là một MQTT client riêng, dùng cùng thuật toán với firmware; Node-RED nhận dữ liệu của nó y như ESP32. Nhóm đã chạy thật và chụp ảnh.'],
   ['Làm sao tránh vòng lặp lệnh?', 'Thiết bị chỉ subscribe cmd của chính nó, không subscribe telemetry; Node-RED chỉ publish lên cmd; lệnh không retained; phản hồi đi topic riêng.'],
   ['Vì sao đo mức rác chỉ khi nắp đóng?', 'Cảm biến gắn dưới nắp; khi nắp mở cảm biến không chiếu vào thùng nên số đo sai.'],
   ['Vì sao cảnh báo bật 90 % tắt 80 %?', 'Siêu âm dao động vài cm; nếu bật/tắt cùng một ngưỡng thì đèn và còi sẽ nhấp nháy liên tục quanh 90 %.'],
   ['Mật khẩu HiveMQ để ở đâu?', 'Firmware: secrets.h (không đưa lên Git). Node-RED: flows_cred.json được mã hóa. Mô phỏng 3D: người dùng nhập, chỉ lưu khi tích "Ghi nhớ".'],
   ['Đã chạy trên ESP32 thật chưa?', 'Chưa. Nhóm ghi rõ trong báo cáo là Not Tested; logic đã kiểm thử đơn vị 56/56 và chạy chung thuật toán trong mô phỏng 3D.']]
    .forEach(([q, r]) => { a.push(H3(q)); a.push(P(r, { indent: true })); });
  await save(new D.Document({ styles, numbering, sections: [{ properties: { page }, footers: L.footer(), children: a }] }),
    '07_Slide_Thuyet_Trinh/Loi_Thuyet_Trinh_Smart_Trash_Bin.docx');

  // ===================== KỊCH BẢN DEMO =====================
  const k = [];
  k.push(center('KỊCH BẢN DEMO', { bold: true, size: 36, color: '1F3A8A' }),
    center('SMART TRASH BIN – THÙNG RÁC THÔNG MINH', { bold: true, size: 28 }),
    center('Thời lượng 5–7 phút · Người điều khiển: Thịnh · Người giải thích: Quỳnh', { italics: true, after: 300 }));
  k.push(H2('1. Chuẩn bị trước buổi demo (30 phút trước)'));
  k.push(...TABLE([['Hạng mục', 'Chế độ A – HiveMQ Cloud (chính)', 'Chế độ B – Broker cục bộ (dự phòng)'],
    ['Broker', 'Cluster HiveMQ đang chạy; có 3 tài khoản: thiết bị, dashboard, sim3d', 'Bấm đúp 10_Cong_Cu\\chay_broker_cuc_bo.bat, để cửa sổ mở'],
    ['Node-RED', 'Flow flows_smartbin.json, đã nhập Cluster URL + tài khoản, các node "connected"', 'Flow flows_smartbin_local.json, các node "connected"'],
    ['Mô phỏng 3D', 'http://127.0.0.1:1880/sim3d · URL wss://<cluster>:8884/mqtt + tài khoản sim3d', 'http://127.0.0.1:8083/ · URL ws://127.0.0.1:8083/mqtt'],
    ['Dashboard', 'http://127.0.0.1:1880/ui', 'http://127.0.0.1:1880/ui'],
    ['MQTTX', 'Kết nối mqtts://<cluster>:8883, subscribe smartbin/#', 'Kết nối mqtt://127.0.0.1:1883, subscribe smartbin/#'],
    ['ESP32 / Wokwi', 'Nếu có: chạy BIN_REAL_001 hoặc BIN_WOKWI_001', 'Không dùng (firmware chưa hỗ trợ broker không TLS)']], [1.8, 4.1, 4.1]));
  k.push(B('**Bố cục màn hình:** cửa sổ mô phỏng 3D bên trái, Dashboard bên phải (không để 3D ở tab ẩn – trình duyệt sẽ chạy chậm tab ẩn).'));
  k.push(B('Kiểm tra máy chiếu, Internet (Three.js tải từ cdn.jsdelivr.net), tắt thông báo hệ điều hành.'));
  k.push(B('Bấm "Reset Bin" cho cả 3 thùng nếu số liệu còn từ lần chạy trước; mức ban đầu mặc định 20/45/70 % khi tải lại trang.'));

  const steps = [
    ['Mở Node-RED editor (http://127.0.0.1:1880)', 'Thấy tab SmartBin Dashboard, các node MQTT "connected"', 'Đây là trung tâm xử lý: 3 node nhận dữ liệu, hàm tính trạng thái, nhóm điều khiển, và trang mô phỏng 3D phục vụ tại /sim3d.', 'Node "connecting": kiểm tra broker (Chế độ A: Cluster URL/tài khoản; Chế độ B: cửa sổ broker còn mở) → Deploy lại.'],
    ['Mở Dashboard /ui', 'KPI hiện số thùng (0 nếu 3D chưa kết nối)', 'Dashboard đọc dữ liệu từ broker, không có dữ liệu giả.', 'Trang trắng: tải lại; kiểm tra đã cài node-red-dashboard.'],
    ['Mở MQTTX, subscribe smartbin/#', 'Danh sách tin nhắn (có tin retained)', 'MQTTX là công cụ kiểm tra độc lập: thấy đúng gói tin trên broker.', 'Bỏ qua bước này nếu MQTTX lỗi – log MQTT ở góc phải trang 3D cũng cho thấy gói tin.'],
    ['Mở mô phỏng 3D, bấm "Kết nối"', '"3/3 thùng đã kết nối"; Dashboard hiện BIN001–003 (20/45/70 %)', 'Mỗi thùng là một MQTT client riêng, gửi availability "online" và telemetry.', 'Báo "sai username/password": nhập lại; "mã 1006": sai URL/cổng (HiveMQ dùng 8884, /mqtt).'],
    ['(Nếu có) Bật ESP32 / Wokwi', 'Dashboard có thêm BIN_REAL_001/BIN_WOKWI_001; cảnh 3D hiện thùng tím', 'Thiết bị thật và mô phỏng cùng tồn tại nhờ mã thùng khác nhau.', 'Không có: nói rõ phần này chưa kiểm thử, tiếp tục với 3D.'],
    ['Chọn BIN001 → "Approach Bin"', 'Người đi tới, vòng tròn chuyển xanh lá, nắp mở', 'Logic giống firmware: có người trong vùng cảm biến thì mở nắp.', 'Không thấy hình 3D: Internet không tải được Three.js – logic vẫn chạy, chỉ vào bảng trạng thái bên trái.'],
    ['Nhìn log MQTT (góc phải) và MQTTX', 'Gói telemetry lid_status "open"', 'Dữ liệu đi lên broker ngay khi trạng thái đổi.', '—'],
    ['Nhìn Dashboard', 'Cột Nắp BIN001 = "Mở", rồi "Đóng" sau khi người đi 3 s', 'Node-RED cập nhật trong khoảng 1–2 giây.', 'Không đổi: kiểm tra Node-RED và 3D dùng cùng broker.'],
    ['BIN001: bấm "Add Trash (+10%)" 2 lần', 'Túi rác rơi vào; sau khi nắp đóng, mức 20 → 30 → 40 %', 'Cảm biến gắn dưới nắp nên chỉ đo khi nắp đóng yên 1 giây.', 'Số chưa đổi: chờ người đi ra và nắp đóng.'],
    ['Chọn BIN002 → "Simulate Full (95%)"', 'LED đỏ nháy trên thùng 3D; Dashboard "Đầy – cần thu gom", toast cảnh báo, KPI Cần thu gom = 1', 'Ngưỡng 90 %; cảnh báo tắt khi < 80 % (trễ) để không nhấp nháy.', '—'],
    ['BIN002: "Reset Bin (thu gom)"', 'Về 0 %, toast "đã được thu gom"', 'Mô phỏng lao công đã đổ rác.', '—'],
    ['Chọn BIN003 → kéo thanh mức rác lên 92 %', 'Dashboard BIN003 đầy', 'Thanh kéo tương đương thanh distance của HC-SR04 trên Wokwi.', '—'],
    ['Dashboard: chọn BIN003 → "Mở nắp (10 s)"', 'Nắp BIN003 trên 3D mở; bảng Phản hồi: OK, vài chục ms', 'Chiều ngược: lệnh có req_id, chỉ đúng thùng đó nhận, trả response.', 'Không phản hồi: thùng đang offline hoặc chưa chọn thùng.'],
    ['3D: BIN003 "Approach Bin" rồi Dashboard "Đóng nắp"', 'Phản hồi "Từ chối – có người trước cảm biến"', 'Cơ chế an toàn: không đóng nắp khi có người.', '—'],
    ['Chọn BIN001 → "Simulate Offline"', 'Thùng 3D chuyển xám; Dashboard "Mất kết nối (LWT)", toast', 'Ngắt đột ngột không gửi DISCONNECT → broker phát Last Will "offline".', 'Thường báo ngay vì socket bị đóng. Nếu chậm (mất mạng thật, broker chờ ~1,5 × keepalive) thì giải thích lớp dự phòng 30 s của Node-RED.'],
    ['Dashboard: "Ping tất cả thùng"', 'Các thùng online trả "pong"; BIN001 không trả lời', 'Kiểm tra liên lạc 2 chiều với mọi thùng.', '—'],
    ['3D: BIN001 "Reconnect"', 'Dashboard "đã kết nối lại"', 'Thiết bị tự kết nối lại và báo online.', '—'],
    ['Kết thúc: tổng kết trên Dashboard', 'KPI đúng với cảnh 3D', 'Toàn bộ luồng 3D → MQTT → Node-RED → Dashboard và chiều ngược đều hoạt động.', '—']
  ];
  k.push(H2('2. Các bước demo'));
  steps.forEach((st, i) => {
    k.push(H3(`Bước ${i + 1}. ${st[0]}`));
    k.push(...TABLE([['Kết quả mong đợi', 'Giải thích cho giảng viên', 'Nếu lỗi'], [st[1], st[2], st[3]]], [3.2, 3.6, 3.2], null, { size: 20 }));
  });
  k.push(H2('3. Phương án dự phòng'));
  k.push(N('Mất Internet: chuyển sang Chế độ B (broker cục bộ) – import flows_smartbin_local.json, mở http://127.0.0.1:8083/.'));
  k.push(N('Trình duyệt không vẽ được 3D: vẫn demo đủ bằng bảng điều khiển bên trái + Dashboard; mở ảnh RT01 trong báo cáo để minh họa hình 3D.'));
  k.push(N('Node-RED hỏng: chạy lại `node-red` trong Command Prompt; flow đã lưu sẵn.'));
  k.push(N('Hết giờ: bỏ bước 3, 5, 12, 14.'));
  await save(new D.Document({ styles, numbering, sections: [{ properties: { page }, footers: L.footer(), children: k }] }),
    '08_Kich_Ban_Demo/Kich_Ban_Demo_Smart_Trash_Bin.docx');
})().catch(e => { console.error(e); process.exit(1); });
