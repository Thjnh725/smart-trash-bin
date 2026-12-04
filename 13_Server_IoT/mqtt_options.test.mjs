import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { brokerConnection } from './mqtt_options.mjs';

test('Cấu hình MQTT không phụ thuộc nhà cung cấp: TLS, SNI, CA, chặn broker công cộng', async () => {
  const local = brokerConnection({});
  assert.equal(local.url, 'mqtt://127.0.0.1:1883');
  assert.equal(local.local, true);
  assert.equal(local.secure, false);
  assert.deepEqual(local.options, {});

  const host = 'abc123.ala.ap-southeast-1.emqxsl.com';
  const cloud = brokerConnection({ MQTT_URL: `mqtts://${host}:8883`, MQTT_USERNAME: 'smartbin-server', MQTT_PASSWORD: 'x' });
  assert.equal(cloud.secure, true);
  assert.equal(cloud.options.rejectUnauthorized, true);
  assert.equal(cloud.options.servername, host);
  assert.equal(cloud.options.username, 'smartbin-server');
  assert.equal('ca' in cloud.options, false); // mặc định dùng kho CA của Node.js

  const directory = await mkdtemp(join(tmpdir(), 'smartbin-ca-'));
  try {
    const caFile = join(directory, 'emqxsl-ca.crt');
    await writeFile(caFile, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n');
    const withCa = brokerConnection({ MQTT_URL: `wss://${host}:8084/mqtt`, MQTT_CA_FILE: caFile });
    assert.equal(withCa.secure, true);
    assert.match(withCa.options.ca.toString(), /BEGIN CERTIFICATE/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  assert.throws(() => brokerConnection({ MQTT_URL: `mqtts://${host}:8883`, MQTT_PASSWORD: 'DIEN_MAT_KHAU_SMARTBIN_SERVER' }), /Chưa điền MQTT_PASSWORD/);
  for (const publicHost of ['broker.emqx.io', 'broker.hivemq.com', 'test.mosquitto.org']) {
    assert.throws(() => brokerConnection({ MQTT_URL: `mqtts://${publicHost}:8883` }), /công cộng/);
  }
});
