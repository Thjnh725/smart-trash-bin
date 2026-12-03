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

  function sendTwinCommand(cmd) {
    if (!location.pathname.startsWith('/sim3d/')) {
      mqttClient.sendCommand(cmd);
      return;
    }
    fetch('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bin_id: mqttClient.binId, cmd }) })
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
