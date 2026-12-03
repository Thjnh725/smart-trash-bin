export class DeviceSession {
  constructor({ binId, password, send, uptime, onResult }) {
    Object.assign(this, { binId, password, send, uptime, onResult });
    this.key = '';
    this.reqId = globalThis.crypto.randomUUID();
    this.commands = new Set();
  }

  start() {
    this.authenticate();
    this.timer = setInterval(() => {
      if (Date.now() >= this.nextAuth) this.authenticate();
      if (this.key && Date.now() >= this.nextBeat) this.heartbeat();
    }, 1000);
  }

  stop() {
    clearInterval(this.timer);
    this.key = '';
  }

  authenticate() {
    this.send('auth/request', { bin_id: this.binId, req_id: this.reqId, password: this.password });
    this.nextAuth = Date.now() + (this.key ? 30_000 : 5000);
  }

  heartbeat() {
    this.send('keep_alive', { bin_id: this.binId, key: this.key, uptime_s: this.uptime() });
    this.nextBeat = Date.now() + 10_000;
  }

  authResult(result) {
    if (result?.req_id !== this.reqId) return;
    const previous = this.key;
    this.key = result.ok === true && /^[0-9a-f]{48}$/.test(result.key) ? result.key : '';
    this.nextAuth = Date.now() + (this.key ? 30_000 : 5000);
    if (this.key && this.key !== previous) this.heartbeat();
    if (this.key !== previous || !this.key) this.onResult?.(Boolean(this.key));
  }

  accepts(command) {
    if (!this.key || command?.key !== this.key || typeof command?.req_id !== 'string' || !command.req_id || this.commands.has(command.req_id)) return false;
    if (this.commands.size >= 32) this.commands.delete(this.commands.values().next().value);
    this.commands.add(command.req_id);
    return true;
  }
}
