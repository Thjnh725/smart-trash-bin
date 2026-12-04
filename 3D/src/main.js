import './style.css';
import { DEFAULT_CONFIG } from './config/binConfig.js';
import { SmartBinStateMachine, LID_STATES } from './sim/binStateMachine.js';
import { SmartBinMqttClient, MQTT_ROLES, MQTT_STATUS } from './mqtt/mqttClient.js';
import { SceneManager } from './scene/sceneManager.js';
import { SmartBinModel } from './scene/binModel.js';
import { DashboardUI } from './ui/dashboard.js';

/**
 * Điểm khởi chạy ứng dụng Smart Trash Bin 3D:
 * Gắn kết máy trạng thái, mô hình Three.js, MQTT client và giao diện điều khiển.
 */
function bootstrap() {
  const appRoot = document.querySelector('#app');
  if (!appRoot) return;

  let dataMode = 'local'; // 'local' | 'mqtt-sim' | 'mqtt-twin'
  let soundEnabled = false;
  let audioCtx = null;
  let lastBeepAt = 0;

  let mqttState = {
    status: MQTT_STATUS.DISCONNECTED,
    lastError: '',
    lastRxAt: null,
    lastTxAt: null,
    deviceAvailability: 'unknown',
    binId: '',
  };

  let ui;
  const stateMachine = new SmartBinStateMachine(DEFAULT_CONFIG, (evt) => {
    ui?.addLog(evt);
  });

  function playAlertBeep() {
    if (!soundEnabled) return;
    try {
      audioCtx = audioCtx || new AudioContext();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.value = 2300;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.18);
    } catch {
      // Trình duyệt có thể chặn âm thanh nếu chưa có tương tác
    }
  }

  const mqttClient = new SmartBinMqttClient({
    onStatusChange: (nextState) => {
      mqttState = nextState;
    },
    onLog: (evt) => {
      ui?.addLog(evt);
    },
    onTelemetry: (payload) => {
      if (dataMode === 'mqtt-twin') {
        stateMachine.applyExternalTelemetry(payload);
      }
    },
    onAvailability: (avail) => {
      ui?.addLog({
        action: 'Thiết bị thật',
        result: `Trạng thái availability: ${avail}`,
        level: avail === 'offline' ? 'warn' : 'info',
      });
    },
    onCommand: (cmdObj) => {
      if (dataMode !== 'mqtt-sim') return;
      handleIncomingMqttCommand(cmdObj);
    },
    onResponse: (respObj) => {
      if (dataMode !== 'mqtt-twin') return;
      const detailText = respObj.detail ?? respObj.message ?? '';
      ui?.addLog({
        action: `Phản hồi MQTT (${respObj.req_id || 'no-id'})`,
        result: `${respObj.cmd || 'cmd'}: ${respObj.ok ? 'Thành công' : 'Từ chối'} — ${detailText}`,
        level: respObj.ok ? 'info' : 'warn',
      });
    },
  });

  function publishCurrentTelemetry() {
    if (dataMode !== 'mqtt-sim' || !mqttClient.isConnected() || stateMachine.connectionLost) {
      return false;
    }
    const ok = mqttClient.publishTelemetry(stateMachine.toTelemetryPayload(mqttClient.binId));
    if (ok) {
      stateMachine.markTelemetryPublished();
    }
    return ok;
  }

  function handleIncomingMqttCommand(cmdObj) {
    const reqId = cmdObj?.req_id || '';
    const cmd = String(cmdObj?.cmd || '').toLowerCase();
    let res = { ok: false, message: `lenh khong ho tro: ${cmd}` };
    let triggerImmediateTelemetry = false;

    if (cmd === 'open_lid') {
      res = stateMachine.openLid(true, stateMachine.config.remoteOpenHoldMs);
      triggerImmediateTelemetry = true;
    } else if (cmd === 'close_lid') {
      res = stateMachine.closeLid();
      if (res.ok) triggerImmediateTelemetry = true;
    } else if (cmd === 'reset_error' || cmd === 'recover') {
      stateMachine.recover();
      res = { ok: true, message: 'da khoi phuc loi cam bien' };
      triggerImmediateTelemetry = true;
    } else if (cmd === 'set_calibration' && cmdObj?.params) {
      stateMachine.updateConfig(cmdObj.params);
      binModel.rebuild(stateMachine.config);
      ui.setConfigInputs(stateMachine.config);
      res = { ok: true, message: 'da cap nhat hieu chuan' };
      triggerImmediateTelemetry = true;
    } else if (cmd === 'ping') {
      res = { ok: true, message: 'pong' };
      triggerImmediateTelemetry = true;
    }

    ui.addLog({
      action: `Nhận lệnh MQTT (${cmd})`,
      result: `${res.message} (req_id=${reqId || 'không có'})`,
      level: res.ok ? 'info' : 'warn',
    });

    if (triggerImmediateTelemetry) {
      publishCurrentTelemetry();
    }

    mqttClient.publishResponse({
      bin_id: mqttClient.binId,
      req_id: reqId,
      cmd,
      ok: res.ok,
      detail: res.message,
    });
  }

  // ---------------- Digital Twin qua Server IoT ----------------
  // Khi trang 3D do Server IoT phục vụ (/sim3d/?bin=BIN_WOKWI_001), mô hình lấy trạng thái thùng thật
  // từ /api/status của chính server (cùng mật khẩu Dashboard) - không cần nhập tài khoản MQTT vào trình duyệt.
  // Lệnh mở/đóng nắp gửi qua /api/commands để server thêm mã phiên.
  const servedByServer = location.pathname.startsWith('/sim3d');
  let serverTwinId = '';
  let serverTwinTimer = 0;
  let serverTwinLastAt = null;
  let serverTwinSource;
  let defaultTwinNote = '';
  function stopServerTwin() {
    clearInterval(serverTwinTimer);
    serverTwinTimer = 0;
    serverTwinId = '';
    if (defaultTwinNote) ui.els.twinNote.innerHTML = defaultTwinNote;
  }
  // Ở chế độ theo dõi thùng thật, các nút "Đưa tay / Thêm rác / Làm đầy / Thu gom" bị khoá vì trang 3D
  // không thể đổi cảm biến của thiết bị thật. Hướng dẫn thao tác tương ứng + nút quay về mô phỏng cục bộ.
  function showServerTwinNote(binId, source) {
    if (!defaultTwinNote) defaultTwinNote = ui.els.twinNote.innerHTML;
    const controllable = source === 'wokwi' || source === 'sim3d';
    // Thùng Wokwi / thùng giả lập: các nút mô phỏng gửi lệnh "giả lập cảm biến" (sim_*) tới thiết bị.
    // ESP32 thật: khoá các nút này (không giả lập cảm biến của thiết bị thật).
    ui.rootEl.querySelectorAll('[data-sim-only="true"]').forEach((btn) => { btn.disabled = !controllable; });
    ui.els.twinNote.innerHTML = controllable
      ? `Đang <strong>điều khiển ${binId}</strong> qua Server IoT. Các nút <strong>Đưa tay / Rời tay / Thêm rác / Làm đầy / Thu gom / Lỗi cảm biến</strong>
         gửi lệnh giả lập cảm biến tới ${source === 'wokwi' ? 'firmware trên Wokwi' : 'thùng giả lập'}; thiết bị xử lý bằng logic thật rồi gửi kết quả về
         (Wokwi chạy chậm nên chờ 2–5 giây). Bấm <strong>Khôi phục</strong> để trả lại cảm biến${source === 'wokwi' ? ' (thanh trượt) trên Wokwi' : ''}.
         Giá trị giả lập tự hết hạn: tay sau 30 giây, mức rác sau 10 phút.`
      : `Đang <strong>theo dõi ${binId}</strong> qua Server IoT. ${source === 'esp32' ? 'Đây là ESP32 thật nên không giả lập cảm biến; thao tác trực tiếp trên thùng.' : 'Chờ thiết bị gửi dữ liệu…'}
         Nút <strong>Mở nắp / Đóng nắp</strong> vẫn gửi lệnh thật.`;
    ui.els.twinNote.insertAdjacentHTML('beforeend',
      '<br><button type="button" class="btn btn--sm" id="btn-back-local" style="margin-top:8px">Tự thao tác trên mô hình (mô phỏng cục bộ)</button>');
    ui.els.twinNote.querySelector('#btn-back-local').addEventListener('click', () => {
      ui.els.dataModeSelect.value = 'local';
      ui.els.dataModeSelect.dispatchEvent(new Event('change'));
      history.replaceState(null, '', location.pathname);
    });
  }
  async function pollServerTwin() {
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const live = await res.json();
      const bin = live.bins.find((b) => b.bin_id === serverTwinId);
      if (!bin) throw new Error(`Server chưa có thùng ${serverTwinId}`);
      const origin = { wokwi: 'firmware trên Wokwi', esp32: 'ESP32 thật', sim3d: 'thiết bị giả lập' }[bin.source] ?? 'chưa có dữ liệu';
      ui.els.originBadge.textContent = `Nguồn: ${serverTwinId} (${origin})`;
      if (bin.source !== serverTwinSource) { serverTwinSource = bin.source; showServerTwinNote(serverTwinId, bin.source); }
      mqttState = {
        status: live.mqtt && bin.online ? MQTT_STATUS.CONNECTED : MQTT_STATUS.DISCONNECTED,
        lastError: bin.online ? '' : 'Thiết bị đang offline (chưa chạy Wokwi/ESP32?)',
        lastRxAt: bin.at_ms ?? bin.last_seen ?? null,
        lastTxAt: null,
        deviceAvailability: bin.online ? 'online' : 'offline',
        binId: serverTwinId,
      };
      if (bin.at_ms && bin.at_ms !== serverTwinLastAt) {
        serverTwinLastAt = bin.at_ms;
        stateMachine.applyExternalTelemetry({
          fill_level: bin.fill_level, distance_cm: bin.distance_cm, lid_status: bin.lid_status,
          warning: bin.warning, sensor_ok: bin.sensor_ok, hand_detected: bin.hand_detected,
        });
      }
    } catch (err) {
      mqttState = { ...mqttState, status: MQTT_STATUS.ERROR, lastError: err.message, binId: serverTwinId };
    }
  }
  function startServerTwin(binId) {
    stopServerTwin();
    mqttClient.disconnect(true);
    dataMode = 'mqtt-twin';
    serverTwinId = binId;
    serverTwinLastAt = null;
    serverTwinSource = undefined;
    ui.setDataMode('mqtt-twin');
    ui.els.modeBadge.textContent = 'Digital Twin — qua Server IoT';
    ui.els.originBadge.textContent = `Nguồn: ${binId}`;
    showServerTwinNote(binId, undefined);
    ui.addLog({ action: 'Digital Twin', result: `Đồng bộ với ${binId} qua Server IoT (cập nhật mỗi giây). Nút Mở/Đóng nắp gửi lệnh thật tới thiết bị.` });
    void pollServerTwin();
    serverTwinTimer = setInterval(pollServerTwin, 1000);
  }

  function sendTwinCommand(cmd, value) {
    if (!servedByServer) {
      mqttClient.sendCommand(cmd);
      return;
    }
    fetch('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bin_id: serverTwinId || mqttClient.binId, cmd, ...(value === undefined ? {} : { value }) }) })
      .then(async (res) => {
        const result = await res.json();
        ui.addLog({ action: cmd, result: res.ok ? `Đang chờ phản hồi (${result.req_id})` : result.error,
          level: res.ok ? 'info' : 'warn' });
      })
      .catch((err) => ui.addLog({ action: cmd, result: err.message, level: 'warn' }));
  }

  ui = new DashboardUI(appRoot, {
    onCameraPreset: (preset) => {
      sceneManager.setCameraPreset(preset, stateMachine.config.heightCm, stateMachine.config.depthCm);
    },
    onBodyMode: (mode) => {
      binModel.setBodyMode(mode);
    },
    onToggleExplode: (enabled) => {
      binModel.setExploded(enabled);
      ui.addLog({ action: 'Tách linh kiện', result: enabled ? 'Bật chế độ Exploded View' : 'Thu gọn về lắp ráp chuẩn' });
    },
    onToggleLabels: (visible) => {
      binModel.setLabelsVisible(visible);
    },
    onToggleWires: (visible) => {
      binModel.setWiresVisible(visible);
    },
    onToggleDimensions: (visible) => {
      binModel.setDimensionsVisible(visible);
    },
    onToggleSound: (enabled) => {
      soundEnabled = Boolean(enabled);
    },
    onApplyConfig: (nextCfg) => {
      stateMachine.updateConfig(nextCfg);
      binModel.rebuild(stateMachine.config);
      ui.setConfigInputs(stateMachine.config);
      sceneManager.setCameraPreset('default', stateMachine.config.heightCm, stateMachine.config.depthCm);
    },
    onResetConfig: () => {
      stateMachine.updateConfig(DEFAULT_CONFIG);
      binModel.rebuild(stateMachine.config);
      ui.setConfigInputs(stateMachine.config);
      sceneManager.setCameraPreset('default', stateMachine.config.heightCm, stateMachine.config.depthCm);
    },
    onDataModeChange: (nextMode) => {
      stopServerTwin();
      dataMode = nextMode;
      mqttClient.disconnect(true);
      mqttState = {
        status: MQTT_STATUS.DISCONNECTED,
        lastError: '',
        lastRxAt: null,
        lastTxAt: null,
        deviceAvailability: 'unknown',
        binId: '',
      };
      ui.addLog({
        action: 'Chế độ dữ liệu',
        result:
          nextMode === 'local'
            ? 'Chuyển sang Mô phỏng cục bộ'
            : nextMode === 'mqtt-twin'
              ? 'Chuyển sang Digital Twin (chỉ nhận từ thiết bị thật)'
              : 'Chuyển sang Thiết bị mô phỏng MQTT',
      });
    },
    onMqttConnect: (connParams) => {
      stopServerTwin();
      if (dataMode === 'local') {
        dataMode = connParams.role === MQTT_ROLES.TWIN ? 'mqtt-twin' : 'mqtt-sim';
        ui.setDataMode(dataMode);
      }
      stateMachine.setConnectionLost(false);
      mqttClient.connect(connParams);
    },
    onMqttDisconnect: () => {
      mqttClient.disconnect();
    },
    onAction: (actionName) => {
      if (dataMode === 'mqtt-twin' && serverTwinId) {
        // Điều khiển thùng Wokwi / thùng giả lập từ trang 3D qua Server IoT
        const fill = stateMachine.getSnapshot().measuredFillPct ?? 0;
        const map = {
          openLid: ['open_lid'], closeLid: ['close_lid'],
          approachHand: ['sim_hand', true], leaveHand: ['sim_hand', false],
          addTrash: ['sim_fill', Math.min(100, Math.round(fill) + 15)], fillTo95: ['sim_fill', 95], collectTrash: ['sim_fill', 0],
          sensorError: stateMachine.sensorError ? ['sim_clear'] : ['sim_fault'], recover: ['sim_clear'],
        }[actionName];
        if (map) sendTwinCommand(...map);
        else ui.addLog({ action: 'Digital Twin', result: 'Thao tác này chỉ có ở chế độ mô phỏng cục bộ.', level: 'warn' });
        return;
      }
      if (dataMode === 'mqtt-twin') {
        if (actionName === 'openLid') sendTwinCommand('open_lid');
        else if (actionName === 'closeLid') sendTwinCommand('close_lid');
        else if (actionName === 'recover') {
          if (!mqttClient.isConnected()) {
            const form = ui.getMqttFormValues();
            if (form.url && form.binId) mqttClient.connect(form);
          }
        } else if (actionName === 'connectionLost') {
          mqttClient.disconnect();
        }
        return;
      }

      switch (actionName) {
        case 'approachHand':
          stateMachine.approachHand();
          break;
        case 'leaveHand':
          stateMachine.leaveHand();
          break;
        case 'addTrash':
          stateMachine.addTrash(15);
          break;
        case 'fillTo95':
          stateMachine.fillTo95();
          break;
        case 'collectTrash':
          stateMachine.collectTrash();
          break;
        case 'openLid':
          stateMachine.openLid(true);
          break;
        case 'closeLid':
          stateMachine.closeLid();
          break;
        case 'sensorError':
          stateMachine.setSensorError(!stateMachine.sensorError);
          break;
        case 'connectionLost':
          stateMachine.setConnectionLost(true);
          if (dataMode === 'mqtt-sim' && mqttClient.isConnected()) {
            mqttClient.simulateConnectionLoss();
          }
          break;
        case 'recover': {
          const wasConnLost = stateMachine.connectionLost;
          stateMachine.recover();
          if (dataMode === 'mqtt-sim' && wasConnLost && !mqttClient.isConnected()) {
            const form = ui.getMqttFormValues();
            if (form.url && form.binId) {
              mqttClient.connect(form);
            }
          }
          break;
        }
        default:
          break;
      }
    },
  });

  ui.setConfigInputs(stateMachine.config);
  ui.setDataMode('local');
  ui.addLog({ action: 'Khởi động', result: 'Mô hình 3D Smart Trash Bin sẵn sàng ở chế độ Mô phỏng cục bộ.' });
  const twinParam = new URLSearchParams(location.search).get('bin');
  if (servedByServer && twinParam && /^[A-Za-z0-9_-]{1,48}$/.test(twinParam)) startServerTwin(twinParam);

  const sceneManager = new SceneManager(ui.canvasHost);
  const binModel = new SmartBinModel(sceneManager.scene, stateMachine.config);

  let lastTs = performance.now();
  let rafId = 0;

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dtMs = Math.min(80, Math.max(0, now - lastTs));
    lastTs = now;

    if (dataMode === 'mqtt-twin') {
      // Ở Digital Twin chỉ nội suy nhẹ góc nắp theo targetLidAngleDeg từ thiết bị thật
      const step = (stateMachine.config.lidSpeedDegPerSec * dtMs) / 1000;
      if (stateMachine.lidAngleDeg < stateMachine.targetLidAngleDeg) {
        stateMachine.lidAngleDeg = Math.min(stateMachine.targetLidAngleDeg, stateMachine.lidAngleDeg + step);
        stateMachine.lidState =
          stateMachine.lidAngleDeg >= stateMachine.targetLidAngleDeg - 0.1 ? LID_STATES.OPEN : LID_STATES.OPENING;
      } else if (stateMachine.lidAngleDeg > stateMachine.targetLidAngleDeg) {
        stateMachine.lidAngleDeg = Math.max(stateMachine.targetLidAngleDeg, stateMachine.lidAngleDeg - step);
        stateMachine.lidState = stateMachine.lidAngleDeg <= 0.1 ? LID_STATES.CLOSED : LID_STATES.CLOSING;
      }
    } else {
      stateMachine.tick(dtMs);
    }

    const snapshot = stateMachine.getSnapshot();
    binModel.update(snapshot, dtMs / 1000, sceneManager.camera);
    ui.updateStatus(snapshot, mqttState);

    if (soundEnabled && snapshot.alertActive && !snapshot.sensorError && now - lastBeepAt >= 2000) {
      lastBeepAt = now;
      playAlertBeep();
    }

    if (dataMode === 'mqtt-sim' && mqttClient.isConnected() && !snapshot.connectionLost) {
      if (stateMachine.dueTelemetryReason()) {
        publishCurrentTelemetry();
      }
    }

    sceneManager.render(dtMs / 1000);
    binModel.resolveLabelOverlaps();
  }

  rafId = requestAnimationFrame(animate);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    mqttClient.disconnect(true);
    binModel.dispose();
    sceneManager.dispose();
  });
}

bootstrap();
