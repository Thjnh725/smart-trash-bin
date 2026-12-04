import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { disposeObject3D } from './sceneManager.js';
import { LID_STATES, MEASUREMENT_STATUS } from '../sim/binStateMachine.js';

/**
 * Tạo CanvasTexture cho nhãn PCB hoặc chữ ký hiệu trên linh kiện.
 */
function makeTextTexture(title, subtitle = '', bg = '#132a4a', fg = '#e2e8f0', accent = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  ctx.fillStyle = fg;
  ctx.font = 'bold 30px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, subtitle ? 48 : 64);

  if (subtitle) {
    ctx.fillStyle = accent;
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText(subtitle, canvas.width / 2, 88);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo nhãn CSS2D có lớp inner để dịch tránh đè chéo trên màn hình mà không phá transform của CSS2DRenderer.
 */
function createTag(text, subText = '', variant = 'component') {
  const el = document.createElement('div');
  el.className = `label-3d label-3d--${variant}`;
  const inner = document.createElement('div');
  inner.className = 'label-3d-inner';
  inner.innerHTML = subText
    ? `<strong>${text}</strong><span>${subText}</span>`
    : `<strong>${text}</strong>`;
  el.appendChild(inner);
  const obj = new CSS2DObject(el);
  obj.userData.innerEl = inner;
  return obj;
}

/**
 * Tạo đường dẫn dây điện đi vuông góc có bo góc mềm theo nẹp dây (tránh vắt chéo lơ lửng).
 */
function createWire(waypoints, colorHex, radius = 0.085, cornerRadius = 0.65) {
  const pts = waypoints.map((p) => new THREE.Vector3(...p));
  const rounded = [pts[0]];

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const dIn = curr.clone().sub(prev);
    const dOut = next.clone().sub(curr);
    const lenIn = dIn.length();
    const lenOut = dOut.length();
    const r = Math.min(cornerRadius, lenIn * 0.4, lenOut * 0.4);

    if (r > 0.05) {
      dIn.normalize();
      dOut.normalize();
      const pBefore = curr.clone().addScaledVector(dIn, -r);
      const pAfter = curr.clone().addScaledVector(dOut, r);
      rounded.push(pBefore, curr.clone().lerp(pBefore.clone().add(pAfter).multiplyScalar(0.5), 0.35), pAfter);
    } else {
      rounded.push(curr);
    }
  }
  rounded.push(pts[pts.length - 1]);

  const curve = new THREE.CatmullRomCurve3(rounded, false, 'centripetal', 0.25);
  const geo = new THREE.TubeGeometry(curve, Math.max(24, rounded.length * 6), radius, 7, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.42,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Mô hình 3D thủ công (procedural Three.js) cho Smart Trash Bin.
 * Quy ước: 1 đơn vị Three.js = 1 cm. Tâm đáy thùng đặt tại (0, 0, 0); +Z là mặt trước.
 */
export class SmartBinModel {
  constructor(scene, config) {
    this.scene = scene;
    this.config = config;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.bodyMode = 'solid'; // 'solid' | 'transparent' | 'cutaway'
    this.exploded = false;
    this.explodeFactor = 0;
    this.labelsVisible = true;
    this.wiresVisible = true;
    this.dimensionsVisible = true;

    this._pulseTime = 0;
    this._lastDropCounter = 0;
    this._fallingBagAnim = null;

    this._build();
  }

  rebuild(newConfig) {
    this.config = newConfig;
    disposeObject3D(this.root);
    this.root.clear();
    this._build();
    this.setBodyMode(this.bodyMode);
    this.setLabelsVisible(this.labelsVisible);
    this.setWiresVisible(this.wiresVisible);
    this.setDimensionsVisible(this.dimensionsVisible);
  }

  _registerExplodable(group, offsetVec) {
    group.userData.basePos = group.position.clone();
    group.userData.explodeOffset = new THREE.Vector3(...offsetVec);
    this.explodableGroups.push(group);
  }

  /**
   * Gắn nhãn trực tiếp vào nhóm linh kiện kèm đường dẫn (leader line) vươn ra ngoài.
   * Nhờ gắn vào parentGroup nên nhãn tự động di chuyển theo linh kiện khi mở nắp hoặc tách linh kiện.
   */
  _attachComponentLabel(parentGroup, anchorLocal, offsetLocal, title, sub, options = {}) {
    const labelGroup = new THREE.Group();
    parentGroup.add(labelGroup);

    const anchor = new THREE.Vector3(...anchorLocal);
    const labelPos = anchor.clone().add(new THREE.Vector3(...offsetLocal));

    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    dot.position.copy(anchor);
    labelGroup.add(dot);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([anchor, labelPos]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    const leaderLine = new THREE.Line(lineGeo, lineMat);
    labelGroup.add(leaderLine);

    const tag = createTag(title, sub, 'component');
    tag.position.copy(labelPos);
    labelGroup.add(tag);

    this.componentLabels.push({
      labelGroup,
      dot,
      leaderLine,
      tag,
      insideLid: Boolean(options.insideLid),
    });
  }

  _build() {
    const c = this.config;
    const W = c.widthCm;
    const D = c.depthCm;
    const H = c.heightCm;
    const t = c.wallThicknessCm;
    const lidT = c.lidThicknessCm;
    const overhang = c.lidOverhangCm;

    this.explodableGroups = [];
    this.shellMaterials = [];
    this.cutawayRemovableMeshes = [];
    this.componentLabels = [];

    // 1. Thân thùng (rỗng ruột, có cửa sổ mặt cắt bên phải và mặt trước)
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.52,
      metalness: 0.18,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x293548,
      roughness: 0.45,
      metalness: 0.25,
    });
    const cutawayPanelMat = shellMat.clone();
    this.shellMaterials.push(shellMat, frameMat, cutawayPanelMat);

    const bottom = new THREE.Mesh(new THREE.BoxGeometry(W, t, D), frameMat);
    bottom.position.set(0, t / 2, 0);
    bottom.castShadow = true;
    bottom.receiveShadow = true;
    this.bodyGroup.add(bottom);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * t, H - t, t), shellMat);
    backWall.position.set(0, (H + t) / 2, -D / 2 + t / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.bodyGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(t, H - t, D), shellMat);
    leftWall.position.set(-W / 2 + t / 2, (H + t) / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    this.bodyGroup.add(leftWall);

    const rightBottomLip = new THREE.Mesh(new THREE.BoxGeometry(t, 4, D), frameMat);
    rightBottomLip.position.set(W / 2 - t / 2, 2 + t, 0);
    this.bodyGroup.add(rightBottomLip);

    const rightTopBeam = new THREE.Mesh(new THREE.BoxGeometry(t, 4, D), frameMat);
    rightTopBeam.position.set(W / 2 - t / 2, H - 2, 0);
    this.bodyGroup.add(rightTopBeam);

    const rightWindow = new THREE.Mesh(new THREE.BoxGeometry(t, Math.max(4, H - 8 - t), D - 3), cutawayPanelMat);
    rightWindow.position.set(W / 2 - t / 2, (H + t) / 2, 0);
    rightWindow.castShadow = true;
    this.bodyGroup.add(rightWindow);
    this.cutawayRemovableMeshes.push(rightWindow);

    // Mặt trước: dải trên cùng chứa cụm LED/Buzzer, một thanh giằng ngang, phần dưới là cửa sổ mặt cắt
    const frontBeamY = H * 0.72; // thanh giằng (trước đây gắn cảm biến tay, nay cảm biến ở trên đỉnh)
    const topBandHeight = 6.8;
    const frontTopBand = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * t, topBandHeight, t), shellMat);
    frontTopBand.position.set(0, H - topBandHeight / 2, D / 2 - t / 2);
    frontTopBand.castShadow = true;
    this.bodyGroup.add(frontTopBand);

    const sensorMountBeam = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * t, 3.6, t), frameMat);
    sensorMountBeam.position.set(0, frontBeamY, D / 2 - t / 2);
    this.bodyGroup.add(sensorMountBeam);

    const frontBottomLip = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * t, 4, t), frameMat);
    frontBottomLip.position.set(0, 2 + t, D / 2 - t / 2);
    this.bodyGroup.add(frontBottomLip);

    const frontWindowH = Math.max(4, H - topBandHeight - 4 - t);
    const frontLeftPillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, frontWindowH, t), frameMat);
    frontLeftPillar.position.set(-W / 2 + t + 1.1, 4 + t + frontWindowH / 2, D / 2 - t / 2);
    this.bodyGroup.add(frontLeftPillar);

    const frontRightPillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, frontWindowH, t), frameMat);
    frontRightPillar.position.set(W / 2 - t - 1.1, 4 + t + frontWindowH / 2, D / 2 - t / 2);
    this.bodyGroup.add(frontRightPillar);

    const upperSplitY = Math.min(H - topBandHeight, frontBeamY + 1.8);
    const lowerCutH = Math.max(4, frontBeamY - 1.8 - (4 + t));
    const frontWindowLower = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(4, W - 2 * t - 4.4), lowerCutH, t),
      cutawayPanelMat
    );
    frontWindowLower.position.set(0, 4 + t + lowerCutH / 2, D / 2 - t / 2);
    frontWindowLower.castShadow = true;
    this.bodyGroup.add(frontWindowLower);
    this.cutawayRemovableMeshes.push(frontWindowLower);

    const midCutH = Math.max(0.5, H - topBandHeight - upperSplitY);
    if (midCutH > 0.6) {
      const frontWindowMid = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(4, W - 2 * t - 4.4), midCutH, t),
        cutawayPanelMat
      );
      frontWindowMid.position.set(0, upperSplitY + midCutH / 2, D / 2 - t / 2);
      this.bodyGroup.add(frontWindowMid);
      this.cutawayRemovableMeshes.push(frontWindowMid);
    }

    const rimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.3 });
    this.shellMaterials.push(rimMat);
    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.9, 1.1), rimMat);
    rimFront.position.set(0, H - 0.45, D / 2 + 0.15);
    this.bodyGroup.add(rimFront);

    // 2. Khoang chứa rác bên trong (chiều cao đồng bộ trực tiếp với hiệu chuẩn empty/full cm)
    this.linerGroup = new THREE.Group();
    this.root.add(this.linerGroup);
    this._registerExplodable(this.linerGroup, [-18, 10, 0]);

    const innerW = W - 3.2;
    const innerD = D - 3.2;

    const linerMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.7,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const linerFloor = new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.5, innerD), linerMat);
    linerFloor.position.set(0, t + 1.0, 0);
    this.linerGroup.add(linerFloor);

    const trashMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.82,
      metalness: 0.05,
    });
    this.trashMaterial = trashMat;
    this.trashBaseY = t + 1.3;
    // Mặt dưới HC-SR04 đo mức rác nằm ở độ cao H - 1.73 cm khi nắp đóng
    this.levelSensorRestY = H - 1.73;
    this.trashEmptyTopY = Math.max(this.trashBaseY + 0.2, this.levelSensorRestY - c.emptyDistanceCm);
    this.trashFullTopY = Math.min(H - 2.4, Math.max(this.trashBaseY + 5, this.levelSensorRestY - c.fullDistanceCm));

    this.trashMesh = new THREE.Mesh(new THREE.BoxGeometry(innerW - 1.0, 1, innerD - 1.0), trashMat);
    this.trashMesh.castShadow = true;
    this.trashMesh.receiveShadow = true;
    this.linerGroup.add(this.trashMesh);

    this.trashCapGroup = new THREE.Group();
    const lumpGeo = new THREE.DodecahedronGeometry(Math.min(innerW, innerD) * 0.15, 1);
    const lumpMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78 });
    this.trashCapMaterial = lumpMat;
    for (let i = 0; i < 4; i++) {
      const lump = new THREE.Mesh(lumpGeo, lumpMat);
      const angle = (i * Math.PI) / 2 + 0.4;
      lump.position.set(Math.cos(angle) * innerW * 0.18, 0.2, Math.sin(angle) * innerD * 0.18);
      lump.scale.set(1.2, 0.55, 1.0);
      this.trashCapGroup.add(lump);
    }
    this.linerGroup.add(this.trashCapGroup);

    this.fallingBagGroup = new THREE.Group();
    const bagBody = new THREE.Mesh(
      new THREE.DodecahedronGeometry(3.2, 1),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.65 })
    );
    bagBody.scale.set(1.0, 1.15, 0.95);
    const bagKnot = new THREE.Mesh(
      new THREE.ConeGeometry(1.3, 2.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.65 })
    );
    bagKnot.position.y = 3.6;
    bagKnot.rotation.z = 0.2;
    this.fallingBagGroup.add(bagBody, bagKnot);
    this.fallingBagGroup.visible = false;
    this.root.add(this.fallingBagGroup);

    // 3. Cảm biến HC-SR04 #1 phát hiện tay: trên đỉnh thùng, vành cố định nhô ra trước mép nắp, hướng lên (+Y)
    //    (giống thùng rác cảm ứng thương mại; nắp lật về phía sau nên không che chùm sóng)
    const handPos = this._handSensorPosition(W, D, H, c);
    const handNose = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.4, c.handSensorFrontOffsetCm + 1.6),
      frameMat
    );
    handNose.position.set(0, H - 0.7 + c.handSensorMountHeightCm - 0.25, D / 2 + (c.handSensorFrontOffsetCm + 1.6) / 2 - 0.2);
    handNose.castShadow = true;
    this.bodyGroup.add(handNose);

    this.handSensorMountGroup = new THREE.Group();
    this.handSensorMountGroup.position.set(handPos.x, handPos.y, handPos.z);
    this.handSensorMountGroup.rotation.x = -Math.PI / 2; // trục +Z cục bộ (mắt cảm biến) quay thành +Y: hướng lên
    this.root.add(this.handSensorMountGroup);
    this._registerExplodable(this.handSensorMountGroup, [0, 12, 8]);

    const handBracket = new THREE.Mesh(
      new THREE.BoxGeometry(5.4, 2.8, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
    );
    this.handSensorMountGroup.add(handBracket);

    this.handSensorGroup = this._createHcsr04Mesh('HAND');
    this.handSensorGroup.position.set(0, 0, 0.35);
    this.handSensorMountGroup.add(this.handSensorGroup);

    // Nón sóng siêu âm hướng thẳng lên (+Y của thế giới)
    this.handWaveCone = this._createWaveCone(0x38bdf8, 16, 5.5);
    this.handWaveCone.position.set(0, 0, 1.6);
    this.handWaveCone.rotation.x = -Math.PI / 2; // nhóm đã xoay -90° quanh X nên nón cần xoay ngược chiều để chĩa lên
    this.handSensorMountGroup.add(this.handWaveCone);

    this._attachComponentLabel(
      this.handSensorMountGroup,
      [0, 0, 1.1],
      [-14, -4, 9],
      'HC-SR04 Phát hiện tay',
      'GPIO 5/18 | Trên đỉnh, hướng lên ≤20cm'
    );

    // 4. Nắp thùng nguyên tấm có độ dày và bản lề phía sau (xoay 0°–90° quanh trục X tại y=H, z=-D/2)
    const lidW = W + overhang * 2;
    const lidD = D + overhang * 2;

    this.lidAssembly = new THREE.Group();
    this.lidAssembly.position.set(0, H, -D / 2);
    this.root.add(this.lidAssembly);
    this._registerExplodable(this.lidAssembly, [0, 18, -6]);

    const hingeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 });
    const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, W * 0.76, 16), hingeMat);
    hingePin.rotation.z = Math.PI / 2;
    this.lidAssembly.add(hingePin);

    for (const hx of [-W * 0.3, 0, W * 0.3]) {
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.2, 16), frameMat);
      knuckle.rotation.z = Math.PI / 2;
      knuckle.position.set(hx, 0, 0);
      this.lidAssembly.add(knuckle);
    }

    this.lidPivot = new THREE.Group();
    this.lidAssembly.add(this.lidPivot);

    const lidMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.36,
      metalness: 0.22,
    });
    const lidSlab = new THREE.Mesh(new THREE.BoxGeometry(lidW, lidT, lidD), lidMat);
    // Đặt mép sau nắp sát trục bản lề (z >= -overhang) để khi xoay 0..90° không xuyên thành sau
    lidSlab.position.set(0, lidT / 2, D / 2);
    lidSlab.castShadow = true;
    lidSlab.receiveShadow = true;
    this.lidPivot.add(lidSlab);

    const lidInnerLip = new THREE.Mesh(
      new THREE.BoxGeometry(W - 2.6, 0.45, D - 2.6),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45 })
    );
    lidInnerLip.position.set(0, -0.22, D / 2);
    this.lidPivot.add(lidInnerLip);

    // Tay nắm nhỏ phía trước nắp
    const lidHandle = new THREE.Mesh(
      new THREE.BoxGeometry(6.5, 0.55, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.35 })
    );
    lidHandle.position.set(0, lidT + 0.25, D - 0.6);
    this.lidPivot.add(lidHandle);

    this.lidLeverPointLocal = new THREE.Vector3(W / 2 + 1.2, 1.4, 2.8);
    const lidLeverArm = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.2, 3.8), hingeMat);
    lidLeverArm.position.set(W / 2 + 0.9, 0.9, 1.8);
    this.lidPivot.add(lidLeverArm);

    this._attachComponentLabel(
      this.lidPivot,
      [0, lidT, D * 0.45],
      [-7, 8, -5],
      'Nắp thùng + Bản lề sau',
      `Xoay 0°–${c.lidMaxAngleDeg}° quanh trục bản lề`
    );

    // 5. Cảm biến HC-SR04 #2 đo mức rác gắn mặt dưới nắp (hướng xuống -Y)
    const fillSensorLocalZ = D / 2 + c.fillSensorForwardOffsetCm;
    this.fillSensorGroup = this._createHcsr04Mesh('FILL');
    this.fillSensorGroup.position.set(0, -0.5, fillSensorLocalZ);
    this.fillSensorGroup.rotation.x = Math.PI / 2;
    this.lidPivot.add(this.fillSensorGroup);

    this.fillWaveCone = this._createWaveCone(0x22c55e, 18, 5.5);
    this.fillWaveCone.position.set(0, -1.6, fillSensorLocalZ);
    this.lidPivot.add(this.fillWaveCone);

    this._attachComponentLabel(
      this.lidPivot,
      [0, -1.0, fillSensorLocalZ],
      [-W / 2 - 7, -3, 1],
      'HC-SR04 Đo mức rác',
      'GPIO 19/21 | Dưới nắp chiếu xuống',
      { insideLid: true }
    );

    // 6. Servo SG90 & cơ cấu truyền động gần bản lề sau-phải
    this.servoGroup = new THREE.Group();
    this.servoGroup.position.set(W / 2 + 1.5, H - 5.0, -D / 2 + 2.5);
    this.root.add(this.servoGroup);
    this._registerExplodable(this.servoGroup, [12, 4, -8]);

    const servoBracket = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.8, 3.6), frameMat);
    servoBracket.position.set(-0.6, 0, 0);
    this.servoGroup.add(servoBracket);

    const sg90Mat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.35,
      transparent: true,
      opacity: 0.92,
    });
    const sg90Body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4.2, 2.6), sg90Mat);
    sg90Body.position.set(0.5, 0, 0);
    sg90Body.castShadow = true;
    this.servoGroup.add(sg90Body);

    const sg90GearCap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.0, 16), sg90Mat);
    sg90GearCap.rotation.z = Math.PI / 2;
    sg90GearCap.position.set(1.6, 1.0, 0);
    this.servoGroup.add(sg90GearCap);

    this.servoHornPivot = new THREE.Group();
    this.servoHornPivot.position.set(2.15, 1.0, 0);
    this.servoGroup.add(this.servoHornPivot);

    const hornMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.85, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
    );
    hornMesh.position.set(0, 0, 1.15);
    this.servoHornPivot.add(hornMesh);

    this.hornTipMarker = new THREE.Object3D();
    this.hornTipMarker.position.set(0, 0, 2.55);
    this.servoHornPivot.add(this.hornTipMarker);

    this.pushRodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1, 10), hingeMat);
    this.root.add(this.pushRodMesh);

    this._attachComponentLabel(
      this.servoGroup,
      [1.4, 0.8, 0],
      [9, 5, -7],
      'Servo SG90 + Tay đòn',
      'GPIO 13 (PWM)'
    );

    // 7. Bàn tay người dùng đưa tới PHÍA TRÊN HC-SR04 tay (lòng bàn tay úp xuống, cánh tay từ phía trước)
    this.handActorGroup = this._createHandActor();
    this.handActorGroup.rotation.x = -Math.PI / 2;
    const handIdle = this._handIdlePosition(handPos, c);
    this.handActorGroup.position.set(handIdle.x, handIdle.y, handIdle.z);
    this.root.add(this.handActorGroup);

    // 8. Thanh 8 LED + LED cảnh báo + Buzzer gắn dải trên mặt trước
    this.frontDisplayGroup = new THREE.Group();
    this.frontDisplayGroup.position.set(0, H - 3.4, D / 2 + 0.52);
    this.root.add(this.frontDisplayGroup);
    this._registerExplodable(this.frontDisplayGroup, [0, 4, 15]);

    const bezelMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.3 });
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(15.2, 3.2, 0.9), bezelMat);
    this.frontDisplayGroup.add(bezel);

    this.ledBarMaterials = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.3,
      });
      this.ledBarMaterials.push(mat);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.75, 0.4), mat);
      seg.position.set(-5.6 + i * 1.25, 0, 0.48);
      this.frontDisplayGroup.add(seg);
    }

    this.alertLedMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    const alertLedDome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 16), this.alertLedMat);
    alertLedDome.position.set(4.9, 0.45, 0.55);
    this.frontDisplayGroup.add(alertLedDome);

    const buzzerBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 0.85, 20),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4, metalness: 0.2 })
    );
    buzzerBody.rotation.x = Math.PI / 2;
    buzzerBody.position.set(6.55, -0.1, 0.55);
    this.frontDisplayGroup.add(buzzerBody);

    this.buzzerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.08, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0 })
    );
    this.buzzerRing.position.set(6.55, -0.1, 1.1);
    this.frontDisplayGroup.add(this.buzzerRing);

    this._attachComponentLabel(
      this.frontDisplayGroup,
      [0, 1.2, 0.6],
      [-11, 5, 8],
      'Thanh 8 LED + Cảnh báo + Còi',
      '74HC595 Q0..Q7 | GPIO 27, 14'
    );

    // 9. Khối mạch điện tử hông phải (ESP32, 74HC595N, Nguồn 5V)
    this.electronicsGroup = new THREE.Group();
    this.electronicsGroup.position.set(W / 2 + 1.0, H * 0.52, -D * 0.16);
    this.root.add(this.electronicsGroup);
    this._registerExplodable(this.electronicsGroup, [15, 0, 0]);

    const carrierPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 19.0, 14.2),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 })
    );
    carrierPlate.castShadow = true;
    this.electronicsGroup.add(carrierPlate);

    const carrierRim = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 19.4, 14.6),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.4 })
    );
    carrierRim.position.x = -0.08;
    this.electronicsGroup.add(carrierRim);

    const goldPinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });

    const espGroup = new THREE.Group();
    espGroup.position.set(0.6, 4.6, -2.4);
    this._registerExplodable(espGroup, [5, 2, -2]);
    const espPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 7.2, 3.8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
    );
    const espShieldTex = makeTextTexture('ESP32', 'WROOM-32', '#cbd5e1', '#0f172a', '#334155');
    const espShield = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 2.8, 2.5),
      new THREE.MeshStandardMaterial({ map: espShieldTex, metalness: 0.65, roughness: 0.3 })
    );
    espShield.position.set(0.32, 1.5, 0);
    const espUsb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 1.2), hingeMat);
    espUsb.position.set(0.28, -3.2, 0);
    const espHeaderL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.8, 0.35), goldPinMat);
    espHeaderL.position.set(0.22, -0.3, -1.55);
    const espHeaderR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.8, 0.35), goldPinMat);
    espHeaderR.position.set(0.22, -0.3, 1.55);
    espGroup.add(espPcb, espShield, espUsb, espHeaderL, espHeaderR);
    this.electronicsGroup.add(espGroup);

    this._attachComponentLabel(
      espGroup,
      [0.6, 1.5, 0],
      [9.5, 3.5, -5.0],
      'ESP32 DevKit v1',
      'Vi điều khiển trung tâm'
    );

    const shiftGroup = new THREE.Group();
    shiftGroup.position.set(0.6, -4.4, -2.4);
    this._registerExplodable(shiftGroup, [5, -2, -2]);
    const shiftTex = makeTextTexture('74HC595', '8-BIT SHIFT', '#065f46', '#ecfdf5', '#34d399');
    const shiftPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 5.4, 3.6),
      new THREE.MeshStandardMaterial({ map: shiftTex, roughness: 0.45 })
    );
    const shiftIc = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 2.8, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.5 })
    );
    shiftIc.position.set(0.3, 0, 0);
    const shiftHeader = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 2.8), goldPinMat);
    shiftHeader.position.set(0.22, 2.3, 0);
    shiftGroup.add(shiftPcb, shiftIc, shiftHeader);
    this.electronicsGroup.add(shiftGroup);

    this._attachComponentLabel(
      shiftGroup,
      [0.6, 0, 0],
      [9.5, -5.0, -5.5],
      'IC 74HC595N',
      'DS 23 / SHCP 22 / STCP 25'
    );

    const psuGroup = new THREE.Group();
    psuGroup.position.set(0.85, -2.2, 3.8);
    this._registerExplodable(psuGroup, [5, 0, 4]);
    const psuTex = makeTextTexture('5V DC', 'POWER IN', '#7f1d1d', '#fef2f2', '#f87171');
    const psuBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 6.2, 3.8),
      new THREE.MeshStandardMaterial({ map: psuTex, roughness: 0.4 })
    );
    const psuTerminal = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.1, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.4 })
    );
    psuTerminal.position.set(0.45, 2.9, 0);
    const psuLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.5 })
    );
    psuLed.position.set(0.65, 2.0, 0);
    psuGroup.add(psuBox, psuTerminal, psuLed);
    this.electronicsGroup.add(psuGroup);

    this._attachComponentLabel(
      psuGroup,
      [0.8, 0, 0.5],
      [9.5, -1.0, 6.0],
      'Nguồn 5V DC',
      'VIN 5V & 3.3V Logic'
    );

    // 10. Đường dây phân màu
    this.wiresGroup = new THREE.Group();
    this.root.add(this.wiresGroup);
    this._buildWires(W, D, H, c);

    // 11. Kích thước chính bằng cm
    this.dimensionsGroup = new THREE.Group();
    this.root.add(this.dimensionsGroup);
    this._buildDimensions(W, D, H, c);
  }

  _createHcsr04Mesh(tag) {
    const g = new THREE.Group();
    const pcbTex = makeTextTexture(
      'HC-SR04',
      tag === 'HAND' ? 'TRIG 5 / ECHO 18' : 'TRIG 19 / ECHO 21',
      '#1d4ed8',
      '#eff6ff',
      '#93c5fd'
    );
    const pcb = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 2.0, 0.25),
      new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.4 })
    );
    pcb.castShadow = true;
    g.add(pcb);

    const canMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.85 });
    const meshMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

    for (const sx of [-1.25, 1.25]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.15, 20), canMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(sx, 0, 0.65);
      barrel.castShadow = true;
      const center = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 16), meshMat);
      center.rotation.x = Math.PI / 2;
      center.position.set(sx, 0, 1.23);
      g.add(barrel, center);
    }

    g.userData.pcbMesh = pcb;
    return g;
  }

  _createWaveCone(colorHex, lengthCm, radiusCm) {
    const geo = new THREE.ConeGeometry(radiusCm, lengthCm, 20, 1, true);
    geo.translate(0, -lengthCm / 2, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(geo, mat);
    cone.visible = false;
    return cone;
  }

  // Tâm mặt HC-SR04 phát hiện tay (trên đỉnh, nhô trước mép nắp, hướng lên)
  _handSensorPosition(W, D, H, c) {
    return { x: 0, y: H + c.handSensorMountHeightCm, z: D / 2 + c.handSensorFrontOffsetCm };
  }

  // Vị trí bàn tay khi không có người: cao phía trên và lùi ra trước thùng
  _handIdlePosition(handPos, c) {
    const away = Math.min(c.handIdleDistanceCm, 45);
    return { x: 0, y: handPos.y + away * 0.6, z: handPos.z + away * 0.6 };
  }

  _createHandActor() {
    const g = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.65 });

    const palm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.6, 1.6), skinMat);
    palm.castShadow = true;
    g.add(palm);

    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 2.2, 4, 8), skinMat);
      finger.position.set(-1.35 + i * 0.9, 3.3, 0);
      finger.castShadow = true;
      g.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.6, 4, 8), skinMat);
    thumb.position.set(-2.5, 0.6, 0.4);
    thumb.rotation.z = 0.55;
    g.add(thumb);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.0, 10, 14), sleeveMat);
    forearm.position.set(0, -7.2, 0);
    forearm.castShadow = true;
    g.add(forearm);

    return g;
  }

  _buildWires(W, D, H, c) {
    // Tọa độ đi dây dọc nẹp thành phải và chuyển sang mặt trước (không cắt xuyên khoang rác)
    const wallX = W / 2 + 0.52;
    const pinX = W / 2 + 1.55;
    const cornerX = W / 2 + 0.48;
    const frontZ = D / 2 + 0.36;

    const trayZ = -D * 0.16;
    const espY = H * 0.52 + 4.6;
    const shiftY = H * 0.52 - 4.4;
    const psuY = H * 0.52 - 2.2;
    const espZ = trayZ - 2.4;
    const psuZ = trayZ + 3.8;

    const frontDispY = H - 3.4;
    const handPos = this._handSensorPosition(W, D, H, c);
    const handY = H - 1.6; // dây cảm biến tay đi dọc hông phải lên sát mép trên rồi ra cụm cảm biến trên đỉnh
    const servoX = W / 2 + 1.85;
    const servoY = H - 5.2;
    const servoZ = -D / 2 + 2.5;
    const upperRailZ = D * 0.08;

    // Nẹp giữ dây dọc thân thùng
    const clipMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.35 });
    for (const clipPos of [
      [wallX, frontDispY, D * 0.25],
      [wallX, handY, D * 0.32],
      [wallX, H - 1.6, -D * 0.25],
      [cornerX, frontDispY, frontZ - 0.12],
      [cornerX, handY, frontZ - 0.12],
    ]) {
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.7), clipMat);
      clip.position.set(...clipPos);
      this.wiresGroup.add(clip);
    }

    // 1. Đỏ (+5V): từ khối nguồn tới ESP32, Servo SG90 và HC-SR04 phát hiện tay
    this.wiresGroup.add(
      createWire(
        [
          [pinX, psuY + 2.9, psuZ - 0.6],
          [pinX, psuY + 3.8, psuZ - 0.6],
          [pinX, espY - 0.8, psuZ - 0.6],
          [pinX, espY - 0.8, espZ + 1.5],
        ],
        0xef4444
      ),
      createWire(
        [
          [pinX, psuY + 2.9, psuZ - 0.9],
          [wallX + 0.35, psuY + 2.9, psuZ - 0.9],
          [wallX + 0.35, H - 2.2, psuZ - 0.9],
          [wallX + 0.35, H - 2.2, servoZ],
          [servoX, servoY + 0.6, servoZ],
        ],
        0xef4444
      ),
      createWire(
        [
          [pinX, psuY + 2.9, psuZ + 0.5],
          [wallX + 0.2, psuY + 2.9, psuZ + 0.5],
          [wallX + 0.2, handY + 0.45, psuZ + 0.5],
          [wallX + 0.2, handY + 0.45, frontZ + 0.12],
          [2.1, handPos.y - 0.6, handPos.z - 0.4],
        ],
        0xef4444
      )
    );

    // 2. Đen (GND): nối chung tới 74HC595 và cụm mặt trước
    this.wiresGroup.add(
      createWire(
        [
          [pinX, psuY + 2.9, psuZ + 0.9],
          [wallX + 0.12, psuY + 2.9, psuZ + 0.9],
          [wallX + 0.12, shiftY + 2.3, psuZ + 0.9],
          [pinX, shiftY + 2.3, espZ + 1.1],
        ],
        0x1e293b
      ),
      createWire(
        [
          [pinX, psuY + 2.9, psuZ + 1.1],
          [wallX + 0.05, psuY + 2.9, psuZ + 1.1],
          [wallX + 0.05, handY - 0.45, psuZ + 1.1],
          [wallX + 0.05, handY - 0.45, frontZ + 0.08],
          [2.1, handPos.y - 0.6, handPos.z + 0.4],
        ],
        0x1e293b
      )
    );

    // 3. Vàng (PWM Servo GPIO 13)
    this.wiresGroup.add(
      createWire(
        [
          [pinX, espY + 1.4, espZ - 1.5],
          [wallX + 0.48, espY + 1.4, espZ - 1.5],
          [wallX + 0.48, servoY - 0.3, espZ - 1.5],
          [wallX + 0.48, servoY - 0.3, servoZ],
          [servoX, servoY - 0.3, servoZ],
        ],
        0xfacc15
      )
    );

    // 4. Xanh lá (HC-SR04 đo mức rác GPIO 19/21): đi dọc hông sau lên trục bản lề rồi vào dưới nắp
    this.wiresGroup.add(
      createWire(
        [
          [pinX, espY + 2.0, espZ - 1.5],
          [wallX + 0.28, espY + 2.0, espZ - 1.5],
          [wallX + 0.28, H - 1.4, espZ - 1.5],
          [wallX + 0.28, H - 1.4, -D / 2 + 0.9],
          [1.5, H - 0.8, -D / 2 + 0.9],
          [0, H - 0.8, -2.5],
        ],
        0x22c55e
      )
    );

    // 5. Xanh dương (HC-SR04 phát hiện tay GPIO 5/18): đi dọc hông phải lên mép trên, ra cụm cảm biến trên đỉnh
    this.wiresGroup.add(
      createWire(
        [
          [pinX, espY + 0.2, espZ + 1.5],
          [wallX + 0.34, espY + 0.2, espZ + 1.5],
          [wallX + 0.34, handY, espZ + 1.5],
          [wallX + 0.34, handY, frontZ + 0.2],
          [1.8, handPos.y - 0.6, handPos.z],
        ],
        0x38bdf8
      )
    );

    // 6. Tím (ESP32 -> 74HC595 GPIO 23/22/25 -> Thanh 8 LED mặt trước)
    this.wiresGroup.add(
      createWire(
        [
          [pinX, espY - 2.6, espZ - 0.4],
          [pinX + 0.15, (espY + shiftY) / 2, espZ - 0.4],
          [pinX, shiftY + 2.3, espZ - 0.4],
        ],
        0xa855f7
      ),
      createWire(
        [
          [pinX, shiftY + 2.3, espZ + 0.6],
          [wallX + 0.42, shiftY + 2.3, espZ + 0.6],
          [wallX + 0.42, frontDispY - 0.35, upperRailZ],
          [wallX + 0.42, frontDispY - 0.35, frontZ + 0.1],
          [0, frontDispY - 0.35, frontZ + 0.1],
          [0, frontDispY, frontZ],
        ],
        0xa855f7
      )
    );

    // 7. Cam (LED cảnh báo GPIO 27 & Buzzer GPIO 14)
    this.wiresGroup.add(
      createWire(
        [
          [pinX, espY - 1.2, espZ + 1.5],
          [wallX + 0.26, espY - 1.2, espZ + 1.5],
          [wallX + 0.26, frontDispY + 0.35, upperRailZ],
          [wallX + 0.26, frontDispY + 0.35, frontZ + 0.18],
          [5.6, frontDispY + 0.35, frontZ + 0.18],
          [5.6, frontDispY + 0.1, frontZ],
        ],
        0xf97316
      )
    );
  }

  _buildDimensions(W, D, H, c) {
    const lineMat = new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75 });
    const addDim = (p1, p2, labelPos, text) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...p1), new THREE.Vector3(...p2)]);
      this.dimensionsGroup.add(new THREE.Line(geo, lineMat));
      const tag = createTag(text, '', 'dim');
      tag.position.set(...labelPos);
      this.dimensionsGroup.add(tag);
    };

    addDim([-W / 2, 0.3, D / 2 + 4.0], [W / 2, 0.3, D / 2 + 4.0], [0, 0.3, D / 2 + 5.6], `Rộng: ${W} cm`);
    addDim([-W / 2 - 4.0, 0.3, -D / 2], [-W / 2 - 4.0, 0.3, D / 2], [-W / 2 - 7.5, 0.3, 0], `Sâu: ${D} cm`);
    addDim([-W / 2 - 4.0, 0, D / 2], [-W / 2 - 4.0, H, D / 2], [-W / 2 - 8.2, H / 2, D / 2], `Cao: ${H} cm`);
    const hp = this._handSensorPosition(W, D, H, c);
    addDim(
      [0, hp.y + 1.6, hp.z],
      [0, hp.y + 1.6 + c.handTriggerCm, hp.z],
      [6.5, hp.y + 1.6 + c.handTriggerCm * 0.55, hp.z],
      `Vùng tay ≤ ${c.handTriggerCm} cm (phía trên)`
    );
  }

  setBodyMode(mode) {
    this.bodyMode = mode;
    const isTrans = mode === 'transparent';
    const isCut = mode === 'cutaway';

    for (const mat of this.shellMaterials) {
      mat.transparent = isTrans;
      mat.opacity = isTrans ? 0.24 : 1.0;
      mat.depthWrite = !isTrans;
      mat.needsUpdate = true;
    }

    for (const mesh of this.cutawayRemovableMeshes) {
      mesh.visible = !isCut;
    }
  }

  setExploded(enabled) {
    this.exploded = Boolean(enabled);
  }

  setLabelsVisible(visible) {
    this.labelsVisible = Boolean(visible);
    for (const item of this.componentLabels) {
      item.labelGroup.visible = this.labelsVisible;
      item.tag.visible = this.labelsVisible;
    }
  }

  setWiresVisible(visible) {
    this.wiresVisible = Boolean(visible);
    if (this.wiresGroup) this.wiresGroup.visible = this.wiresVisible;
  }

  setDimensionsVisible(visible) {
    this.dimensionsVisible = Boolean(visible);
    if (this.dimensionsGroup) this.dimensionsGroup.visible = this.dimensionsVisible;
  }

  update(snapshot, dtSec, camera = null) {
    this._pulseTime += dtSec;

    // 1. Tách linh kiện mượt mà
    const targetExplode = this.exploded ? 1 : 0;
    this.explodeFactor += (targetExplode - this.explodeFactor) * Math.min(1, dtSec * 6.5);
    for (const group of this.explodableGroups) {
      group.position.copy(group.userData.basePos).addScaledVector(group.userData.explodeOffset, this.explodeFactor);
    }

    // 2. Xoay nắp quanh bản lề sau (0..90 độ) & đồng bộ Servo SG90 + thanh đẩy
    const lidRad = THREE.MathUtils.degToRad(snapshot.lidAngleDeg);
    this.lidPivot.rotation.x = -lidRad;
    this.servoHornPivot.rotation.x = -lidRad * 0.92;

    this.root.updateMatrixWorld(true);
    const pStart = new THREE.Vector3();
    this.hornTipMarker.getWorldPosition(pStart);
    const pEnd = this.lidLeverPointLocal.clone();
    this.lidPivot.localToWorld(pEnd);
    const dist = pStart.distanceTo(pEnd);
    this.pushRodMesh.position.copy(pStart).add(pEnd).multiplyScalar(0.5);
    this.pushRodMesh.scale.set(1, Math.max(0.1, dist), 1);
    const dir = pEnd.clone().sub(pStart).normalize();
    this.pushRodMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    // 3. Chiều cao rác vật lý khớp chính xác với (emptyDistanceCm -> fullDistanceCm)
    const fillRatio = THREE.MathUtils.clamp(snapshot.physicalFillPct / 100, 0, 1);
    const targetTopY = THREE.MathUtils.lerp(this.trashEmptyTopY, this.trashFullTopY, fillRatio);
    if (fillRatio <= 0.005) {
      this.trashMesh.visible = false;
      this.trashCapGroup.visible = false;
    } else {
      this.trashMesh.visible = true;
      this.trashCapGroup.visible = true;
      const curH = Math.max(0.5, targetTopY - this.trashBaseY);
      this.trashMesh.scale.y = curH;
      this.trashMesh.position.y = this.trashBaseY + curH / 2;
      this.trashCapGroup.position.y = this.trashBaseY + curH;

      const trashColor = snapshot.physicalFillPct >= 90 ? 0xef4444 : snapshot.physicalFillPct >= 70 ? 0xf59e0b : 0x22c55e;
      this.trashMaterial.color.setHex(trashColor);
      this.trashCapMaterial.color.setHex(trashColor);
    }

    // 4. Túi rác rơi minh họa từ phía trên vào khoang thùng
    if (snapshot.trashDropCounter !== this._lastDropCounter) {
      this._lastDropCounter = snapshot.trashDropCounter;
      this._fallingBagAnim = { progress: 0, startY: this.config.heightCm + 18 };
      this.fallingBagGroup.visible = true;
    }
    if (this._fallingBagAnim) {
      this._fallingBagAnim.progress += dtSec * 1.4;
      const p = Math.min(1, this._fallingBagAnim.progress);
      const easeIn = p * p;
      const dropEndY = Math.max(this.trashBaseY + 2, targetTopY + 1.5);
      this.fallingBagGroup.position.set(0, THREE.MathUtils.lerp(this._fallingBagAnim.startY, dropEndY, easeIn), 0);
      this.fallingBagGroup.rotation.y += dtSec * 3.5;
      if (p >= 1) {
        this._fallingBagAnim = null;
        this.fallingBagGroup.visible = false;
      }
    }

    // 5. Bàn tay hạ xuống phía trên HC-SR04 trên đỉnh (cách handDistanceCm) rồi rút lên/ra trước khi rời tay
    const c5 = this.config;
    const hp5 = this._handSensorPosition(c5.widthCm, c5.depthCm, c5.heightCm, c5);
    const idle5 = this._handIdlePosition(hp5, c5);
    const palmHalf = 0.8; // nửa độ dày lòng bàn tay
    const targetHandZ = snapshot.handPresent ? hp5.z : idle5.z;
    const targetHandY = snapshot.handPresent ? hp5.y + 1.2 + snapshot.handDistanceCm + palmHalf : idle5.y;

    const moveLerp = Math.min(1, dtSec * 5.0);
    this.handActorGroup.position.y += (targetHandY - this.handActorGroup.position.y) * moveLerp;
    this.handActorGroup.position.z += (targetHandZ - this.handActorGroup.position.z) * moveLerp;
    this.handActorGroup.position.x = Math.sin(this._pulseTime * 2.0) * (snapshot.handPresent ? 0.35 : 0);

    // 6. Sóng siêu âm
    this.handWaveCone.visible = snapshot.handPresent;
    if (this.handWaveCone.visible) {
      const s = 0.85 + Math.sin(this._pulseTime * 8) * 0.15;
      this.handWaveCone.scale.set(s, 1, s);
    }

    this.fillWaveCone.visible =
      !snapshot.sensorError &&
      snapshot.lidState === LID_STATES.CLOSED &&
      snapshot.measurementStatus === MEASUREMENT_STATUS.VALID;
    if (this.fillWaveCone.visible) {
      this.fillWaveCone.material.opacity = 0.12 + 0.1 * Math.abs(Math.sin(this._pulseTime * 4));
    }

    // 7. Thanh 8 LED (Q0..Q5 xanh lá, Q6..Q7 đỏ theo 12_Demo_Wokwi_74HC595; lỗi cảm biến -> nhấp nháy 8 LED)
    const errBlink = Math.floor(this._pulseTime * 4) % 2 === 0;
    for (let i = 0; i < 8; i++) {
      const mat = this.ledBarMaterials[i];
      if (snapshot.sensorError) {
        if (errBlink) {
          mat.color.setHex(0xf59e0b);
          mat.emissive.setHex(0xef4444);
          mat.emissiveIntensity = 1.4;
        } else {
          mat.color.setHex(0x1e293b);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
        continue;
      }

      const active = i < snapshot.ledCount;
      if (active) {
        const col = i >= 6 ? 0xef4444 : 0x22c55e;
        mat.color.setHex(col);
        mat.emissive.setHex(col);
        mat.emissiveIntensity = 1.7;
      } else {
        mat.color.setHex(0x1e293b);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }

    // 8. LED cảnh báo & Buzzer
    if (snapshot.alertActive && !snapshot.sensorError) {
      const blink = Math.sin(this._pulseTime * 10) > 0;
      this.alertLedMat.color.setHex(0xef4444);
      this.alertLedMat.emissive.setHex(0xef4444);
      this.alertLedMat.emissiveIntensity = blink ? 2.4 : 0.3;

      const ringPhase = (this._pulseTime * 2.2) % 1;
      this.buzzerRing.scale.setScalar(0.6 + ringPhase * 1.4);
      this.buzzerRing.material.opacity = (1 - ringPhase) * 0.85;
    } else {
      this.alertLedMat.color.setHex(0x7f1d1d);
      this.alertLedMat.emissive.setHex(0x000000);
      this.alertLedMat.emissiveIntensity = 0;
      this.buzzerRing.material.opacity = 0;
    }

    // 9. Màu báo lỗi của cảm biến mức rác
    const errTint = snapshot.sensorError ? 0xef4444 : 0xffffff;
    if (this.fillSensorGroup.userData.pcbMesh) {
      this.fillSensorGroup.userData.pcbMesh.material.color.setHex(errTint);
    }

    // 10. Làm mờ nhãn nằm phía khuất sau thân thùng khi ở chế độ Đặc để tránh rối mắt
    if (this.labelsVisible && camera) {
      const binCenter = new THREE.Vector3(0, this.config.heightCm * 0.5, 0);
      const camDir = camera.position.clone().sub(binCenter).normalize();
      const anchorWorld = new THREE.Vector3();

      for (const item of this.componentLabels) {
        item.dot.getWorldPosition(anchorWorld);
        const offsetFromCenter = anchorWorld.sub(binCenter);
        offsetFromCenter.y = 0;
        const horizLen = offsetFromCenter.length();
        const facingDot =
          horizLen > 1 ? camDir.x * (offsetFromCenter.x / horizLen) + camDir.z * (offsetFromCenter.z / horizLen) : 1;

        const occludedBySolidBody =
          this.bodyMode === 'solid' &&
          !this.exploded &&
          ((item.insideLid && snapshot.lidAngleDeg < 15) || facingDot < -0.25);

        const opacity = occludedBySolidBody ? 0.16 : 1.0;
        item.tag.userData.innerEl.style.opacity = String(opacity);
        item.leaderLine.material.opacity = occludedBySolidBody ? 0.14 : 0.72;
      }
    }
  }

  /**
   * Chống đè chéo các nhãn trên màn hình 2D bằng cách giãn nhẹ theo trục dọc sau khi CSS2DRenderer chiếu tọa độ.
   */
  resolveLabelOverlaps() {
    if (!this.labelsVisible) return;
    const boxes = [];

    for (const item of this.componentLabels) {
      const inner = item.tag.userData.innerEl;
      if (!inner || Number(inner.style.opacity) < 0.5) {
        if (inner) inner.style.transform = 'translateY(0px)';
        continue;
      }
      inner.style.transform = 'translateY(0px)';
      const rect = inner.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      let nudge = 0;
      for (const prev of boxes) {
        const overlapX = rect.left < prev.right + 6 && rect.right + 6 > prev.left;
        const curTop = rect.top + nudge;
        const curBottom = rect.bottom + nudge;
        const overlapY = curTop < prev.bottom + 4 && curBottom + 4 > prev.top;
        if (overlapX && overlapY) {
          nudge = prev.bottom + 5 - rect.top;
        }
      }

      inner.style.transform = `translateY(${Math.round(nudge)}px)`;
      boxes.push({
        left: rect.left,
        right: rect.right,
        top: rect.top + nudge,
        bottom: rect.bottom + nudge,
      });
    }
  }

  dispose() {
    disposeObject3D(this.root);
    this.scene.remove(this.root);
  }
}
