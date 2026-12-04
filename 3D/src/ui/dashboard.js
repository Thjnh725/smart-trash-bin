import { ASSUMPTIONS_LIST, GPIO_MAPPING, WIRE_LEGEND } from '../config/binConfig.js';
import { LID_STATES, MEASUREMENT_STATUS } from '../sim/binStateMachine.js';
import { MQTT_ROLES, MQTT_STATUS, buildTopics } from '../mqtt/mqttClient.js';

function formatTime(ts = Date.now()) {
  const d = new Date(ts);
  return d.toLocaleTimeString('vi-VN', { hour12: false });
}

function translateLidState(state) {
  switch (state) {
    case LID_STATES.OPEN:
      return 'Đang mở';
    case LID_STATES.OPENING:
      return 'Đang mở lên';
    case LID_STATES.CLOSING:
      return 'Đang đóng lại';
    default:
      return 'Đang đóng';
  }
}

function translateMeasurementStatus(status) {
  switch (status) {
    case MEASUREMENT_STATUS.VALID:
      return 'Chu kỳ đo hợp lệ';
    case MEASUREMENT_STATUS.WAITING_LID_STABLE:
      return 'Chờ nắp đóng ổn định ≥ 1s';
    case MEASUREMENT_STATUS.PAUSED_LID_OPEN:
      return 'Tạm dừng đo (nắp đang mở)';
    case MEASUREMENT_STATUS.SENSOR_ERROR:
      return 'Lỗi cảm biến';
    default:
      return status;
  }
}

function translateMqttStatus(status) {
  switch (status) {
    case MQTT_STATUS.CONNECTED:
      return 'Đã kết nối';
    case MQTT_STATUS.CONNECTING:
      return 'Đang kết nối...';
    case MQTT_STATUS.ERROR:
      return 'Lỗi kết nối';
    default:
      return 'Chưa kết nối';
  }
}

/**
 * Tạo và điều phối toàn bộ giao diện tiếng Việt cho Smart Trash Bin 3D.
 */
export class DashboardUI {
  constructor(rootEl, handlers) {
    this.rootEl = rootEl;
    this.handlers = handlers;
    this.logs = [];
    this.activeMode = 'local'; // 'local' | 'mqtt-sim' | 'mqtt-twin'

    this._renderLayout();
    this._bindEvents();
  }

  _renderLayout() {
    this.rootEl.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="brand">
            <h1>Smart Trash Bin 3D — Thùng rác thông minh IoT</h1>
            <span id="mode-badge" class="badge badge--local">Mô phỏng cục bộ</span>
            <span id="data-origin-badge" class="badge badge--local">Nguồn: Dữ liệu mô phỏng cục bộ</span>
          </div>
          <span class="badge badge--cad-note">
            Mô hình 3D minh họa kỹ thuật (không phải bản vẽ chế tạo CAD / file in 3D)
          </span>
        </header>

        <div class="workspace">
          <main class="viewport-area">
            <div id="canvas-host" class="canvas-host"></div>

            <div class="viewport-toolbar">
              <div class="tool-group">
                <span class="tool-group-label">Góc nhìn:</span>
                <button class="btn btn--sm is-active" data-cam="default" title="Trở về góc nhìn mặc định">Mặc định</button>
                <button class="btn btn--sm" data-cam="perspective">Phối cảnh</button>
                <button class="btn btn--sm" data-cam="front">Trước</button>
                <button class="btn btn--sm" data-cam="side">Bên</button>
                <button class="btn btn--sm" data-cam="top">Trên</button>
              </div>

              <div class="tool-group">
                <span class="tool-group-label">Thân thùng:</span>
                <button class="btn btn--sm is-active" data-body="solid">Đặc</button>
                <button class="btn btn--sm" data-body="transparent">Trong suốt</button>
                <button class="btn btn--sm" data-body="cutaway">Mặt cắt</button>
              </div>

              <div class="tool-group">
                <span class="tool-group-label">Hiển thị:</span>
                <button class="btn btn--sm" id="btn-toggle-explode">Tách linh kiện</button>
                <button class="btn btn--sm is-active" id="btn-toggle-labels">Nhãn tên</button>
                <button class="btn btn--sm is-active" id="btn-toggle-wires">Đường dây</button>
                <button class="btn btn--sm is-active" id="btn-toggle-dims">Kích thước cm</button>
              </div>
            </div>

            <div class="viewport-footer-banner">
              <div class="footer-row">
                <div class="pill-info" id="pill-sim-note">
                  Chế độ: <strong>Mô phỏng cục bộ</strong> — Chạy ngay không cần MQTT broker
                </div>
                <div class="pill-info" id="pill-measure-note">
                  Chu kỳ đo: <strong>Chu kỳ đo hợp lệ</strong>
                </div>
              </div>
              <div class="wire-legend" id="wire-legend">
                ${WIRE_LEGEND.map(
                  (w) =>
                    `<span class="wire-legend-item"><i class="wire-swatch" style="background:${w.color}"></i>${w.label}</span>`
                ).join('')}
              </div>
            </div>
          </main>

          <aside class="sidebar">
            <div class="status-grid">
              <div class="status-card status-card--wide">
                <div class="status-label">Mức đầy đo được & Thanh 8 LED (74HC595)</div>
                <div class="status-value">
                  <span id="st-fill">0%</span>
                  <span id="st-led-count" class="text-muted">0 / 8 LED</span>
                </div>
                <div class="led-strip-ui" id="st-led-bar">
                  ${Array.from({ length: 8 }, () => '<div class="led-dot-ui"></div>').join('')}
                </div>
              </div>

              <div class="status-card">
                <div class="status-label">Khoảng cách đo</div>
                <div class="status-value" id="st-distance">40.0 cm</div>
              </div>

              <div class="status-card">
                <div class="status-label">Nắp thùng (SG90)</div>
                <div class="status-value" id="st-lid">Đang đóng (0°)</div>
              </div>

              <div class="status-card">
                <div class="status-label">Phát hiện tay</div>
                <div class="status-value" id="st-hand">Không</div>
              </div>

              <div class="status-card">
                <div class="status-label">Cảnh báo (90%/80%)</div>
                <div class="status-value" id="st-alert">Bình thường</div>
              </div>

              <div class="status-card">
                <div class="status-label">Cảm biến</div>
                <div class="status-value" id="st-sensor">Bình thường</div>
              </div>

              <div class="status-card">
                <div class="status-label">MQTT</div>
                <div class="status-value" id="st-mqtt">Cục bộ</div>
              </div>
            </div>

            <div class="tabs">
              <button class="tab-btn is-active" data-tab="controls">Điều khiển</button>
              <button class="tab-btn" data-tab="config">Thông số</button>
              <button class="tab-btn" data-tab="mqtt">MQTT</button>
              <button class="tab-btn" data-tab="logs">Nhật ký & Tài liệu</button>
            </div>

            <div class="tab-body">
              <!-- TAB 1: Điều khiển -->
              <section class="tab-pane is-active" data-pane="controls">
                <div id="twin-control-note" class="notice notice--warn" style="display:none;">
                  Đang ở chế độ <strong>Digital Twin</strong>: dữ liệu trạng thái đến từ thiết bị thật (ESP32 / Wokwi).
                  Nút Mở nắp / Đóng nắp / Khôi phục sẽ gửi lệnh MQTT không retained qua <code>smartbin/&lt;id&gt;/cmd</code>.
                </div>

                <div class="section-box">
                  <h3 class="section-title">Tương tác người dùng & Rác</h3>
                  <div class="btn-grid">
                    <button class="btn btn--primary" id="btn-hand-in" data-sim-only="true">Đưa tay tới</button>
                    <button class="btn" id="btn-hand-out" data-sim-only="true">Rời tay</button>
                    <button class="btn btn--success" id="btn-add-trash" data-sim-only="true">Thêm rác (+15%)</button>
                    <button class="btn btn--warn" id="btn-fill-95" data-sim-only="true">Làm đầy 95%</button>
                    <button class="btn" id="btn-collect" data-sim-only="true" style="grid-column: span 2;">Thu gom (0%)</button>
                  </div>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Điều khiển nắp & Sự cố</h3>
                  <div class="btn-grid">
                    <button class="btn btn--primary" id="btn-open-lid">Mở nắp</button>
                    <button class="btn" id="btn-close-lid">Đóng nắp</button>
                    <button class="btn btn--danger" id="btn-sensor-err" data-sim-only="true">Lỗi cảm biến</button>
                    <button class="btn btn--warn" id="btn-conn-lost">Mất kết nối</button>
                    <button class="btn btn--success" id="btn-recover" style="grid-column: span 2;">Khôi phục</button>
                  </div>
                  <label class="checkbox-row">
                    <input type="checkbox" id="chk-buzzer-sound" />
                    Bật âm thanh còi báo động trên trình duyệt (khi ≥ 90%)
                  </label>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Chi tiết nội bộ mô phỏng</h3>
                  <div class="notice" id="internal-detail-box">
                    Mức rác thực tế trong khoang: 0% | Lọc trung vị 5 mẫu: đang sẵn sàng.
                  </div>
                </div>
              </section>

              <!-- TAB 2: Cấu hình thông số -->
              <section class="tab-pane" data-pane="config">
                <div class="notice notice--warn">
                  Kích thước thùng và giá đỡ cơ khí là <strong>giả định kỹ thuật</strong>, cho phép điều chỉnh để chuẩn bị làm mô hình vật lý. Tham số thuật toán mặc định khớp <code>03_Firmware_ESP32/config.h</code>.
                </div>

                <form id="config-form" class="section-box">
                  <h3 class="section-title">Kích thước thùng & Vị trí cảm biến (cm / độ)</h3>
                  <div class="form-grid">
                    <div class="field">
                      <label for="cfg-width">Chiều rộng thùng (cm)</label>
                      <input id="cfg-width" type="number" step="0.5" min="16" max="60" />
                    </div>
                    <div class="field">
                      <label for="cfg-depth">Chiều sâu thùng (cm)</label>
                      <input id="cfg-depth" type="number" step="0.5" min="16" max="60" />
                    </div>
                    <div class="field">
                      <label for="cfg-height">Chiều cao thùng (cm)</label>
                      <input id="cfg-height" type="number" step="0.5" min="25" max="90" />
                    </div>
                    <div class="field">
                      <label for="cfg-lid-angle">Góc mở nắp tối đa (°)</label>
                      <input id="cfg-lid-angle" type="number" step="1" min="30" max="90" />
                    </div>
                    <div class="field">
                      <label for="cfg-hand-offset">Cảm biến tay nhô trước mép thùng (cm)</label>
                      <input id="cfg-hand-offset" type="number" step="0.1" min="2" max="8" />
                    </div>
                    <div class="field">
                      <label for="cfg-fill-offset">Lệch tâm cảm biến nắp (cm)</label>
                      <input id="cfg-fill-offset" type="number" step="0.5" min="-10" max="10" />
                    </div>
                    <div class="field">
                      <label for="cfg-empty-cm">Khoảng cách rỗng (cm)</label>
                      <input id="cfg-empty-cm" type="number" step="0.5" min="10" max="120" />
                    </div>
                    <div class="field">
                      <label for="cfg-full-cm">Khoảng cách đầy (cm)</label>
                      <input id="cfg-full-cm" type="number" step="0.5" min="2" max="25" />
                    </div>
                    <div class="field">
                      <label for="cfg-hand-trigger">Ngưỡng phát hiện tay (cm)</label>
                      <input id="cfg-hand-trigger" type="number" step="1" min="5" max="45" />
                    </div>
                    <div class="field">
                      <label for="cfg-leave-ms">Trễ đóng sau rời tay (ms)</label>
                      <input id="cfg-leave-ms" type="number" step="100" min="500" max="15000" />
                    </div>
                  </div>
                  <div class="btn-grid" style="margin-top:10px;">
                    <button type="submit" class="btn btn--primary">Áp dụng cấu hình</button>
                    <button type="button" class="btn" id="btn-reset-config">Khôi phục mặc định</button>
                  </div>
                </form>
              </section>

              <!-- TAB 3: MQTT -->
              <section class="tab-pane" data-pane="mqtt">
                <div class="section-box">
                  <h3 class="section-title">Chế độ dữ liệu & Vai trò</h3>
                  <div class="field">
                    <label for="data-mode-select">Chọn nguồn dữ liệu</label>
                    <select id="data-mode-select">
                      <option value="local">Mô phỏng cục bộ (Không cần MQTT)</option>
                      <option value="mqtt-sim">MQTT — Thiết bị mô phỏng (Phát telemetry, nhận cmd)</option>
                      <option value="mqtt-twin">MQTT — Digital Twin (Nhận từ ESP32/Wokwi, chỉ gửi cmd)</option>
                    </select>
                  </div>
                  <div id="mqtt-role-hint" class="notice" style="margin-top:8px;">
                    Đang chạy <strong>Mô phỏng cục bộ</strong>. Không kết nối broker.
                  </div>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Cấu hình WebSocket Broker (ws:// / wss://)</h3>
                  <div class="btn-grid" style="margin-bottom:8px;">
                    <button type="button" class="btn btn--sm" id="btn-preset-local">Mẫu Broker cục bộ (:8083)</button>
                    <button type="button" class="btn btn--sm" id="btn-preset-cloud">Mẫu MQTT Cloud - EMQX (:8084)</button>
                  </div>
                  <div class="form-grid">
                    <div class="field field--full">
                      <label for="mqtt-url">URL WebSocket Broker</label>
                      <input id="mqtt-url" type="text" placeholder="ws://127.0.0.1:8083/mqtt hoặc wss://<deployment>.emqxsl.com:8084/mqtt" />
                    </div>
                    <div class="field">
                      <label for="mqtt-bin-id">bin_id (Không trùng ID thật khi mô phỏng)</label>
                      <input id="mqtt-bin-id" type="text" value="BIN001" />
                    </div>
                    <div class="field">
                      <label for="mqtt-user">Username (tùy chọn)</label>
                      <input id="mqtt-user" type="text" autocomplete="off" />
                    </div>
                    <div class="field field--full">
                      <label for="mqtt-pass">Password (không lưu, không hardcode)</label>
                      <input id="mqtt-pass" type="password" autocomplete="new-password" />
                    </div>
                    <div class="field field--full">
                      <label for="mqtt-app-pass">Mật khẩu thiết bị (khi dùng server IoT)</label>
                      <input id="mqtt-app-pass" type="password" autocomplete="new-password" />
                    </div>
                  </div>
                  <div class="btn-grid" style="margin-top:10px;">
                    <button class="btn btn--primary" id="btn-mqtt-connect">Kết nối MQTT</button>
                    <button class="btn btn--danger" id="btn-mqtt-disconnect">Ngắt kết nối</button>
                  </div>
                  <div class="notice" id="mqtt-info-box" style="margin-top:8px;">
                    Trạng thái: Chưa kết nối | Nhận gần nhất: — | Gửi gần nhất: —
                  </div>
                  <div class="notice notice--error" id="mqtt-error-box" style="display:none; margin-top:6px;"></div>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Hợp đồng Topic MQTT đang áp dụng</h3>
                  <div class="notice" id="mqtt-topics-box"></div>
                </div>
              </section>

              <!-- TAB 4: Nhật ký & Tài liệu -->
              <section class="tab-pane" data-pane="logs">
                <div class="section-box">
                  <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <h3 class="section-title" style="margin:0;">Nhật ký sự kiện</h3>
                    <button class="btn btn--sm" id="btn-clear-logs">Xóa nhật ký</button>
                  </div>
                  <div class="log-list" id="log-list"></div>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Ánh xạ linh kiện 3D — GPIO ESP32</h3>
                  <table class="gpio-table">
                    <thead>
                      <tr><th>Linh kiện</th><th>Chân GPIO / Nguồn đối chiếu</th></tr>
                    </thead>
                    <tbody>
                      ${GPIO_MAPPING.map(
                        (row) => `<tr><td><strong>${row.component}</strong></td><td>${row.pins}<br><span class="text-muted">(${row.source})</span></td></tr>`
                      ).join('')}
                    </tbody>
                  </table>
                </div>

                <div class="section-box">
                  <h3 class="section-title">Danh sách giả định kỹ thuật</h3>
                  <ul style="margin:0; padding-left:16px; line-height:1.45; color:var(--text-muted);">
                    ${ASSUMPTIONS_LIST.map((item) => `<li style="margin-bottom:4px;">${item}</li>`).join('')}
                  </ul>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </div>
    `;

    this.canvasHost = this.rootEl.querySelector('#canvas-host');
    this.els = {
      modeBadge: this.rootEl.querySelector('#mode-badge'),
      originBadge: this.rootEl.querySelector('#data-origin-badge'),
      pillSimNote: this.rootEl.querySelector('#pill-sim-note'),
      pillMeasureNote: this.rootEl.querySelector('#pill-measure-note'),
      wireLegend: this.rootEl.querySelector('#wire-legend'),
      twinNote: this.rootEl.querySelector('#twin-control-note'),
      stFill: this.rootEl.querySelector('#st-fill'),
      stLedCount: this.rootEl.querySelector('#st-led-count'),
      stLedBar: this.rootEl.querySelector('#st-led-bar'),
      stDistance: this.rootEl.querySelector('#st-distance'),
      stLid: this.rootEl.querySelector('#st-lid'),
      stHand: this.rootEl.querySelector('#st-hand'),
      stAlert: this.rootEl.querySelector('#st-alert'),
      stSensor: this.rootEl.querySelector('#st-sensor'),
      stMqtt: this.rootEl.querySelector('#st-mqtt'),
      internalDetail: this.rootEl.querySelector('#internal-detail-box'),
      logList: this.rootEl.querySelector('#log-list'),
      dataModeSelect: this.rootEl.querySelector('#data-mode-select'),
      mqttRoleHint: this.rootEl.querySelector('#mqtt-role-hint'),
      mqttUrl: this.rootEl.querySelector('#mqtt-url'),
      mqttBinId: this.rootEl.querySelector('#mqtt-bin-id'),
      mqttUser: this.rootEl.querySelector('#mqtt-user'),
      mqttPass: this.rootEl.querySelector('#mqtt-pass'),
      mqttAppPass: this.rootEl.querySelector('#mqtt-app-pass'),
      mqttInfoBox: this.rootEl.querySelector('#mqtt-info-box'),
      mqttErrorBox: this.rootEl.querySelector('#mqtt-error-box'),
      mqttTopicsBox: this.rootEl.querySelector('#mqtt-topics-box'),
    };
  }

  _bindEvents() {
    // Tabs
    this.rootEl.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        this.rootEl.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.rootEl.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('is-active', p.dataset.pane === target));
      });
    });

    // Camera presets
    this.rootEl.querySelectorAll('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rootEl.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.handlers.onCameraPreset(btn.dataset.cam);
      });
    });

    // Body mode
    this.rootEl.querySelectorAll('[data-body]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rootEl.querySelectorAll('[data-body]').forEach((b) => b.classList.toggle('is-active', b === btn));
        this.handlers.onBodyMode(btn.dataset.body);
      });
    });

    // Visual toggles
    const bindToggle = (id, initial, cb) => {
      let state = initial;
      const btn = this.rootEl.querySelector(id);
      btn.addEventListener('click', () => {
        state = !state;
        btn.classList.toggle('is-active', state);
        cb(state);
      });
    };
    bindToggle('#btn-toggle-explode', false, (v) => this.handlers.onToggleExplode(v));
    bindToggle('#btn-toggle-labels', true, (v) => this.handlers.onToggleLabels(v));
    bindToggle('#btn-toggle-wires', true, (v) => {
      this.els.wireLegend.style.display = v ? 'flex' : 'none';
      this.handlers.onToggleWires(v);
    });
    bindToggle('#btn-toggle-dims', true, (v) => this.handlers.onToggleDimensions(v));

    // Action buttons
    this.rootEl.querySelector('#btn-hand-in').addEventListener('click', () => this.handlers.onAction('approachHand'));
    this.rootEl.querySelector('#btn-hand-out').addEventListener('click', () => this.handlers.onAction('leaveHand'));
    this.rootEl.querySelector('#btn-add-trash').addEventListener('click', () => this.handlers.onAction('addTrash'));
    this.rootEl.querySelector('#btn-fill-95').addEventListener('click', () => this.handlers.onAction('fillTo95'));
    this.rootEl.querySelector('#btn-collect').addEventListener('click', () => this.handlers.onAction('collectTrash'));
    this.rootEl.querySelector('#btn-open-lid').addEventListener('click', () => this.handlers.onAction('openLid'));
    this.rootEl.querySelector('#btn-close-lid').addEventListener('click', () => this.handlers.onAction('closeLid'));
    this.rootEl.querySelector('#btn-sensor-err').addEventListener('click', () => this.handlers.onAction('sensorError'));
    this.rootEl.querySelector('#btn-conn-lost').addEventListener('click', () => this.handlers.onAction('connectionLost'));
    this.rootEl.querySelector('#btn-recover').addEventListener('click', () => this.handlers.onAction('recover'));

    this.rootEl.querySelector('#chk-buzzer-sound').addEventListener('change', (e) => {
      this.handlers.onToggleSound?.(e.target.checked);
    });

    // Config form
    this.rootEl.querySelector('#config-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.handlers.onApplyConfig({
        widthCm: Number(this.rootEl.querySelector('#cfg-width').value),
        depthCm: Number(this.rootEl.querySelector('#cfg-depth').value),
        heightCm: Number(this.rootEl.querySelector('#cfg-height').value),
        lidMaxAngleDeg: Number(this.rootEl.querySelector('#cfg-lid-angle').value),
        handSensorFrontOffsetCm: Number(this.rootEl.querySelector('#cfg-hand-offset').value),
        fillSensorForwardOffsetCm: Number(this.rootEl.querySelector('#cfg-fill-offset').value),
        emptyDistanceCm: Number(this.rootEl.querySelector('#cfg-empty-cm').value),
        fullDistanceCm: Number(this.rootEl.querySelector('#cfg-full-cm').value),
        handTriggerCm: Number(this.rootEl.querySelector('#cfg-hand-trigger').value),
        handLeaveTimeoutMs: Number(this.rootEl.querySelector('#cfg-leave-ms').value),
      });
    });

    this.rootEl.querySelector('#btn-reset-config').addEventListener('click', () => this.handlers.onResetConfig());

    // Data mode & MQTT presets
    this.rootEl.querySelector('#btn-preset-local').addEventListener('click', () => {
      this.els.mqttUrl.value = 'ws://127.0.0.1:8083/mqtt';
    });
    this.rootEl.querySelector('#btn-preset-cloud').addEventListener('click', () => {
      this.els.mqttUrl.value = 'wss://<deployment>.ala.<vung>.emqxsl.com:8084/mqtt'; // EMQX Serverless: WSS 8084, đường dẫn /mqtt
    });

    this.els.dataModeSelect.addEventListener('change', () => {
      this.setDataMode(this.els.dataModeSelect.value);
      this.handlers.onDataModeChange(this.els.dataModeSelect.value);
    });

    this.els.mqttBinId.addEventListener('input', () => this._refreshTopicsBox());
    this._refreshTopicsBox();

    this.rootEl.querySelector('#btn-mqtt-connect').addEventListener('click', () => {
      this.handlers.onMqttConnect(this.getMqttFormValues());
    });

    this.rootEl.querySelector('#btn-mqtt-disconnect').addEventListener('click', () => {
      this.handlers.onMqttDisconnect();
    });

    this.rootEl.querySelector('#btn-clear-logs').addEventListener('click', () => {
      this.logs = [];
      this.els.logList.innerHTML = '';
    });
  }

  getMqttFormValues() {
    return {
      url: this.els.mqttUrl.value.trim(),
      username: this.els.mqttUser.value.trim(),
      password: this.els.mqttPass.value,
      appPassword: this.els.mqttAppPass.value,
      binId: this.els.mqttBinId.value.trim(),
      role: this.activeMode === 'mqtt-twin' ? MQTT_ROLES.TWIN : MQTT_ROLES.SIMULATED,
    };
  }

  setConfigInputs(config) {
    this.rootEl.querySelector('#cfg-width').value = config.widthCm;
    this.rootEl.querySelector('#cfg-depth').value = config.depthCm;
    this.rootEl.querySelector('#cfg-height').value = config.heightCm;
    this.rootEl.querySelector('#cfg-lid-angle').value = config.lidMaxAngleDeg;
    this.rootEl.querySelector('#cfg-hand-offset').value = config.handSensorFrontOffsetCm;
    this.rootEl.querySelector('#cfg-fill-offset').value = config.fillSensorForwardOffsetCm;
    this.rootEl.querySelector('#cfg-empty-cm').value = config.emptyDistanceCm;
    this.rootEl.querySelector('#cfg-full-cm').value = config.fullDistanceCm;
    this.rootEl.querySelector('#cfg-hand-trigger').value = config.handTriggerCm;
    this.rootEl.querySelector('#cfg-leave-ms').value = config.handLeaveTimeoutMs;
  }

  setDataMode(mode) {
    this.activeMode = mode;
    this.els.dataModeSelect.value = mode;
    const isTwin = mode === 'mqtt-twin';
    const isLocal = mode === 'local';

    this.els.twinNote.style.display = isTwin ? 'block' : 'none';
    this.rootEl.querySelectorAll('[data-sim-only="true"]').forEach((btn) => {
      btn.disabled = isTwin;
    });

    if (isLocal) {
      this.els.modeBadge.className = 'badge badge--local';
      this.els.modeBadge.textContent = 'Mô phỏng cục bộ';
      this.els.originBadge.className = 'badge badge--local';
      this.els.originBadge.textContent = 'Nguồn: Dữ liệu mô phỏng cục bộ';
      this.els.pillSimNote.innerHTML = 'Chế độ: <strong>Mô phỏng cục bộ</strong> — Chạy ngay không cần MQTT broker';
      this.els.mqttRoleHint.innerHTML = 'Đang chạy <strong>Mô phỏng cục bộ</strong>. Không kết nối broker.';
    } else if (isTwin) {
      this.els.modeBadge.className = 'badge badge--twin';
      this.els.modeBadge.textContent = 'MQTT — Digital Twin';
      this.els.originBadge.className = 'badge badge--twin';
      this.els.originBadge.textContent = 'Nguồn: Thiết bị thật (ESP32 / Wokwi)';
      this.els.pillSimNote.innerHTML =
        'Chế độ: <strong>Digital Twin</strong> — Chỉ nhận telemetry từ thiết bị thật và gửi cmd (không phát telemetry giả)';
      this.els.mqttRoleHint.innerHTML =
        'Vai trò <strong>Digital Twin</strong>: theo dõi thiết bị thật (<code>BIN_WOKWI_001</code> hoặc <code>BIN_REAL_001</code>), KHÔNG phát telemetry/availability thay thiết bị thật.';
      if (this.els.mqttBinId.value === 'BIN001' || this.els.mqttBinId.value === 'bin-sim-01') {
        this.els.mqttBinId.value = 'BIN_WOKWI_001';
      }
    } else {
      this.els.modeBadge.className = 'badge badge--sim-mqtt';
      this.els.modeBadge.textContent = 'MQTT — Thiết bị mô phỏng';
      this.els.originBadge.className = 'badge badge--sim-mqtt';
      this.els.originBadge.textContent = 'Nguồn: Dữ liệu mô phỏng (3D Sim)';
      this.els.pillSimNote.innerHTML =
        'Chế độ: <strong>Thiết bị mô phỏng MQTT</strong> — Phát telemetry, nhận cmd, trả response';
      this.els.mqttRoleHint.innerHTML =
        'Vai trò <strong>Thiết bị mô phỏng</strong>: dùng mã thùng mô phỏng (vd <code>BIN001</code>..<code>BIN003</code>), không dùng trùng <code>BIN_REAL_001</code> hay <code>BIN_WOKWI_001</code>.';
      if (this.els.mqttBinId.value === 'BIN_WOKWI_001' || this.els.mqttBinId.value === 'BIN_REAL_001') {
        this.els.mqttBinId.value = 'BIN001';
      }
    }
    this._refreshTopicsBox();
  }

  _refreshTopicsBox() {
    const t = buildTopics(this.els.mqttBinId.value || 'BIN001');
    this.els.mqttTopicsBox.innerHTML = `
      <div>• Telemetry (retained): <code>${t.telemetry}</code></div>
      <div>• Availability (LWT, retained): <code>${t.availability}</code></div>
      <div>• Command (non-retained): <code>${t.cmd}</code></div>
      <div>• Response (non-retained): <code>${t.response}</code></div>
    `;
  }

  updateStatus(snapshot, mqttState) {
    // Mức đầy & thanh 8 LED (Q0..Q5 xanh lá, Q6..Q7 đỏ; lỗi cảm biến -> nhấp nháy)
    if (snapshot.sensorError) {
      this.els.stFill.textContent = 'Lỗi cảm biến';
      this.els.stFill.className = 'text-err';
      this.els.stDistance.textContent = '-- cm';
      this.els.stLedCount.textContent = 'Lỗi (8 LED nháy)';
    } else {
      const staleNote =
        snapshot.measurementStatus !== MEASUREMENT_STATUS.VALID ? ' (giữ số đo cũ)' : '';
      this.els.stFill.textContent = `${snapshot.measuredFillPct}%${staleNote}`;
      this.els.stFill.className =
        snapshot.alertActive ? 'text-err' : snapshot.measuredFillPct >= 70 ? 'text-warn' : 'text-ok';
      this.els.stDistance.textContent =
        snapshot.measuredDistanceCm !== null ? `${snapshot.measuredDistanceCm.toFixed(1)} cm` : '-- cm';
      this.els.stLedCount.textContent = `${snapshot.ledCount} / 8 LED`;
    }

    const blinkOn = Math.floor(Date.now() / 250) % 2 === 0;
    const dots = this.els.stLedBar.children;
    for (let i = 0; i < 8; i++) {
      const dot = dots[i];
      dot.className = 'led-dot-ui';
      if (snapshot.sensorError) {
        if (blinkOn) dot.classList.add('is-err-blink');
      } else if (i < snapshot.ledCount) {
        dot.classList.add(i >= 6 ? 'is-on-red' : 'is-on-green');
      }
    }

    this.els.stLid.textContent = `${translateLidState(snapshot.lidState)} (${snapshot.lidAngleDeg.toFixed(0)}°)`;

    if (snapshot.handDetected) {
      const countdown =
        snapshot.handLeaveRemainingMs > 0 ? ` (đóng sau ${(snapshot.handLeaveRemainingMs / 1000).toFixed(1)}s)` : '';
      this.els.stHand.innerHTML = `<span class="text-ok">Có (${snapshot.handDistanceCm.toFixed(0)} cm)${countdown}</span>`;
    } else {
      this.els.stHand.innerHTML = '<span class="text-muted">Không</span>';
    }

    if (snapshot.alertActive && !snapshot.sensorError) {
      if (snapshot.measurementStatus !== MEASUREMENT_STATUS.VALID && snapshot.physicalFillPct < 80) {
        this.els.stAlert.innerHTML = '<span class="text-warn">CẢNH BÁO (chờ đóng nắp ≥1s để đo lại)</span>';
      } else {
        this.els.stAlert.innerHTML = '<span class="text-err">CẢNH BÁO ĐẦY</span>';
      }
    } else {
      this.els.stAlert.innerHTML = '<span class="text-ok">Bình thường</span>';
    }

    this.els.stSensor.innerHTML = snapshot.sensorError
      ? '<span class="text-err">Lỗi cảm biến mức rác</span>'
      : '<span class="text-ok">Hoạt động tốt</span>';

    const measureLabel = translateMeasurementStatus(snapshot.measurementStatus);
    this.els.pillMeasureNote.innerHTML = `Chu kỳ đo: <strong>${measureLabel}</strong>`;

    if (this.activeMode === 'mqtt-twin') {
      this.els.internalDetail.textContent = `Digital Twin đang hiển thị dữ liệu từ thiết bị "${mqttState.binId || '—'}" | ${measureLabel}`;
    } else {
      const syncHint =
        !snapshot.sensorError &&
        snapshot.lidState !== LID_STATES.CLOSED &&
        Math.abs(snapshot.physicalFillPct - (snapshot.measuredFillPct ?? 0)) >= 1
          ? ' — Đóng nắp & chờ ≥1s để cảm biến đo lại'
          : '';
      this.els.internalDetail.textContent = `Mức rác thực tế trong khoang: ${snapshot.physicalFillPct.toFixed(
        0
      )}% | ${measureLabel}${syncHint}`;
    }

    // MQTT status
    if (this.activeMode === 'local') {
      this.els.stMqtt.innerHTML = snapshot.connectionLost
        ? '<span class="text-warn">Mất kết nối (giả lập)</span>'
        : '<span class="text-muted">Cục bộ</span>';
    } else {
      const text = translateMqttStatus(mqttState.status);
      const cls =
        mqttState.status === MQTT_STATUS.CONNECTED
          ? 'text-ok'
          : mqttState.status === MQTT_STATUS.ERROR
            ? 'text-err'
            : mqttState.status === MQTT_STATUS.CONNECTING
              ? 'text-warn'
              : 'text-muted';
      this.els.stMqtt.innerHTML = `<span class="${cls}">${text}</span>`;
    }

    const rxText = mqttState.lastRxAt ? formatTime(mqttState.lastRxAt) : '—';
    const txText = mqttState.lastTxAt ? formatTime(mqttState.lastTxAt) : '—';
    const availText = this.activeMode === 'mqtt-twin' ? ` | Thiết bị: ${mqttState.deviceAvailability}` : '';
    this.els.mqttInfoBox.textContent = `Trạng thái: ${translateMqttStatus(mqttState.status)} | Nhận gần nhất: ${rxText} | Gửi gần nhất: ${txText}${availText}`;

    if (mqttState.lastError) {
      this.els.mqttErrorBox.style.display = 'block';
      this.els.mqttErrorBox.textContent = `Lỗi MQTT: ${mqttState.lastError}`;
    } else {
      this.els.mqttErrorBox.style.display = 'none';
    }
  }

  addLog({ action, result, level = 'info', ts = Date.now() }) {
    this.logs.unshift({ action, result, level, ts });
    if (this.logs.length > 80) {
      this.logs.pop();
    }

    const item = document.createElement('div');
    item.className = `log-item${level === 'warn' ? ' log-item--warn' : level === 'error' ? ' log-item--error' : ''}`;
    item.innerHTML = `
      <div class="log-meta"><strong>${action}</strong><span>${formatTime(ts)}</span></div>
      <div>${result}</div>
    `;
    this.els.logList.prepend(item);
    while (this.els.logList.children.length > 80) {
      this.els.logList.removeChild(this.els.logList.lastChild);
    }
  }
}
