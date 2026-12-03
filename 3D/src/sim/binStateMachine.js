import { DEFAULT_CONFIG, normalizeConfig } from '../config/binConfig.js';

export const LID_STATES = {
  CLOSED: 'CLOSED',
  OPENING: 'OPENING',
  OPEN: 'OPEN',
  CLOSING: 'CLOSING',
};

export const MEASUREMENT_STATUS = {
  VALID: 'VALID',
  WAITING_LID_STABLE: 'WAITING_LID_STABLE',
  PAUSED_LID_OPEN: 'PAUSED_LID_OPEN',
  SENSOR_ERROR: 'SENSOR_ERROR',
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Tính trung vị của mảng số (dùng cho bộ lọc trung vị 5 mẫu của HC-SR04).
 */
export function computeMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Quy đổi khoảng cách đo (cm) sang phần trăm đầy [0..100] (làm tròn số nguyên khớp smartbin_logic.h).
 */
export function distanceToFillPercent(distanceCm, emptyDistanceCm, fullDistanceCm) {
  const span = emptyDistanceCm - fullDistanceCm;
  if (span <= 0) return 0;
  const pct = ((emptyDistanceCm - distanceCm) / span) * 100;
  return clamp(Math.round(pct), 0, 100);
}

/**
 * Quy đổi phần trăm đầy sang số LED sáng trên thanh 8 LED:
 * 0% -> tắt hết (0), >0% -> ceil(fill_level * 8 / 100), tối đa 8.
 */
export function computeLedCount(fillPercent) {
  if (fillPercent <= 0) return 0;
  return Math.min(8, Math.ceil((fillPercent * 8) / 100));
}

/**
 * Máy trạng thái mô phỏng hành vi firmware ESP32 + 74HC595 + 2×HC-SR04 + SG90.
 * Tách hoàn toàn khỏi DOM/Three.js để có thể kiểm thử đơn vị (unit test) độc lập.
 */
export class SmartBinStateMachine {
  constructor(initialConfig = DEFAULT_CONFIG, onEvent = null) {
    this.config = normalizeConfig(initialConfig);
    this.onEvent = onEvent;
    this.uptimeMs = 0;

    this.reset();
  }

  reset() {
    // Trạng thái vật lý thực tế bên trong mô phỏng
    this.physicalFillPct = 0;
    this.handPresent = false;
    this.handDistanceCm = this.config.handIdleDistanceCm;

    // Trạng thái phát hiện tay (cần 2 mẫu liên tiếp <= 20cm để mở, rời đi 3s để đóng)
    this.consecutiveHandHits = 0;
    this.handDetected = false;
    this.handLeaveElapsedMs = 0;
    this.handSampleAccumMs = 0;

    // Trạng thái nắp và servo
    this.lidState = LID_STATES.CLOSED;
    this.lidAngleDeg = 0;
    this.targetLidAngleDeg = 0;
    this.manualHoldOpen = false;
    this.remoteHoldRemainingMs = 0;
    this.lidClosedStableMs = this.config.lidClosedStableMs;

    // Trạng thái đo mức rác (chỉ đo khi nắp đã đóng ổn định >= 1s)
    this.fillSampleAccumMs = 0;
    this.rawFillSamples = [
      this.config.emptyDistanceCm,
      this.config.emptyDistanceCm,
      this.config.emptyDistanceCm,
    ];
    this.measuredDistanceCm = this.config.emptyDistanceCm;
    this.measuredFillPct = 0;
    this.ledCount = 0;
    this.alertActive = false;
    this.measurementStatus = MEASUREMENT_STATUS.VALID;

    // Trạng thái lỗi & kết nối
    this.sensorError = false;
    this.connectionLost = false;

    // Theo dõi phát telemetry (khớp firmware: gửi ngay khi đổi trạng thái + heartbeat 10s)
    this.seq = 0;
    this.publishPending = true;
    this.lastPublishUptimeMs = -this.config.minPublishGapMs;
    this.lastHeartbeatUptimeMs = 0;
    this.lastReportedFill = -100;

    // Phục vụ animation rơi túi rác
    this.trashDropCounter = 0;
  }

  updateConfig(partialConfig) {
    this.config = normalizeConfig({ ...this.config, ...partialConfig });
    if (this.lidState === LID_STATES.OPEN || this.lidState === LID_STATES.OPENING) {
      this.targetLidAngleDeg = this.config.lidMaxAngleDeg;
      this.lidAngleDeg = Math.min(this.lidAngleDeg, this.config.lidMaxAngleDeg);
    }
    // Nếu nắp đang đóng ổn định, làm mới bộ lọc theo hiệu chuẩn mới
    if (
      this.lidState === LID_STATES.CLOSED &&
      this.lidClosedStableMs >= this.config.lidClosedStableMs &&
      !this.sensorError
    ) {
      const dist = this._computeTrueFillDistanceCm();
      this.rawFillSamples = [dist, dist];
      this._pushFillSample(dist);
    }
    this.publishPending = true;
    this._emit('Cấu hình', 'Đã cập nhật tham số kích thước / hiệu chuẩn');
  }

  _emit(action, result, level = 'info') {
    if (typeof this.onEvent === 'function') {
      this.onEvent({ action, result, level, uptimeMs: this.uptimeMs });
    }
  }

  _computeTrueFillDistanceCm() {
    const { emptyDistanceCm, fullDistanceCm } = this.config;
    const dist = emptyDistanceCm - (this.physicalFillPct / 100) * (emptyDistanceCm - fullDistanceCm);
    return Math.round(dist * 100) / 100;
  }

  _pushFillSample(distanceCm) {
    this.rawFillSamples.push(distanceCm);
    if (this.rawFillSamples.length > this.config.medianWindowSize) {
      this.rawFillSamples.shift();
    }

    // Yêu cầu tối thiểu 3 mẫu hợp lệ sau khi đóng nắp (giống MedianFilter5::ready(3))
    if (this.rawFillSamples.length < 3) return;

    const medianDist = computeMedian(this.rawFillSamples);
    this.measuredDistanceCm = Math.round(medianDist * 10) / 10;
    this.measuredFillPct = distanceToFillPercent(
      medianDist,
      this.config.emptyDistanceCm,
      this.config.fullDistanceCm
    );
    this.ledCount = computeLedCount(this.measuredFillPct);

    if (Math.abs(this.measuredFillPct - this.lastReportedFill) >= this.config.fillReportStep) {
      this.publishPending = true;
    }

    // Hysteresis cảnh báo: bật >= 90%, tắt < 80%, giữ nguyên trong khoảng [80, 90)
    const prevAlert = this.alertActive;
    if (this.measuredFillPct >= this.config.alertOnPct) {
      this.alertActive = true;
    } else if (this.measuredFillPct < this.config.alertOffPct) {
      this.alertActive = false;
    }

    if (prevAlert !== this.alertActive) {
      this.publishPending = true;
      this._emit(
        'Cảnh báo đầy',
        this.alertActive
          ? `BẬT cảnh báo (mức đo ${this.measuredFillPct}% ≥ ${this.config.alertOnPct}%)`
          : `TẮT cảnh báo (mức đo ${this.measuredFillPct}% < ${this.config.alertOffPct}%)`,
        this.alertActive ? 'warn' : 'info'
      );
    }
  }

  /**
   * Bước cập nhật mô phỏng theo delta time (ms).
   * Đảm bảo hành vi chuẩn xác với cả vòng lặp requestAnimationFrame và unit test.
   */
  tick(dtMs) {
    if (dtMs <= 0) return;
    this.uptimeMs += dtMs;

    // 1. Hết thời gian giữ mở từ xa (nếu có)
    if (this.remoteHoldRemainingMs > 0) {
      this.remoteHoldRemainingMs = Math.max(0, this.remoteHoldRemainingMs - dtMs);
      if (this.remoteHoldRemainingMs === 0) {
        this.manualHoldOpen = false;
        if (!this.handDetected && (this.lidState === LID_STATES.OPEN || this.lidState === LID_STATES.OPENING)) {
          this._startCloseLid('Hết thời gian giữ mở từ xa');
        }
      }
    }

    // 2. Cập nhật chuyển động góc nắp (servo SG90)
    const maxStep = (this.config.lidSpeedDegPerSec * dtMs) / 1000;
    if (this.lidAngleDeg < this.targetLidAngleDeg) {
      this.lidAngleDeg = Math.min(this.targetLidAngleDeg, this.lidAngleDeg + maxStep);
      this.lidState = this.lidAngleDeg >= this.targetLidAngleDeg - 0.01 ? LID_STATES.OPEN : LID_STATES.OPENING;
    } else if (this.lidAngleDeg > this.targetLidAngleDeg) {
      this.lidAngleDeg = Math.max(this.targetLidAngleDeg, this.lidAngleDeg - maxStep);
      this.lidState = this.lidAngleDeg <= 0.01 ? LID_STATES.CLOSED : LID_STATES.CLOSING;
      if (this.lidState === LID_STATES.CLOSED) {
        this.lidAngleDeg = 0;
      }
    }

    // 3. Xử lý cảm biến phát hiện tay (nếu không lỗi cảm biến)
    if (!this.sensorError) {
      this.handSampleAccumMs += dtMs;
      while (this.handSampleAccumMs >= this.config.sampleIntervalMs) {
        this.handSampleAccumMs -= this.config.sampleIntervalMs;
        this._sampleHandSensor(this.config.sampleIntervalMs);
      }
    }

    // 4. Kiểm soát độ ổn định nắp đóng và chu kỳ đo mức rác
    if (this.sensorError) {
      this.measurementStatus = MEASUREMENT_STATUS.SENSOR_ERROR;
      return;
    }

    if (this.lidState === LID_STATES.CLOSED && this.lidAngleDeg <= 0.01) {
      this.lidClosedStableMs += dtMs;
      if (this.lidClosedStableMs >= this.config.lidClosedStableMs) {
        this.measurementStatus = MEASUREMENT_STATUS.VALID;
        this.fillSampleAccumMs += dtMs;
        while (this.fillSampleAccumMs >= this.config.sampleIntervalMs) {
          this.fillSampleAccumMs -= this.config.sampleIntervalMs;
          this._pushFillSample(this._computeTrueFillDistanceCm());
        }
      } else {
        this.measurementStatus = MEASUREMENT_STATUS.WAITING_LID_STABLE;
        this.fillSampleAccumMs = 0;
      }
    } else {
      // Nắp chưa đóng ổn định -> đặt lại bộ đếm ổn định, tuyệt đối không cập nhật số đo tức thời
      this.lidClosedStableMs = 0;
      this.fillSampleAccumMs = 0;
      this.measurementStatus = MEASUREMENT_STATUS.PAUSED_LID_OPEN;
    }
  }

  _sampleHandSensor(stepMs) {
    const inRange = this.handPresent && this.handDistanceCm <= this.config.handTriggerCm;

    if (inRange) {
      this.consecutiveHandHits += 1;
      this.handLeaveElapsedMs = 0;

      if (!this.handDetected && this.consecutiveHandHits >= this.config.handConsecutiveSamples) {
        this.handDetected = true;
        this.manualHoldOpen = false;
        this.remoteHoldRemainingMs = 0;
        this.publishPending = true;
        if (this.lidState !== LID_STATES.OPEN && this.lidState !== LID_STATES.OPENING) {
          this._startOpenLid('Phát hiện tay qua 2 mẫu liên tiếp (≤ 20 cm)');
        } else {
          this._emit('Cảm biến tay', `Giữ nắp mở (khoảng cách ${this.handDistanceCm.toFixed(1)} cm)`);
        }
      }
    } else {
      this.consecutiveHandHits = 0;
      if (this.handDetected) {
        this.handLeaveElapsedMs += stepMs;
        if (this.handLeaveElapsedMs >= this.config.handLeaveTimeoutMs) {
          this.handDetected = false;
          this.handLeaveElapsedMs = 0;
          this.publishPending = true;
          if (!this.manualHoldOpen && (this.lidState === LID_STATES.OPEN || this.lidState === LID_STATES.OPENING)) {
            this._startCloseLid(`Tay rời đi liên tục ${(this.config.handLeaveTimeoutMs / 1000).toFixed(1)} giây`);
          }
        }
      }
    }
  }

  _startOpenLid(reason) {
    const wasClosed = this.lidState === LID_STATES.CLOSED || this.lidState === LID_STATES.CLOSING;
    this.targetLidAngleDeg = this.config.lidMaxAngleDeg;
    if (this.lidAngleDeg < this.targetLidAngleDeg) {
      this.lidState = LID_STATES.OPENING;
    } else {
      this.lidState = LID_STATES.OPEN;
    }
    this.lidClosedStableMs = 0;
    this.measurementStatus = MEASUREMENT_STATUS.PAUSED_LID_OPEN;
    // Xóa bộ đệm lọc trung vị khi nắp mở để không trộn mẫu cũ/mới (giống 12_Demo_Wokwi_74HC595)
    if (wasClosed) {
      this.rawFillSamples = [];
      this.publishPending = true;
    }
    this._emit('Mở nắp', reason);
  }

  _startCloseLid(reason) {
    const wasOpen = this.lidState === LID_STATES.OPEN || this.lidState === LID_STATES.OPENING;
    this.targetLidAngleDeg = 0;
    if (this.lidAngleDeg > 0) {
      this.lidState = LID_STATES.CLOSING;
    } else {
      this.lidState = LID_STATES.CLOSED;
    }
    if (wasOpen) {
      this.rawFillSamples = [];
      this.publishPending = true;
    }
    this._emit('Đóng nắp', reason);
  }

  // --- Các thao tác tương tác từ UI hoặc lệnh MQTT ---

  approachHand(distanceCm = this.config.handApproachDistanceCm) {
    this.handPresent = true;
    this.handDistanceCm = clamp(distanceCm, 2, this.config.handTriggerCm);
    this._emit('Đưa tay tới', `Bàn tay tiến vào vùng ${this.handDistanceCm.toFixed(1)} cm trước HC-SR04`);
  }

  leaveHand() {
    this.handPresent = false;
    this.handDistanceCm = this.config.handIdleDistanceCm;
    this._emit('Rời tay', 'Bàn tay rời khỏi vùng cảm biến');
  }

  addTrash(deltaPct = 15) {
    const prev = this.physicalFillPct;
    this.physicalFillPct = clamp(this.physicalFillPct + deltaPct, 0, 100);
    this.trashDropCounter += 1;
    const note =
      this.lidState === LID_STATES.CLOSED
        ? 'Rác tăng bên trong; số đo cập nhật theo chu kỳ hợp lệ khi nắp đóng ổn định'
        : 'Túi rác rơi vào khoang chứa; số đo sẽ cập nhật sau khi nắp đóng ổn định ≥ 1 giây';
    this._emit('Thêm rác', `Mức thực tế ${prev.toFixed(0)}% → ${this.physicalFillPct.toFixed(0)}%. ${note}`);
  }

  setPhysicalFill(pct) {
    this.physicalFillPct = clamp(pct, 0, 100);
    this.trashDropCounter += pct > 0 ? 1 : 0;
    this._emit('Đặt mức rác', `Mức rác vật lý = ${this.physicalFillPct}% (chờ chu kỳ đo hợp lệ cập nhật cảm biến)`);
  }

  fillTo95() {
    this.physicalFillPct = 95;
    this.trashDropCounter += 1;
    this._emit('Làm đầy 95%', 'Đặt mức rác thực tế lên 95%');
  }

  collectTrash() {
    this.physicalFillPct = 0;
    const isClosedStable =
      this.lidState === LID_STATES.CLOSED &&
      this.lidClosedStableMs >= this.config.lidClosedStableMs &&
      !this.sensorError;
    if (isClosedStable) {
      this._emit('Thu gom', 'Đã dọn sạch thùng rác (mức thực tế 0%), đang cập nhật lại cảm biến...');
    } else if (this.sensorError) {
      this._emit('Thu gom', 'Đã dọn sạch rác (0%), nhưng cảm biến đang báo lỗi nên chưa cập nhật số đo.', 'warn');
    } else {
      this._emit(
        'Thu gom',
        'Đã dọn sạch rác (0%). Vì nắp đang mở/chưa ổn định, cảm biến giữ số đo và cảnh báo cũ cho tới khi đóng nắp ổn định ≥ 1 giây.',
        'warn'
      );
    }
  }

  openLid(manual = true, holdMs = 0) {
    if (manual) {
      this.manualHoldOpen = true;
      this.remoteHoldRemainingMs = holdMs > 0 ? holdMs : 0;
    }
    this._startOpenLid(
      holdMs > 0
        ? `Mở nắp theo lệnh điều khiển (giữ ${(holdMs / 1000).toFixed(0)}s)`
        : manual
          ? 'Mở nắp theo lệnh điều khiển'
          : 'Mở nắp tự động'
    );
    return { ok: true, status: 'ok', message: holdMs > 0 ? `nap mo ${(holdMs / 1000).toFixed(0)} s` : 'nap da mo' };
  }

  closeLid() {
    // Quy tắc an toàn: từ chối đóng nắp khi còn người/tay trước cảm biến
    const hasPerson =
      this.handDetected || (this.handPresent && this.handDistanceCm <= this.config.handTriggerCm && !this.sensorError);
    if (hasPerson) {
      const msg = 'co tay truoc cam bien - khong dong';
      this._emit('Đóng nắp (Bị từ chối)', 'Từ chối đóng nắp: vẫn còn tay/người trước cảm biến', 'warn');
      return { ok: false, status: 'rejected', reason: 'HAND_PRESENT', message: msg };
    }
    this.manualHoldOpen = false;
    this.remoteHoldRemainingMs = 0;
    this._startCloseLid('Đóng nắp theo lệnh điều khiển');
    return { ok: true, status: 'ok', message: 'nap da dong' };
  }

  setSensorError(enabled) {
    const next = Boolean(enabled);
    if (next !== this.sensorError) {
      this.publishPending = true;
    }
    this.sensorError = next;
    if (this.sensorError) {
      this.measurementStatus = MEASUREMENT_STATUS.SENSOR_ERROR;
      this._emit('Lỗi cảm biến', 'Kích hoạt trạng thái lỗi cảm biến siêu âm', 'error');
    } else {
      this._emit('Khôi phục cảm biến', 'Cảm biến hoạt động lại bình thường');
    }
  }

  setConnectionLost(lost) {
    this.connectionLost = Boolean(lost);
    this._emit(
      this.connectionLost ? 'Mất kết nối' : 'Kết nối lại',
      this.connectionLost ? 'Mô phỏng mất kết nối mạng/MQTT (logic cục bộ vẫn chạy)' : 'Đã khôi phục kênh kết nối',
      this.connectionLost ? 'warn' : 'info'
    );
  }

  recover() {
    const hadError = this.sensorError || this.connectionLost;
    if (this.sensorError) this.publishPending = true;
    this.sensorError = false;
    this.connectionLost = false;
    if (this.lidState === LID_STATES.CLOSED && this.lidClosedStableMs >= this.config.lidClosedStableMs) {
      this.measurementStatus = MEASUREMENT_STATUS.VALID;
    }
    this._emit('Khôi phục', hadError ? 'Đã xóa lỗi cảm biến và khôi phục trạng thái kết nối' : 'Hệ thống đang ổn định');
  }

  /**
   * Kiểm tra đã đến lúc phát telemetry theo quy tắc firmware chưa:
   * - Gửi ngay khi có thay đổi trạng thái (tối đa 1 lần / minPublishGapMs)
   * - Hoặc gửi heartbeat định kỳ mỗi telemetryIntervalMs (10s)
   */
  dueTelemetryReason() {
    if (this.publishPending && this.uptimeMs - this.lastPublishUptimeMs >= this.config.minPublishGapMs) {
      return 'change';
    }
    if (this.uptimeMs - this.lastHeartbeatUptimeMs >= this.config.telemetryIntervalMs) {
      return 'periodic';
    }
    return null;
  }

  markTelemetryPublished() {
    this.publishPending = false;
    this.lastPublishUptimeMs = this.uptimeMs;
    this.lastHeartbeatUptimeMs = this.uptimeMs;
    if (!this.sensorError && this.measuredFillPct !== null) {
      this.lastReportedFill = this.measuredFillPct;
    }
  }

  /**
   * Nạp trực tiếp dữ liệu từ thiết bị thật (ESP32/Wokwi) khi ở chế độ Digital Twin.
   * Tương thích cả schema chuẩn dự án (`lid_status`, `warning`, `sensor_ok`) lẫn alias phụ.
   * Không tự sinh hay phát ngược telemetry.
   */
  applyExternalTelemetry(payload) {
    if (!payload || typeof payload !== 'object') return;

    const fill = payload.fill_level ?? payload.fill_pct ?? payload.fill ?? payload.fillLevel;
    const dist = payload.distance_cm ?? payload.distance ?? payload.distanceCm;
    const lidStateRaw = payload.lid_status ?? payload.lid_state ?? payload.lidState ?? payload.lid;
    const lidAngleRaw = payload.lid_angle ?? payload.lidAngle;
    const handRaw = payload.hand_detected ?? payload.handDetected ?? payload.hand;
    const warnRaw = payload.warning ?? payload.alert ?? payload.alertActive;
    const sensorOkRaw = payload.sensor_ok;
    const sensorErrRaw = payload.sensor_error ?? payload.sensorError ?? payload.error;
    const ledRaw = payload.led_count ?? payload.ledCount;

    if (typeof sensorOkRaw === 'boolean') {
      this.sensorError = !sensorOkRaw;
      this.measurementStatus = this.sensorError ? MEASUREMENT_STATUS.SENSOR_ERROR : MEASUREMENT_STATUS.VALID;
    } else if (typeof sensorErrRaw === 'boolean') {
      this.sensorError = sensorErrRaw;
      this.measurementStatus = this.sensorError ? MEASUREMENT_STATUS.SENSOR_ERROR : MEASUREMENT_STATUS.VALID;
    }

    if (typeof fill === 'number' && !Number.isNaN(fill)) {
      this.measuredFillPct = clamp(Math.round(fill), 0, 100);
      this.physicalFillPct = this.measuredFillPct;
      this.ledCount = typeof ledRaw === 'number' ? clamp(Math.round(ledRaw), 0, 8) : computeLedCount(this.measuredFillPct);
    }

    if (typeof dist === 'number' && !Number.isNaN(dist) && dist >= 0) {
      this.measuredDistanceCm = Math.round(dist * 10) / 10;
    }

    if (typeof handRaw === 'boolean') {
      this.handDetected = handRaw;
      this.handPresent = handRaw;
      this.handDistanceCm = handRaw ? this.config.handApproachDistanceCm : this.config.handIdleDistanceCm;
    }

    if (typeof lidStateRaw === 'string') {
      const normalized = lidStateRaw.toUpperCase();
      if (normalized === 'OPEN' || normalized === 'OPENING') {
        this.targetLidAngleDeg = typeof lidAngleRaw === 'number' ? lidAngleRaw : this.config.lidMaxAngleDeg;
        this.lidState = LID_STATES.OPENING;
      } else if (normalized === 'CLOSED' || normalized === 'CLOSING') {
        this.targetLidAngleDeg = typeof lidAngleRaw === 'number' ? lidAngleRaw : 0;
        this.lidState = LID_STATES.CLOSING;
      }
    } else if (typeof lidAngleRaw === 'number') {
      this.targetLidAngleDeg = clamp(lidAngleRaw, 0, this.config.lidMaxAngleDeg);
    }

    if (typeof warnRaw === 'boolean') {
      this.alertActive = warnRaw;
    } else if (typeof fill === 'number') {
      if (this.measuredFillPct >= this.config.alertOnPct) this.alertActive = true;
      else if (this.measuredFillPct < this.config.alertOffPct) this.alertActive = false;
    }
  }

  /**
   * Trả về snapshot chuẩn để render 3D, cập nhật UI và phát MQTT telemetry.
   */
  getSnapshot() {
    return {
      physicalFillPct: this.physicalFillPct,
      measuredFillPct: this.sensorError ? null : this.measuredFillPct,
      measuredDistanceCm: this.sensorError ? null : this.measuredDistanceCm,
      ledCount: this.sensorError ? 0 : this.ledCount,
      alertActive: this.alertActive,
      lidState: this.lidState,
      lidAngleDeg: Math.round(this.lidAngleDeg * 10) / 10,
      targetLidAngleDeg: this.targetLidAngleDeg,
      lidClosedStableMs: this.lidClosedStableMs,
      handPresent: this.handPresent,
      handDetected: this.handDetected,
      handDistanceCm: Math.round(this.handDistanceCm * 10) / 10,
      handLeaveRemainingMs:
        this.handDetected && !this.handPresent
          ? Math.max(0, this.config.handLeaveTimeoutMs - this.handLeaveElapsedMs)
          : 0,
      measurementStatus: this.measurementStatus,
      sensorError: this.sensorError,
      connectionLost: this.connectionLost,
      trashDropCounter: this.trashDropCounter,
      uptimeSec: Math.floor(this.uptimeMs / 1000),
    };
  }

  /**
   * Tạo JSON payload chuẩn hợp đồng MQTT của dự án (`03_Firmware_ESP32` & `04_Dashboard_NodeRED`).
   */
  toTelemetryPayload(binId) {
    this.seq += 1;
    const snap = this.getSnapshot();
    const lidIsOpen = snap.lidState === LID_STATES.OPEN || snap.lidState === LID_STATES.OPENING;
    return {
      bin_id: binId,
      fill_level: snap.measuredFillPct,
      distance_cm: snap.measuredDistanceCm,
      lid_status: lidIsOpen ? 'open' : 'closed',
      lid_angle: Math.round(snap.lidAngleDeg),
      hand_detected: snap.handDetected,
      warning: snap.alertActive,
      sensor_ok: !snap.sensorError,
      led_count: snap.ledCount,
      rssi: null,
      uptime_s: snap.uptimeSec,
      ts: Math.floor(Date.now() / 1000),
      seq: this.seq,
      fw: this.config.fwVersion,
      source: 'sim3d',
      simulated: true,
    };
  }
}
