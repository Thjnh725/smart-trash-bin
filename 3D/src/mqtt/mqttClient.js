import mqtt from 'mqtt';
import { DeviceSession } from './deviceSession.js';

export const MQTT_ROLES = {
  SIMULATED: 'simulated',
  TWIN: 'twin',
};

export const MQTT_STATUS = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  ERROR: 'error',
};

const RESERVED_REAL_ID_RE = /^BIN_(REAL|WOKWI)(_|$)/i;

/**
 * Tạo bộ topic MQTT chuẩn theo hợp đồng của dự án.
 */
export function buildTopics(binId) {
  const cleanId = String(binId || '').trim();
  return {
    telemetry: `smartbin/${cleanId}/telemetry`,
    availability: `smartbin/${cleanId}/availability`,
    cmd: `smartbin/${cleanId}/cmd`,
    response: `smartbin/${cleanId}/response`,
  };
}

/**
 * Tách lệnh từ `smartbin/<id>/cmd`: chấp nhận cả chuỗi trơn ("ping") lẫn JSON ({"cmd":"open_lid","req_id":"..."}).
 */
export function parseCommandPayload(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;
  if (text[0] === '{') {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed.cmd === 'string' && parsed.cmd.trim()) {
        return {
          cmd: parsed.cmd.trim(),
          req_id: String(parsed.req_id || ''),
          params: parsed.params && typeof parsed.params === 'object' ? parsed.params : {},
        };
      }
      return null;
    } catch {
      return null;
    }
  }
  return { cmd: text.split(/\s+/)[0], req_id: '', params: {} };
}

/**
 * Kiểm tra tính hợp lệ của URL WebSocket MQTT (chỉ cho phép ws:// hoặc wss://).
 */
export function validateBrokerUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'Vui lòng nhập URL WebSocket broker (ws:// hoặc wss://).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return {
        valid: false,
        reason: `Giao thức "${parsed.protocol}" không được hỗ trợ trên trình duyệt. Chỉ dùng ws:// hoặc wss://.`,
      };
    }
    if (!parsed.hostname) {
      return { valid: false, reason: 'URL broker thiếu tên máy chủ (hostname).' };
    }
    return { valid: true, url: trimmed };
  } catch {
    return { valid: false, reason: 'URL WebSocket không đúng định dạng.' };
  }
}

function makeReqId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Quản lý kết nối MQTT qua WebSocket, tách biệt rõ vai trò Thiết bị mô phỏng và Digital Twin.
 */
export class SmartBinMqttClient {
  constructor({ onStatusChange, onTelemetry, onAvailability, onCommand, onResponse, onLog, connectFn } = {}) {
    this.onStatusChange = onStatusChange;
    this.onTelemetry = onTelemetry;
    this.onAvailability = onAvailability;
    this.onCommand = onCommand;
    this.onResponse = onResponse;
    this.onLog = onLog;
    this.connectFn = connectFn || ((url, opts) => mqtt.connect(url, opts));

    this.client = null;
    this.role = MQTT_ROLES.SIMULATED;
    this.binId = '';
    this.topics = buildTopics('');
    this.status = MQTT_STATUS.DISCONNECTED;
    this.deviceAvailability = 'unknown';
    this.lastError = '';
    this.lastRxAt = null;
    this.lastTxAt = null;
    this.pendingCommands = new Map();
  }

  _log(action, result, level = 'info') {
    this.onLog?.({ action, result, level });
  }

  _setStatus(status, errorMsg = '') {
    this.status = status;
    if (errorMsg) {
      this.lastError = errorMsg;
    } else if (status === MQTT_STATUS.CONNECTED) {
      this.lastError = '';
    }
    this.onStatusChange?.({
      status: this.status,
      lastError: this.lastError,
      lastRxAt: this.lastRxAt,
      lastTxAt: this.lastTxAt,
      deviceAvailability: this.deviceAvailability,
      role: this.role,
      binId: this.binId,
    });
  }

  /**
   * Kết nối tới MQTT broker thật. Không bao giờ giả lập kết nối thành công.
   */
  connect({ url, username = '', password = '', appPassword = '', binId, role = MQTT_ROLES.SIMULATED }) {
    this.disconnect(true);

    const urlCheck = validateBrokerUrl(url);
    if (!urlCheck.valid) {
      this._setStatus(MQTT_STATUS.ERROR, urlCheck.reason);
      this._log('MQTT Kết nối', urlCheck.reason, 'error');
      return false;
    }

    const cleanBinId = String(binId || '').trim();
    if (!cleanBinId || /[#+\s/]/.test(cleanBinId)) {
      const msg = 'bin_id không hợp lệ (không rỗng, không chứa khoảng trắng, /, +, #).';
      this._setStatus(MQTT_STATUS.ERROR, msg);
      this._log('MQTT Kết nối', msg, 'error');
      return false;
    }

    const resolvedRole = role === MQTT_ROLES.TWIN ? MQTT_ROLES.TWIN : MQTT_ROLES.SIMULATED;
    const useAuth = resolvedRole === MQTT_ROLES.SIMULATED && Boolean(appPassword);
    const broker = new URL(urlCheck.url);
    if (useAuth && (!/^[A-Za-z0-9_-]{1,48}$/.test(cleanBinId) ||
        (broker.protocol !== 'wss:' && !['127.0.0.1', 'localhost', '[::1]'].includes(broker.hostname)))) {
      this._setStatus(MQTT_STATUS.ERROR, 'Mã thùng không hợp lệ hoặc broker từ xa chưa dùng WSS.');
      return false;
    }
    if (resolvedRole === MQTT_ROLES.SIMULATED && RESERVED_REAL_ID_RE.test(cleanBinId)) {
      const msg = `Không dùng trùng ID thiết bị thật/Wokwi (${cleanBinId}) cho Thiết bị mô phỏng.`;
      this._setStatus(MQTT_STATUS.ERROR, msg);
      this._log('MQTT Kết nối', msg, 'error');
      return false;
    }

    this.role = resolvedRole;
    this.binId = cleanBinId;
    this.topics = buildTopics(cleanBinId);
    this.deviceAvailability = 'unknown';
    this._setStatus(MQTT_STATUS.CONNECTING, '');
    this._log('MQTT Kết nối', `Đang kết nối ${urlCheck.url} (${this.role}, ID=${cleanBinId})...`);

    const clientId = `smartbin-3d-${this.role}-${cleanBinId}-${Math.random().toString(16).slice(2, 8)}`;
    const options = {
      clientId,
      clean: true,
      connectTimeout: 8000,
      reconnectPeriod: 4000,
      keepalive: 15,
    };

    if (username) options.username = username;
    if (password) options.password = password;

    // Chỉ Thiết bị mô phỏng mới đăng ký Last Will trên availability của chính nó.
    // Digital Twin tuyệt đối không ghi đè availability của thiết bị thật.
    if (this.role === MQTT_ROLES.SIMULATED) {
      options.will = {
        topic: this.topics.availability,
        payload: 'offline',
        qos: 1,
        retain: true,
      };
    }

    let client;
    try {
      client = this.connectFn(urlCheck.url, options);
    } catch (err) {
      const msg = err?.message || 'Không thể khởi tạo kết nối WebSocket MQTT';
      this._setStatus(MQTT_STATUS.ERROR, msg);
      this._log('MQTT Lỗi', msg, 'error');
      return false;
    }

    this.client = client;
    this.useAuth = useAuth;
    const authTopic = `smartbin/${cleanBinId}/auth/result`;

    client.on('connect', () => {
      if (this.client !== client) return;
      this._setStatus(MQTT_STATUS.CONNECTED, '');
      this._log('MQTT Đã kết nối', `Broker ${urlCheck.url} — Vai trò: ${this.role}`);

      if (this.role === MQTT_ROLES.SIMULATED) {
        const subscriptions = useAuth ? [this.topics.cmd, authTopic] : this.topics.cmd;
        client.subscribe(subscriptions, { qos: 1 }, (err) => {
          if (this.client !== client || (useAuth && !client.connected)) return;
          if (err) {
            this._log('MQTT Subscribe', `Lỗi đăng ký ${this.topics.cmd}: ${err.message}`, 'error');
          } else {
            this._log('MQTT Subscribe', `Đã lắng nghe lệnh: ${this.topics.cmd}`);
            if (useAuth) {
              this.authSession?.stop();
              const started = Date.now();
              this.authSession = new DeviceSession({ binId: cleanBinId, password: appPassword,
                send: (kind, data) => client.publish(`smartbin/${cleanBinId}/${kind}`, JSON.stringify(data), { qos: 0, retain: false }),
                uptime: () => Math.floor((Date.now() - started) / 1000),
                onResult: (ok) => this._log('Xác thực thiết bị', ok ? 'PASS' : 'FAIL', ok ? 'info' : 'warn'),
              });
              this.authSession.start();
            }
          }
        });
        this.publishAvailability('online');
      } else {
        const twinSubs = [this.topics.telemetry, this.topics.availability, this.topics.response];
        client.subscribe(twinSubs, { qos: 1 }, (err) => {
          if (err) {
            this._log('MQTT Subscribe', `Lỗi đăng ký topic Digital Twin: ${err.message}`, 'error');
          } else {
            this._log('MQTT Subscribe', `Digital Twin đang theo dõi ${cleanBinId}`);
          }
        });
      }
    });

    client.on('message', (topic, rawPayload, packet) => {
      if (this.client !== client) return;
      this.lastRxAt = Date.now();
      const text = typeof rawPayload === 'string' ? rawPayload : rawPayload.toString('utf8');

      if (useAuth && (topic === authTopic || topic === this.topics.cmd)) {
        if (packet?.retain || !this.authSession) return;
        let data;
        try { data = JSON.parse(text); } catch { return; }
        if (topic === authTopic) this.authSession.authResult(data);
        else if (this.authSession.accepts(data)) {
          const command = parseCommandPayload(text);
          if (command) this.onCommand?.(command);
        }
        return;
      }

      if (topic === this.topics.availability) {
        this.deviceAvailability = text.trim().toLowerCase() || 'unknown';
        this.onAvailability?.(this.deviceAvailability);
        this._setStatus(this.status);
        return;
      }

      if (topic === this.topics.cmd && this.role === MQTT_ROLES.SIMULATED) {
        const cmdObj = parseCommandPayload(text);
        if (!cmdObj) {
          this._log('MQTT Lệnh', `Bỏ qua payload cmd không hợp lệ tại ${topic}`, 'warn');
          return;
        }
        this.onCommand?.(cmdObj);
        this._setStatus(this.status);
        return;
      }

      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        this._log('MQTT Dữ liệu', `Bỏ qua payload không phải JSON tại ${topic}`, 'warn');
        return;
      }

      if (topic === this.topics.telemetry && this.role === MQTT_ROLES.TWIN) {
        this.onTelemetry?.(parsed);
        this._setStatus(this.status);
      } else if (topic === this.topics.response && this.role === MQTT_ROLES.TWIN) {
        this._resolvePendingCommand(parsed);
        this.onResponse?.(parsed);
        this._setStatus(this.status);
      }
    });

    client.on('error', (err) => {
      if (this.client !== client) return;
      const msg = err?.message || 'Lỗi kết nối MQTT broker';
      this._setStatus(MQTT_STATUS.ERROR, msg);
      this._log('MQTT Lỗi', msg, 'error');
    });

    client.on('offline', () => {
      if (this.client !== client) return;
      this._setStatus(MQTT_STATUS.DISCONNECTED, 'Mất kết nối tới broker');
      this._log('MQTT Offline', 'Broker không phản hồi hoặc mất mạng', 'warn');
    });

    client.on('close', () => {
      if (this.client !== client) return;
      this.authSession?.stop();
      if (this.status !== MQTT_STATUS.ERROR) {
        this._setStatus(MQTT_STATUS.DISCONNECTED, this.lastError);
      }
    });

    return true;
  }

  _resolvePendingCommand(resp) {
    const reqId = resp?.req_id;
    if (!reqId || !this.pendingCommands.has(reqId)) return;
    const entry = this.pendingCommands.get(reqId);
    clearTimeout(entry.timer);
    this.pendingCommands.delete(reqId);
  }

  /**
   * Giả lập mất kết nối đột ngột (force close, KHÔNG gửi DISCONNECT và KHÔNG publish offline)
   * để broker tự phát Last Will "offline" cho thiết bị mô phỏng.
   */
  simulateConnectionLoss() {
    this.authSession?.stop();
    for (const entry of this.pendingCommands.values()) {
      clearTimeout(entry.timer);
    }
    this.pendingCommands.clear();

    if (this.client) {
      const oldClient = this.client;
      this.client = null;
      try {
        // Đóng luồng WebSocket mà không gửi gói MQTT DISCONNECT để broker kích hoạt Last Will
        if (typeof oldClient.stream?.end === 'function') {
          oldClient.stream.end();
        }
        oldClient.end(true);
      } catch {
        // Bỏ qua lỗi đóng socket đột ngột
      }
    }

    this._setStatus(MQTT_STATUS.DISCONNECTED, 'Giả lập mất kết nối (broker sẽ phát Last Will)');
    this._log('MQTT Mất kết nối', 'Đóng đột ngột kết nối để kích hoạt Last Will trên broker', 'warn');
  }

  disconnect(silent = false) {
    this.authSession?.stop();
    this.authSession = undefined;
    for (const entry of this.pendingCommands.values()) {
      clearTimeout(entry.timer);
    }
    this.pendingCommands.clear();

    if (this.client) {
      const oldClient = this.client;
      if (this.role === MQTT_ROLES.SIMULATED && this.status === MQTT_STATUS.CONNECTED) {
        try {
          oldClient.publish(this.topics.availability, 'offline', { qos: 1, retain: true });
        } catch {
          // Bỏ qua lỗi khi ngắt kết nối
        }
      }
      this.client = null;
      try {
        oldClient.end(true);
      } catch {
        // Bỏ qua lỗi đóng socket
      }
    }

    if (!silent) {
      this._setStatus(MQTT_STATUS.DISCONNECTED, '');
      this._log('MQTT Ngắt kết nối', 'Đã ngắt kết nối khỏi broker');
    } else {
      this.status = MQTT_STATUS.DISCONNECTED;
    }
  }

  isConnected() {
    return Boolean(this.client) && this.status === MQTT_STATUS.CONNECTED;
  }

  /**
   * Phát telemetry: CHỈ cho phép khi vai trò là Thiết bị mô phỏng.
   * Giữ retain: true theo hợp đồng firmware/Node-RED để Dashboard mở sau vẫn thấy gói gần nhất.
   */
  publishTelemetry(payload) {
    if (this.role === MQTT_ROLES.TWIN) {
      throw new Error('Digital Twin không được phép phát telemetry thay thiết bị thật.');
    }
    if (!this.isConnected()) return false;

    if (this.useAuth && !this.authSession?.key) return false;
    const data = this.useAuth ? { ...payload, key: this.authSession.key } : payload;
    this.client.publish(this.topics.telemetry, JSON.stringify(data), { qos: 0, retain: !this.useAuth });
    this.lastTxAt = Date.now();
    this._setStatus(this.status);
    return true;
  }

  /**
   * Phát trạng thái online/offline: CHỈ cho phép khi vai trò là Thiết bị mô phỏng.
   */
  publishAvailability(state) {
    if (this.role === MQTT_ROLES.TWIN) {
      throw new Error('Digital Twin không được phép phát availability thay thiết bị thật.');
    }
    if (!this.client) return false;

    this.client.publish(this.topics.availability, state, { qos: 1, retain: true });
    this.lastTxAt = Date.now();
    return true;
  }

  /**
   * Phát phản hồi lệnh (chế độ Thiết bị mô phỏng). Không retained.
   * Định dạng chuẩn Node-RED `f_response.js`: { bin_id, req_id, cmd, ok, detail }.
   */
  publishResponse(responsePayload) {
    if (this.role !== MQTT_ROLES.SIMULATED || !this.isConnected()) return false;
    if (this.useAuth && !this.authSession?.key) return false;
    const normalized = {
      bin_id: responsePayload.bin_id || this.binId,
      req_id: responsePayload.req_id || '',
      cmd: responsePayload.cmd || '?',
      ok: Boolean(responsePayload.ok),
      detail: responsePayload.detail ?? responsePayload.message ?? '',
    };
    if (this.useAuth) normalized.key = this.authSession.key;
    this.client.publish(this.topics.response, JSON.stringify(normalized), { qos: 1, retain: false });
    this.lastTxAt = Date.now();
    this._setStatus(this.status);
    return true;
  }

  /**
   * Gửi lệnh điều khiển từ Digital Twin (không retained, có req_id và theo dõi timeout).
   */
  sendCommand(cmd, params = {}, timeoutMs = 5000) {
    if (!this.isConnected()) {
      const msg = 'Chưa kết nối MQTT broker để gửi lệnh.';
      this._log('MQTT Lệnh', msg, 'warn');
      return null;
    }

    const reqId = makeReqId();
    const payload = {
      cmd,
      req_id: reqId,
      params,
      ts: Math.floor(Date.now() / 1000),
    };

    const timer = setTimeout(() => {
      if (this.pendingCommands.has(reqId)) {
        this.pendingCommands.delete(reqId);
        this._log('MQTT Phản hồi', `Quá thời gian chờ phản hồi cho lệnh ${cmd} (${reqId})`, 'warn');
      }
    }, timeoutMs);

    this.pendingCommands.set(reqId, { cmd, timer, sentAt: Date.now() });
    this.client.publish(this.topics.cmd, JSON.stringify(payload), { qos: 1, retain: false });
    this.lastTxAt = Date.now();
    this._log('MQTT Gửi lệnh', `${cmd} (req_id=${reqId}, retain=false)`);
    this._setStatus(this.status);
    return reqId;
  }
}
