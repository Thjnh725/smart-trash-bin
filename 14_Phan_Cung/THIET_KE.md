# Phương án lắp ráp Smart Trash Bin v5

[Sơ đồ Wokwi](../03_Firmware_ESP32/PlatformIO/diagram.json) và firmware dùng cùng GPIO.

| Thiết bị | Kết nối |
|---|---|
| HC-SR04 phát hiện tay (trên đỉnh, hướng lên) | TRIG GPIO 5, ECHO GPIO 18 qua chia áp, VCC 5 V, GND chung |
| HC-SR04 dưới nắp | TRIG GPIO 19, ECHO GPIO 21 qua chia áp, VCC 5 V, GND chung |
| Servo SG90 | Tín hiệu GPIO 13, nguồn 5 V đủ dòng tải, GND chung |
| Còi active | GPIO 14 qua driver phù hợp thông số còi |
| LED cảnh báo | GPIO 27 qua điện trở hạn dòng đến anode, cathode về GND |
| 74HC595 | DS GPIO 23 (14), SHCP GPIO 22 (11), STCP GPIO 25 (12), OE về GND (13), MR lên 3,3 V (10), VCC 3,3 V (16), GND (8) |
| Thanh 8 LED | Q0–Q7 đến tám anode qua tám điện trở 1 kΩ, cathode về GND |

Mỗi ECHO dùng 1 kΩ giữa ECHO và GPIO, 2 kΩ giữa GPIO và GND. Wokwi nối trực tiếp ECHO để mô phỏng. Bố trí tụ 100 nF sát nguồn 74HC595. Khi lắp thật, kiểm tra thông số dòng của bo, còi, servo và nguồn để chọn driver. Đi dây nguồn servo về nguồn cấp 5 V và giữ GND chung. [74HC595 trong Wokwi](https://docs.wokwi.com/parts/wokwi-74hc595)

- **Bo phụ 60 × 40 mm dự kiến.** Bố trí 74HC595 và điện trở gần đầu cắm thanh LED, hai cặp chia áp gần GPIO nhận ECHO. Tách đầu cắm nguồn/servo khỏi đầu cắm cảm biến mức rác.
- **Cơ khí.** Gắn cảm biến tay trên đỉnh thùng, trên vành cố định nhô ra trước mép nắp khoảng 2–3 cm, mắt hướng lên trên, giống thùng rác cảm ứng thương mại (người dùng vẫy tay phía trên, cách ≤ 20 cm). Không gắn lên tấm nắp vì nắp lật sẽ làm cảm biến quay theo; không gắn sau bản lề vì nắp mở 90° đứng sát chùm sóng. Đây là giả định, cần thử lại khoảng cách thật. Gắn cảm biến mức rác dưới nắp, hướng xuống đáy khi nắp đóng. Chừa vòng dây mềm gần bản lề. Gắn servo cạnh bản lề và thử góc chuyển động trước khi cố định tay đòn.
- **Vỏ điện tử.** [Mẫu OpenSCAD](hop_dien_tu.scad) có thân, nắp, tai bắt vào thành thùng, lối đi dây và bốn trụ vít cho bo phụ. Đo lại bo, giắc USB và dây trước khi in. PCB đặt gia công còn cần chốt footprint, đi dây và kiểm tra DRC.

Đo khoảng cách của thùng rỗng và mức đầy thực tế để cập nhật `LEVEL_EMPTY_CM` và `LEVEL_FULL_CM`. Để xác nhận power save, đo dòng trung bình khi nắp đóng với `WIFI_POWER_SAVE=0` và `WIFI_POWER_SAVE=1` trong cùng điều kiện. Đo thêm độ trễ mở nắp và phản hồi ping để biết tác động khi bật tiết kiệm điện.
