import { describe, it, expect } from 'vitest';
import {
  SmartBinMqttClient,
  MQTT_ROLES,
  MQTT_STATUS,
  buildTopics,
  parseCommandPayload,
  validateBrokerUrl,
} from '../src/mqtt/mqttClient.js';

function createFakeMqttClient() {
  const handlers = new Map();
  const published = [];
  const subscribed = [];

  return {
    published,
    subscribed,
    on(event, fn) {
      handlers.set(event, fn);
    },
    emit(event, ...args) {
      const fn = handlers.get(event);
      if (fn) fn(...args);
    },
    subscribe(topic, opts, cb) {
      subscribed.push({ topic, opts });
      cb?.(null);
    },
    publish(topic, payload, opts) {
      published.push({ topic, payload, opts });
    },
    end() {},
  };
}

describe('SmartBinMqttClient - Hợp đồng MQTT & Tách vai trò Digital Twin', () => {
  it('kiểm tra URL WebSocket ws:// và wss:// hợp lệ', () => {
    expect(validateBrokerUrl('ws://127.0.0.1:8083/mqtt').valid).toBe(true);
    expect(validateBrokerUrl('wss://broker.hivemq.com:8884/mqtt').valid).toBe(true);
    expect(validateBrokerUrl('mqtt://broker.hivemq.com:1883').valid).toBe(false);
    expect(validateBrokerUrl('').valid).toBe(false);
  });

  it('tạo đúng 4 topic theo hợp đồng smartbin/<id>/* và parse cả lệnh chữ trơn lẫn JSON', () => {
    expect(buildTopics('BIN001')).toEqual({
      telemetry: 'smartbin/BIN001/telemetry',
      availability: 'smartbin/BIN001/availability',
      cmd: 'smartbin/BIN001/cmd',
      response: 'smartbin/BIN001/response',
    });

    expect(parseCommandPayload('ping')).toEqual({ cmd: 'ping', req_id: '', params: {} });
    expect(parseCommandPayload('{"cmd":"open_lid","req_id":"r42"}')).toEqual({
      cmd: 'open_lid',
      req_id: 'r42',
      params: {},
    });
  });

  it('chặn Thiết bị mô phỏng dùng trùng mã thiết bị thật BIN_REAL_* hoặc BIN_WOKWI_*', () => {
    const client = new SmartBinMqttClient();
    const okReal = client.connect({ url: 'ws://127.0.0.1:8083/mqtt', binId: 'BIN_REAL_001', role: MQTT_ROLES.SIMULATED });
    const okWokwi = client.connect({ url: 'ws://127.0.0.1:8083/mqtt', binId: 'BIN_WOKWI_001', role: MQTT_ROLES.SIMULATED });
    expect(okReal).toBe(false);
    expect(okWokwi).toBe(false);
    expect(client.status).toBe(MQTT_STATUS.ERROR);
  });

  it('không giả lập kết nối thành công nếu broker chưa phản hồi connect hoặc lỗi', () => {
    let fake;
    const client = new SmartBinMqttClient({
      connectFn: () => {
        fake = createFakeMqttClient();
        return fake;
      },
    });

    client.connect({ url: 'ws://127.0.0.1:8083/mqtt', binId: 'BIN001', role: MQTT_ROLES.SIMULATED });
    expect(client.status).toBe(MQTT_STATUS.CONNECTING);
    expect(client.isConnected()).toBe(false);

    fake.emit('error', new Error('ECONNREFUSED'));
    expect(client.status).toBe(MQTT_STATUS.ERROR);
    expect(client.isConnected()).toBe(false);
  });

  it('Digital Twin nhận telemetry từ thiết bị thật, gửi lệnh không retained và KHÔNG được phát telemetry giả', () => {
    let fake;
    let receivedTelemetry = null;
    const client = new SmartBinMqttClient({
      connectFn: (_url, opts) => {
        expect(opts.will).toBeUndefined();
        fake = createFakeMqttClient();
        return fake;
      },
      onTelemetry: (p) => {
        receivedTelemetry = p;
      },
    });

    client.connect({ url: 'wss://broker.hivemq.com:8884/mqtt', binId: 'BIN_REAL_001', role: MQTT_ROLES.TWIN });
    fake.emit('connect');
    expect(client.isConnected()).toBe(true);

    expect(() => client.publishTelemetry({ fill_level: 50 })).toThrow();
    expect(() => client.publishAvailability('online')).toThrow();

    fake.emit('message', 'smartbin/BIN_REAL_001/telemetry', JSON.stringify({ fill_level: 72, lid_status: 'closed' }));
    expect(receivedTelemetry).toEqual({ fill_level: 72, lid_status: 'closed' });

    const reqId = client.sendCommand('open_lid');
    expect(reqId).toBeTruthy();
    const cmdPub = fake.published.find((p) => p.topic === 'smartbin/BIN_REAL_001/cmd');
    expect(cmdPub).toBeTruthy();
    expect(cmdPub.opts.retain).toBe(false);
    expect(JSON.parse(cmdPub.payload).req_id).toBe(reqId);
  });

  it('Thiết bị mô phỏng có Last Will, phát telemetry retained, nhận cả cmd chữ trơn & JSON và trả response đúng req_id', () => {
    let fake;
    const cmds = [];
    const client = new SmartBinMqttClient({
      connectFn: (_url, opts) => {
        expect(opts.will).toEqual({
          topic: 'smartbin/BIN001/availability',
          payload: 'offline',
          qos: 1,
          retain: true,
        });
        fake = createFakeMqttClient();
        return fake;
      },
      onCommand: (cmd) => {
        cmds.push(cmd);
      },
    });

    client.connect({ url: 'ws://127.0.0.1:8083/mqtt', binId: 'BIN001', role: MQTT_ROLES.SIMULATED });
    fake.emit('connect');

    const availPub = fake.published.find((p) => p.topic === 'smartbin/BIN001/availability');
    expect(availPub.payload).toBe('online');

    client.publishTelemetry({ bin_id: 'BIN001', fill_level: 50, lid_status: 'closed' });
    const telPub = fake.published.find((p) => p.topic === 'smartbin/BIN001/telemetry');
    expect(telPub.opts.retain).toBe(true);

    fake.emit('message', 'smartbin/BIN001/cmd', 'ping');
    fake.emit('message', 'smartbin/BIN001/cmd', JSON.stringify({ req_id: 'abc123', cmd: 'open_lid' }));
    expect(cmds[0].cmd).toBe('ping');
    expect(cmds[1].req_id).toBe('abc123');

    client.publishResponse({ req_id: 'abc123', ok: true, cmd: 'open_lid', detail: 'nap mo 10 s' });
    const respPub = fake.published.find((p) => p.topic === 'smartbin/BIN001/response');
    expect(respPub.opts.retain).toBe(false);
    expect(JSON.parse(respPub.payload)).toEqual({
      bin_id: 'BIN001',
      req_id: 'abc123',
      cmd: 'open_lid',
      ok: true,
      detail: 'nap mo 10 s',
    });
  });
});
