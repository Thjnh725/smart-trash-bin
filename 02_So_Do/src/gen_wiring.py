# Vẽ sơ đồ đấu nối GPIO bằng SVG (toạ độ cố định -> đường nối thẳng, dễ đọc)
W, H = 1300, 760
o = []
def t(x, y, s, size=15, w="normal", fill="#0f2747", anchor="start"):
    o.append(f'<text x="{x}" y="{y}" font-family="DejaVu Sans, Arial" font-size="{size}" font-weight="{w}" fill="{fill}" text-anchor="{anchor}">{s}</text>')
def rect(x, y, w, h, fill, stroke="#1f3a8a", rx=8):
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
def line(pts, color, wdt=3, dash=""):
    d = " ".join(f"{x},{y}" for x, y in pts)
    o.append(f'<polyline points="{d}" fill="none" stroke="{color}" stroke-width="{wdt}" {dash} stroke-linejoin="round"/>')
def dot(x, y, c): o.append(f'<circle cx="{x}" cy="{y}" r="5" fill="{c}"/>')

t(W/2, 36, "Sơ đồ đấu nối GPIO – 1 thùng (firmware v4)", 22, "bold", anchor="middle")
t(W/2, 62, "Mạch thật: chân ECHO (5 V) đi qua cầu chia áp 1 kΩ / 2 kΩ trước khi vào ESP32 · Servo nên dùng nguồn 5 V riêng, nối chung GND", 13, fill="#5b6b82", anchor="middle")

# ESP32
ex, ey, ew = 90, 110, 270
pins = [("GPIO 5", "TRIG tay", "#2e7d32"), ("GPIO 18", "ECHO tay", "#1565c0"),
        ("GPIO 19", "TRIG mức rác", "#2e7d32"), ("GPIO 21", "ECHO mức rác", "#1565c0"),
        ("GPIO 13", "PWM servo", "#ef6c00"), ("GPIO 14", "Buzzer", "#6a1b9a"),
        ("GPIO 27", "LED", "#c62828"), ("5V / VIN", "nguồn 5 V", "#d32f2f"), ("GND", "mass chung", "#000")]
row = 58
rect(ex, ey, ew, 60 + row * len(pins), "#eef3fa")
o.append(f'<rect x="{ex}" y="{ey}" width="{ew}" height="46" rx="8" fill="#1f3a8a"/>')
t(ex + ew/2, ey + 30, "ESP32 DevKit", 18, "bold", "#fff", "middle")
py = {}
for i, (p, f, c) in enumerate(pins):
    y = ey + 80 + i * row
    py[p] = y
    t(ex + 18, y + 5, p, 15, "bold")
    t(ex + 120, y + 5, f, 14, fill="#5b6b82")
    dot(ex + ew, y, c)

# Linh kiện bên phải: (tiêu đề, màu, [(nhãn chân, chân ESP32)], ghi chú)
cx, cw = 760, 430
comps = [
    ("HC-SR04 #1 – phát hiện tay (mặt trước thùng)", "#2e7d32", [("TRIG", "GPIO 5"), ("ECHO*", "GPIO 18")], "VCC → 5 V · GND → GND"),
    ("HC-SR04 #2 – đo mức rác (dưới nắp, chiếu xuống)", "#2e7d32", [("TRIG", "GPIO 19"), ("ECHO*", "GPIO 21")], "VCC → 5 V · GND → GND"),
    ("Servo SG90 – nắp thùng", "#ef6c00", [("PWM (dây cam)", "GPIO 13")], "V+ (đỏ) → 5 V · GND (nâu) → GND"),
    ("Buzzer active", "#6a1b9a", [("(+)", "GPIO 14")], "(−) → GND"),
    ("LED đỏ", "#c62828", [("Anode (+)", "GPIO 27")], "Cathode → điện trở 220 Ω → GND"),
]
lanes = [560, 590, 620, 650, 680, 710, 740]
li = 0
y0 = 100
for title, col, cpins, note in comps:
    h = 50 + 34 * len(cpins) + 30
    rect(cx, y0, cw, h, "#fff", col)
    o.append(f'<rect x="{cx}" y="{y0}" width="{cw}" height="38" rx="8" fill="{col}"/>')
    t(cx + 14, y0 + 25, title, 14, "bold", "#fff")
    for j, (lab, esp) in enumerate(cpins):
        yy = y0 + 62 + j * 34
        c = [p for p in pins if p[0] == esp][0][2]
        t(cx + 18, yy + 5, lab, 14, "bold")
        dot(cx, yy, c)
        lx = lanes[li % len(lanes)] - 140; li += 1
        line([(ex + ew, py[esp]), (lx, py[esp]), (lx, yy), (cx, yy)], c)
        t(lx + 8, min(py[esp], yy) - 6 if py[esp] != yy else yy - 6, esp, 11, fill=c)
    t(cx + 18, y0 + h - 14, note, 13, fill="#5b6b82")
    y0 += h + 18

t(ex, y0 + 6, "* ECHO: mạch thật dùng cầu chia áp (ECHO → 1 kΩ → GPIO → 2 kΩ → GND). Wokwi không cần.", 12, fill="#8a5a00")
svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{y0+30}" viewBox="0 0 {W} {y0+30}"><rect width="100%" height="100%" fill="#fff"/>' + "".join(o) + "</svg>"
open("../H03_so_do_dau_noi.svg", "w").write(svg)
