// =====================================================================
// scene.js - CẢNH 3D (Three.js r160): thùng rác, nắp, mức rác, LED, vùng cảm biến, người dùng
// Chỉ VẼ trạng thái. Mọi quyết định (mở/đóng nắp, % đầy, cảnh báo) nằm ở bin_sim.js.
// =====================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const BIN_H = 1.1, BIN_R = 0.45, ZONE_Z = 1.05, SPAWN_Z = 3.6;

export class SmartBinScene {
  constructor(container, onPick) {
    this.container = container; this.onPick = onPick;
    this.views = new Map();           // id -> view
    const w = container.clientWidth, h = container.clientHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.setSize(w, h);
    Object.assign(this.labels.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none' });
    container.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4f7fb);
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 200);
    this.camera.position.set(2.5, 5.2, 10.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(1.5, 0.6, 0.6);
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.enableDamping = true;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4d6, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(6, 10, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 14, top: 10, bottom: -8 });
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshStandardMaterial({ color: 0xe3e8ef }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    this.scene.add(ground);
    const grid = new THREE.GridHelper(60, 60, 0xc9d2de, 0xd8dee7); grid.position.y = 0.002;
    this.scene.add(grid);

    this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2();
    this.renderer.domElement.addEventListener('pointerdown', e => this._pick(e));
    window.addEventListener('resize', () => this.resize());
    this.clock = new THREE.Clock();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h); this.labels.setSize(w, h);
  }

  _pick(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const meshes = [];
    for (const v of this.views.values()) v.group.traverse(o => { if (o.isMesh) { o.userData.binId = v.id; meshes.push(o); } });
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    if (hit) this.onPick(hit.object.userData.binId);
  }

  /** Tạo một thùng. kind = 'sim' (thùng 3D điều khiển được) | 'twin' (bản sao ESP32 thật/Wokwi) */
  addBin(id, x, color, kind = 'sim') {
    const g = new THREE.Group(); g.position.set(x, 0, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(BIN_R, BIN_R * 0.85, BIN_H, 40, 1, true), bodyMat);
    body.position.y = BIN_H / 2; body.castShadow = true; g.add(body);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(BIN_R * 0.85, 40), bodyMat);
    bottom.rotation.x = -Math.PI / 2; bottom.position.y = 0.01; g.add(bottom);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(BIN_R, 0.025, 8, 48), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = BIN_H; g.add(rim);

    // Rác bên trong: chiều cao = % đầy THỰC
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x6b5b45, roughness: 1 });
    const trash = new THREE.Mesh(new THREE.CylinderGeometry(BIN_R * 0.93, BIN_R * 0.83, 1, 32), trashMat);
    trash.position.y = 0.01; trash.scale.y = 0.001; g.add(trash);

    // Nắp: bản lề ở mép sau
    const hinge = new THREE.Group(); hinge.position.set(0, BIN_H + 0.02, -BIN_R); g.add(hinge);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(BIN_R + 0.03, BIN_R + 0.03, 0.06, 40),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.75), roughness: 0.4 }));
    lid.position.set(0, 0.03, BIN_R); lid.castShadow = true; hinge.add(lid);

    // Hộp điện tử phía trước: ESP32 + HC-SR04 (2 "mắt") + LED + buzzer
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), new THREE.MeshStandardMaterial({ color: 0x1f2937 }));
    box.position.set(0, BIN_H - 0.18, BIN_R - 0.01); g.add(box);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xc0c7d1, metalness: 0.6, roughness: 0.3 });
    for (const dx of [-0.09, 0.09]) {
      const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 20), eyeMat);
      eye.rotation.x = Math.PI / 2; eye.position.set(dx, BIN_H - 0.18, BIN_R + 0.05); g.add(eye);
    }
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x5b0d0d, emissive: 0x000000 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), ledMat);
    led.position.set(0.13, BIN_H - 0.05, BIN_R + 0.01); g.add(led);
    const ledLight = new THREE.PointLight(0xff2020, 0, 1.6); ledLight.position.copy(led.position).add(new THREE.Vector3(0, 0, 0.1)); g.add(ledLight);

    // Vùng phát hiện người dùng (≤ 20 cm trên mạch thật; phóng to cho dễ nhìn)
    const zoneMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.18, depthWrite: false });
    const zone = new THREE.Mesh(new THREE.CircleGeometry(0.55, 40), zoneMat);
    zone.rotation.x = -Math.PI / 2; zone.position.set(0, 0.006, ZONE_Z); g.add(zone);
    if (kind === 'twin') zone.visible = false;

    // Vòng chọn
    const sel = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 48), new THREE.MeshBasicMaterial({ color: 0x1f3a8a, transparent: true, opacity: 0.85 }));
    sel.rotation.x = -Math.PI / 2; sel.position.y = 0.008; sel.visible = false; g.add(sel);

    // Người dùng (chỉ thùng mô phỏng)
    const person = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0xf2c6a0 }), shirt = new THREE.MeshStandardMaterial({ color: 0x2563eb });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.6, 6, 12), shirt); torso.position.y = 0.95; torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 16), skin); head.position.y = 1.55; head.castShadow = true;
    const legMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), legMat); legL.position.set(-0.08, 0.32, 0);
    const legR = legL.clone(); legR.position.x = 0.08;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.45, 4, 8), shirt); arm.position.set(0.22, 1.05, -0.12); arm.rotation.x = -0.9;
    person.add(torso, head, legL, legR, arm);
    person.position.set(0, 0, SPAWN_Z); person.rotation.y = Math.PI; person.visible = false;
    g.add(person);
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }));
    bag.visible = false; g.add(bag);

    // Nhãn nổi
    const el = document.createElement('div'); el.className = 'bin-label';
    const label = new CSS2DObject(el); label.position.set(0, BIN_H + 0.95, 0); g.add(label);

    this.scene.add(g);
    const v = { id, kind, group: g, body, bodyMat, baseColor: new THREE.Color(color), trash, hinge, ledMat, ledLight, zone, zoneMat, sel, person, legL, legR,
      bag, el, lidAngle: 0, trashH: 0, personZ: SPAWN_Z, personTarget: SPAWN_Z, onArrive: null, bagT: -1, onBag: null };
    this.views.set(id, v);
    return v;
  }

  /** Người dùng đi tới (true) hoặc đi ra (false). onArrive gọi khi tới nơi. */
  walk(id, toBin, onArrive) {
    const v = this.views.get(id); if (!v) return;
    v.person.visible = true;
    v.personTarget = toBin ? ZONE_Z + 0.35 : SPAWN_Z;
    v.onArrive = onArrive || null;
  }
  isPersonInZone(id) { const v = this.views.get(id); return !!v && v.person.visible && Math.abs(v.personZ - ZONE_Z) < 0.75; }
  dropBag(id, onDone) { const v = this.views.get(id); if (!v) return; v.bag.visible = true; v.bagT = 0; v.onBag = onDone; }
  select(id) { for (const v of this.views.values()) v.sel.visible = (v.id === id); }

  /** Cập nhật hình theo trạng thái. s = {actualFill, lidOpen, warning, online, sensorOk, hand, labelHtml} */
  apply(id, s) {
    const v = this.views.get(id); if (!v) return;
    v.state = s;
    v.el.innerHTML = s.labelHtml;
    v.el.dataset.status = s.status || '';
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1), t = this.clock.elapsedTime;
    for (const v of this.views.values()) {
      const s = v.state || {};
      // nắp quay quanh bản lề
      const target = s.lidOpen ? -1.75 : 0;
      v.lidAngle += (target - v.lidAngle) * Math.min(1, dt * 6);
      v.hinge.rotation.x = v.lidAngle;
      // mức rác
      const fh = Math.max(0.001, (s.actualFill || 0) / 100 * (BIN_H - 0.06));
      v.trashH += (fh - v.trashH) * Math.min(1, dt * 4);
      v.trash.scale.y = v.trashH; v.trash.position.y = v.trashH / 2 + 0.01;
      // LED nháy 0,5 s khi cảnh báo (giống firmware)
      const on = s.warning && Math.floor(t * 2) % 2 === 0;
      v.ledMat.emissive.setHex(on ? 0xff1a1a : 0x000000); v.ledLight.intensity = on ? 2.2 : 0;
      // màu thân: xám khi mất kết nối
      v.bodyMat.color.copy(s.online === false ? new THREE.Color(0x9aa3ae) : v.baseColor);
      // vùng cảm biến xanh lá khi có người
      v.zoneMat.color.setHex(s.hand ? 0x22c55e : 0x3b82f6); v.zoneMat.opacity = s.hand ? 0.35 : 0.18;
      // người đi bộ
      if (v.person.visible) {
        const d = v.personTarget - v.personZ, step = 1.6 * dt;
        if (Math.abs(d) <= step) {
          v.personZ = v.personTarget;
          if (v.personTarget === SPAWN_Z) v.person.visible = false;
          const cb = v.onArrive; v.onArrive = null; if (cb) cb();
        } else v.personZ += Math.sign(d) * step;
        v.person.position.z = v.personZ;
        v.person.rotation.y = d > 0 ? 0 : Math.PI;
        const swing = Math.abs(d) > step ? Math.sin(t * 9) * 0.5 : 0;
        v.legL.rotation.x = swing; v.legR.rotation.x = -swing;
      }
      // túi rác rơi vào thùng
      if (v.bagT >= 0) {
        v.bagT += dt;
        const p = Math.min(1, v.bagT / 0.7);
        v.bag.position.set(0, 1.55 - p * 1.3, ZONE_Z * (1 - p) + 0.0);
        if (p >= 1) { v.bag.visible = false; v.bagT = -1; const cb = v.onBag; v.onBag = null; if (cb) cb(); }
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
