import { describe, it, expect } from 'vitest';
import {
  SmartBinStateMachine,
  LID_STATES,
  MEASUREMENT_STATUS,
  computeLedCount,
  computeMedian,
  distanceToFillPercent,
} from '../src/sim/binStateMachine.js';

function advance(sm, totalMs, stepMs = 100) {
  for (let t = 0; t < totalMs; t += stepMs) {
    sm.tick(stepMs);
  }
}

describe('SmartBinStateMachine - Thuật toán & Hành vi thùng rác thông minh', () => {
  it('tính trung vị 5 mẫu, phần trăm và thanh 8 LED chính xác tại 0%, 50%, 95%', () => {
    expect(computeMedian([40, 10, 22, 35, 25])).toBe(25);
    expect(distanceToFillPercent(40, 40, 5)).toBe(0);
    expect(distanceToFillPercent(22.5, 40, 5)).toBe(50);
    expect(distanceToFillPercent(6.75, 40, 5)).toBe(95);

    expect(computeLedCount(0)).toBe(0);
    expect(computeLedCount(50)).toBe(4);
    expect(computeLedCount(95)).toBe(8);
  });

  it('mở nắp khi có tay <= 20 cm qua 2 mẫu liên tiếp và đóng sau 3 giây khi rời tay', () => {
    const sm = new SmartBinStateMachine();

    sm.approachHand(15);
    sm.tick(200);
    expect(sm.handDetected).toBe(false);
    expect(sm.lidState).toBe(LID_STATES.CLOSED);

    sm.tick(200);
    expect(sm.handDetected).toBe(true);
    expect([LID_STATES.OPENING, LID_STATES.OPEN]).toContain(sm.lidState);

    advance(sm, 1000, 100);
    expect(sm.lidAngleDeg).toBe(90);
    expect(sm.lidState).toBe(LID_STATES.OPEN);

    advance(sm, 4000, 200);
    expect(sm.lidState).toBe(LID_STATES.OPEN);

    sm.leaveHand();
    advance(sm, 2600, 200);
    expect(sm.lidState).toBe(LID_STATES.OPEN);

    advance(sm, 600, 200);
    expect([LID_STATES.CLOSING, LID_STATES.CLOSED]).toContain(sm.lidState);

    advance(sm, 1200, 100);
    expect(sm.lidState).toBe(LID_STATES.CLOSED);
    expect(sm.lidAngleDeg).toBe(0);
  });

  it('từ chối lệnh đóng nắp khi vẫn còn người/tay trước cảm biến', () => {
    const sm = new SmartBinStateMachine();
    sm.approachHand(12);
    advance(sm, 1200, 100);
    expect(sm.lidState).toBe(LID_STATES.OPEN);

    const res = sm.closeLid();
    expect(res.ok).toBe(false);
    expect(res.status).toBe('rejected');
    expect(sm.lidState).toBe(LID_STATES.OPEN);
  });

  it('không cập nhật số đo mức rác khi nắp đang mở; chỉ đo sau khi nắp đóng ổn định >= 1 giây', () => {
    const sm = new SmartBinStateMachine();
    sm.openLid(true);
    advance(sm, 1000, 100);
    expect(sm.lidState).toBe(LID_STATES.OPEN);

    sm.setPhysicalFill(50);
    advance(sm, 1500, 100);
    expect(sm.measurementStatus).toBe(MEASUREMENT_STATUS.PAUSED_LID_OPEN);
    expect(sm.measuredFillPct).toBe(0);

    const closeRes = sm.closeLid();
    expect(closeRes.ok).toBe(true);
    advance(sm, 1200, 100);
    expect(sm.lidState).toBe(LID_STATES.CLOSED);
    expect(sm.measuredFillPct).toBe(0);

    advance(sm, 4200, 100);
    expect(sm.measurementStatus).toBe(MEASUREMENT_STATUS.VALID);
    expect(sm.measuredFillPct).toBe(50);
    expect(sm.ledCount).toBe(4);
  });

  it('kiểm tra hysteresis cảnh báo: bật >= 90%, giữ nguyên trong [80, 90), tắt < 80%', () => {
    const sm = new SmartBinStateMachine();

    sm.setPhysicalFill(85);
    advance(sm, 5200, 200);
    expect(sm.measuredFillPct).toBe(85);
    expect(sm.alertActive).toBe(false);

    sm.fillTo95();
    advance(sm, 5200, 200);
    expect(sm.measuredFillPct).toBe(95);
    expect(sm.ledCount).toBe(8);
    expect(sm.alertActive).toBe(true);

    sm.setPhysicalFill(85);
    advance(sm, 5200, 200);
    expect(sm.measuredFillPct).toBe(85);
    expect(sm.alertActive).toBe(true);

    sm.setPhysicalFill(75);
    advance(sm, 5200, 200);
    expect(sm.measuredFillPct).toBe(75);
    expect(sm.alertActive).toBe(false);

    sm.collectTrash();
    advance(sm, 5200, 200);
    expect(sm.measuredFillPct).toBe(0);
    expect(sm.ledCount).toBe(0);
  });

  it('lỗi cảm biến có trạng thái riêng, phát telemetry chuẩn Node-RED và khôi phục hoạt động bình thường', () => {
    const sm = new SmartBinStateMachine();
    sm.setSensorError(true);
    sm.tick(200);

    const snapErr = sm.getSnapshot();
    expect(snapErr.sensorError).toBe(true);
    expect(snapErr.measuredFillPct).toBeNull();
    expect(snapErr.ledCount).toBe(0);
    expect(snapErr.measurementStatus).toBe(MEASUREMENT_STATUS.SENSOR_ERROR);

    const telErr = sm.toTelemetryPayload('BIN001');
    expect(telErr.sensor_ok).toBe(false);
    expect(telErr.fill_level).toBeNull();
    expect(telErr.lid_status).toBe('closed');
    expect(telErr.source).toBe('sim3d');
    expect(telErr.simulated).toBe(true);

    sm.approachHand(10);
    advance(sm, 400, 200);
    expect(sm.handDetected).toBe(true);
    expect(sm.lidState).toBe(LID_STATES.OPENING);

    sm.recover();
    sm.tick(200);
    const snapOk = sm.getSnapshot();
    expect(snapOk.sensorError).toBe(false);
    expect(snapOk.measuredFillPct).toBe(0);
  });

  it('Digital Twin đọc đúng schema ESP32/Wokwi (lid_status, warning, sensor_ok)', () => {
    const sm = new SmartBinStateMachine();
    sm.applyExternalTelemetry({
      bin_id: 'BIN_WOKWI_001',
      fill_level: 92,
      distance_cm: 7.8,
      lid_status: 'open',
      hand_detected: true,
      warning: true,
      sensor_ok: true,
    });

    const snap = sm.getSnapshot();
    expect(snap.measuredFillPct).toBe(92);
    expect(snap.measuredDistanceCm).toBe(7.8);
    expect(snap.targetLidAngleDeg).toBe(90);
    expect(snap.handDetected).toBe(true);
    expect(snap.alertActive).toBe(true);
    expect(snap.sensorError).toBe(false);
    expect(snap.ledCount).toBe(8);

    sm.applyExternalTelemetry({ sensor_ok: false, fill_level: null });
    expect(sm.getSnapshot().sensorError).toBe(true);
    expect(sm.getSnapshot().measuredFillPct).toBeNull();
  });
});
