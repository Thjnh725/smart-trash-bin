import assert from 'node:assert/strict';
import test from 'node:test';
import { BinSim } from '../09_Mo_Phong_3D/src/bin_sim.js';

test('Bản 3D cũ đo khi nắp đã đóng, giữ cảnh báo cho đến khi mức đầy dưới 80%', () => {
  const bin = new BinSim('BIN001', 1000);
  bin.tick(1000);
  assert.equal(bin.measuredFill, 0);
  bin.setHand(true, 1200);
  bin.tick(2000);
  bin.setActualFill(95);
  bin.tick(3000);
  assert.equal(bin.measuredFill, 0);

  bin.setHand(false, 3000);
  bin.tick(6000);
  bin.tick(7000);
  const full = bin.telemetry(7000);
  assert.equal(full.lid_status, 'closed');
  assert.equal(full.fill_level, 95);
  assert.equal(full.warning, true);
  bin.setActualFill(85);
  bin.tick(8000);
  assert.equal(bin.warning, true);
  bin.setActualFill(75);
  bin.tick(9000);
  assert.equal(bin.warning, false);
});

test('Lệnh giữ req_id trong phản hồi và từ chối đóng nắp khi có tay', () => {
  const bin = new BinSim('BIN002', 1000);
  bin.setHand(true, 1000);
  bin.tick(1200);
  const { response } = bin.handleCommand('{"cmd":"close_lid","req_id":"req-1"}', 1400);
  assert.equal(response.req_id, 'req-1');
  assert.equal(response.ok, false);
  assert.equal(bin.lidOpen, true);
});
