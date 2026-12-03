# Nguồn dữ liệu DUY NHẤT cho bảng test case (sinh ra .md, .xlsx, .json cho báo cáo)
# Actual Result chỉ ghi khi ĐÃ CHẠY THẬT. Chưa chạy -> "Not Tested".
import json
E2E = "E2E tự động (11_Kiem_Thu_Tu_Dong, broker cục bộ, 31/10/2026)"
RT = "Chạy thật trên laptop nhóm: Node-RED 5.0.9 + mini_broker + mô phỏng 3D, 31/10/2026"
TC = [
 ("TC01","ESP32 kết nối Wi-Fi","ESP32 thật, secrets.h đã điền Wi-Fi 2.4 GHz","Nạp firmware (env bin_real_001), mở Serial 115200","Serial in \"[WiFi] connected, IP=…\"","Not Tested – chưa có phiên chạy trên ESP32 thật","Not Tested"),
 ("TC02","ESP32 kết nối MQTT (HiveMQ, TLS 8883)","TC01 đạt; tài khoản HiveMQ cho thiết bị","Quan sát Serial sau khi có Wi-Fi","\"[MQTT] connected\"; availability = online","Not Tested","Not Tested"),
 ("TC03","MQTTX nhận telemetry","MQTTX kết nối cùng broker","Subscribe smartbin/#","Thấy telemetry JSON của các thùng","Not Tested – chưa chụp MQTTX trong lần kiểm thử này","Not Tested"),
 ("TC04","Node-RED nhận telemetry","Node-RED + broker chạy","Mở /ui sau khi thùng gửi dữ liệu","Bảng có đủ thùng, đúng % đầy",f"Đạt. {RT}: Dashboard hiện 3 thùng BIN001/002/003 (20/45/70 %) – ảnh RT02","Pass"),
 ("TC05","Dashboard hiển thị telemetry","TC04","Quan sát KPI và bảng","KPI + bảng khớp dữ liệu","Đạt – KPI Tổng 3, Bình thường 2, Đầy 1 (ảnh RT02)","Pass"),
 ("TC06","Mô phỏng 3D gửi telemetry","Trang 3D kết nối broker","Bấm Kết nối","3/3 thùng online, có gói telemetry",f"Đạt – \"3/3 thùng đã kết nối\" ({E2E} E2E-01; {RT})","Pass"),
 ("TC07","3D thay đổi trạng thái","TC06","Approach Bin, Add Trash, Simulate Full","Nắp mở/đóng, rác tăng, LED đỏ","Đạt – E2E-04..07; ảnh RT01: nắp BIN001 mở khi có người, LED BIN002 sáng","Pass"),
 ("TC08","Dashboard cập nhật khi 3D thay đổi","TC04, TC06","Bấm Approach Bin trên BIN001","Cột Nắp = Mở rồi Đóng","Đạt – Dashboard thấy \"Mở\" sau 1 551 ms (gồm 1,4 s người đi tới); đóng lại sau 8 269 ms kể từ lúc bấm (E2E-04/05)","Pass"),
 ("TC09","Mức đầy tăng","TC06","Add Trash (+10 %) trên BIN001","20 % → 30 % sau khi nắp đóng yên 1 s","Đạt – E2E-06: 30 %","Pass"),
 ("TC10","Mức đầy vượt 90 %","TC06","Simulate Full (95 %) trên BIN002","Trạng thái \"Đầy – cần thu gom\"","Đạt – E2E-07 và ảnh RT02 (95 %)","Pass"),
 ("TC11","Cảnh báo được kích hoạt","TC10","Quan sát Dashboard + 3D","warning = true, toast, LED nháy (3D)","Đạt trên mô phỏng – toast \"BIN002 đã đầy 95 %\" (E2E-09), cột Cảnh báo \"LED + buzzer BẬT\" (RT02). LED/buzzer phần cứng: Not Tested","Pass (mô phỏng)"),
 ("TC12","Nắp mở","Thùng 3D / ESP32","Người vào vùng cảm biến","lid_status = open","Đạt trên 3D (RT01, E2E-04). Servo thật: Not Tested","Pass (mô phỏng)"),
 ("TC13","Nắp đóng","TC12","Người rời đi","Đóng sau 3 s không có người","Đạt trên 3D (E2E-05). Servo thật: Not Tested","Pass (mô phỏng)"),
 ("TC14","Thùng mất kết nối","TC06","Simulate Offline (ngắt đột ngột, không gửi DISCONNECT)","Broker phát Last Will \"offline\"","Đạt – E2E-15; RT04","Pass"),
 ("TC15","Node-RED nhận availability","TC14","Quan sát Dashboard","BIN001 = \"Mất kết nối (LWT)\"","Đạt – ảnh RT04 (Node-RED thật)","Pass"),
 ("TC16","Dashboard báo mất kết nối","TC14","Quan sát KPI và toast","KPI Mất kết nối = 1, toast","Đạt – KPI = 1 (RT04), toast \"BIN001 mất kết nối\" (E2E-16)","Pass"),
 ("TC17","Ping tất cả thùng","Có thùng online","Bấm \"Ping tất cả thùng\"","Mỗi thùng online trả response pong","Đạt – E2E-14: 3/3 pong (17–21 ms); RT04: 2 thùng online trả lời (231 ms, 327 ms – tab 3D chạy nền)","Pass"),
 ("TC18","3 thùng mô phỏng hoạt động đồng thời","TC06","Để chạy > 10 s","Cả 3 thùng gửi heartbeat","Đạt – E2E-19 (seq tăng ở cả 3 thùng)","Pass"),
 ("TC19","ESP32 thật chạy cùng 3 thùng mô phỏng","ESP32 BIN_REAL_001 + trang 3D cùng broker","Bật cả hai","Dashboard có 4 thùng; 3D hiện bản sao tím của ESP32","Not Tested – cần ESP32 thật hoặc Wokwi kết nối cùng broker","Not Tested"),
 ("TC20","Dashboard xác định thùng cần thu gom","TC10","Quan sát mục \"Cần thu gom\"","Có BIN002 · 95 %","Đạt – E2E-08; ảnh RT02","Pass"),
 ("TC21","Lệnh open_lid từ Dashboard (2 chiều)","TC04","Chọn BIN003 → Mở nắp (10 s)","Nắp 3D mở, response OK","Đạt – RT03: response OK sau 32 ms; cột Nắp BIN003 = Mở","Pass"),
 ("TC22","close_lid khi còn người (an toàn)","Người đứng trước BIN003","Gửi close_lid","Từ chối, nắp vẫn mở","Đạt – E2E-13: \"co nguoi truoc cam bien - khong dong\"","Pass"),
 ("TC23","Mô phỏng 3D qua HiveMQ Cloud (WSS 8884)","Tài khoản HiveMQ","Kết nối wss://…:8884/mqtt","3/3 thùng online, Node-RED nhận","Not Tested – cần tài khoản HiveMQ của nhóm","Not Tested"),
 ("TC24","Wokwi chạy firmware v4","Project Wokwi với diagram.json","Start simulation, kéo thanh distance","Nắp mở, % đầy đổi, gửi MQTT","Not Tested","Not Tested"),
 ("TC25","Kiểm thử đơn vị logic firmware (g++)","Máy có g++","Chạy test_logic_native.cpp","Tất cả PASS","Đạt – 56/56 PASS","Pass"),
 ("TC26","Kiểm thử đơn vị Function Node-RED","Node.js","node test/test_functions.js","Tất cả PASS","Đạt – 39/39 PASS","Pass"),
]
keys=["id","muc_tieu","dieu_kien","cac_buoc","expected","actual","status"]
rows=[dict(zip(keys,r)) for r in TC]
json.dump(rows,open("testcases.json","w"),ensure_ascii=False,indent=1)
md=["| Test ID | Mục tiêu | Điều kiện | Các bước | Expected Result | Actual Result | Status |","|---|---|---|---|---|---|---|"]
md+=["| "+" | ".join(r[k].replace("|","/") for k in keys)+" |" for r in rows]
from collections import Counter
c=Counter(r["status"].split(" ")[0] for r in rows)
head=f"""# TEST PLAN & TEST CASES – SMART TRASH BIN v2

## 1. Phạm vi
- Thiết bị: firmware ESP32 v4 (logic kiểm thử bằng g++; phần cứng thật và Wokwi **chưa chạy**).
- Mô phỏng 3D (BIN001–BIN003), MQTT broker, Node-RED + Dashboard, luồng lệnh 2 chiều.

## 2. Môi trường đã dùng
| Môi trường | Thành phần | Ghi chú |
|---|---|---|
| Tự động (máy chủ phát triển) | mini_broker.js, trang 3D trong Chromium (Playwright), mã Function lấy từ flows_smartbin.json | `11_Kiem_Thu_Tu_Dong/e2e_local_test.mjs`, 20/20 PASS; không tải được Three.js (không có Internet) nên không vẽ hình 3D |
| Laptop nhóm (Windows) | Node-RED 5.0.9 + node-red-dashboard, mini_broker.js, mô phỏng 3D có Three.js | Ảnh RT01–RT05 trong `11_Kiem_Thu_Tu_Dong/ket_qua` |
| Chưa có | ESP32 thật, Wokwi, HiveMQ Cloud, MQTTX | Các test liên quan để **Not Tested** |

## 3. Tiêu chí đạt
Kết quả quan sát khớp Expected Result. Không ghi Pass cho test chưa chạy.

## 4. Tổng hợp
- Pass: {c['Pass']} (trong đó 3 test chỉ đạt trên mô phỏng, phần cứng chưa kiểm)
- Not Tested: {c['Not']}
- Fail: 0

## 5. Test cases
"""
open("Test_Plan_Test_Cases_Smart_Trash_Bin.md","w").write(head+"\n".join(md)+"\n")
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill
wb=Workbook(); ws=wb.active; ws.title="Test cases"
hdr=["Test ID","Mục tiêu","Điều kiện","Các bước","Expected Result","Actual Result","Status"]
ws.append(hdr)
for r in rows: ws.append([r[k] for k in keys])
for c_ in ws[1]: c_.font=Font(bold=True,color="FFFFFF"); c_.fill=PatternFill("solid",fgColor="1F3A8A")
for col,w in zip("ABCDEFG",[8,30,28,30,30,50,14]): ws.column_dimensions[col].width=w
for row in ws.iter_rows(min_row=2):
    for c_ in row: c_.alignment=Alignment(wrap_text=True,vertical="top")
    st=row[6].value
    row[6].fill=PatternFill("solid",fgColor="E8F5E9" if st.startswith("Pass") else "ECEFF1")
ws.freeze_panes="A2"
wb.save("Test_Plan_Test_Cases_Smart_Trash_Bin.xlsx")
print(c)
