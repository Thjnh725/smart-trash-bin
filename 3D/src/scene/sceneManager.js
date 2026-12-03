import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

/**
 * Đệ quy giải phóng toàn bộ Geometry, Material và Texture của một Object3D.
 */
export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value && typeof value.dispose === 'function' && value.isTexture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
    if (obj.isCSS2DObject && obj.element && obj.element.parentNode) {
      obj.element.parentNode.removeChild(obj.element);
    }
  });
}

/**
 * Quản lý Scene, Camera, Lighting, OrbitControls, CSS2DRenderer và vòng đời tài nguyên WebGL.
 */
export class SceneManager {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d1522);

    const width = Math.max(container.clientWidth || 800, 320);
    const height = Math.max(container.clientHeight || 600, 320);

    // Camera đơn vị cm (near=1cm, far=800cm)
    this.camera = new THREE.PerspectiveCamera(42, width / height, 1, 800);
    this.camera.position.set(62, 54, 78);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    container.appendChild(this.renderer.domElement);

    // Layer nhãn 2D sắc nét phủ lên WebGL canvas
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(width, height);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.top = '0';
    this.labelRenderer.domElement.style.left = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    container.appendChild(this.labelRenderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 260;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(2, 23.4, 4);

    // Trạng thái chuyển mượt camera khi chọn preset
    this._camTransition = null;
    this._onControlsStart = () => {
      this._camTransition = null;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    this._setupLightsAndStage();
    this._setupResizeObserver();
  }

  _setupLightsAndStage() {
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 1.15);
    this.stageGroup.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(55, 110, 68);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1536, 1536);
    keyLight.shadow.camera.near = 15;
    keyLight.shadow.camera.far = 260;
    const d = 75;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    this.stageGroup.add(keyLight);

    // Đèn phụ chiếu sáng mặt trái và mặt sau để không bị tối đen khi xoay camera
    const fillLightLeft = new THREE.DirectionalLight(0xbae6fd, 0.85);
    fillLightLeft.position.set(-72, 60, 48);
    this.stageGroup.add(fillLightLeft);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.7);
    rimLight.position.set(-45, 55, -72);
    this.stageGroup.add(rimLight);

    // Mặt sàn kỹ thuật nhận bóng đổ vừa phải
    const floorGeo = new THREE.PlaneGeometry(360, 360);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1a2b,
      roughness: 0.92,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.05;
    floor.receiveShadow = true;
    this.stageGroup.add(floor);

    const grid = new THREE.GridHelper(240, 24, 0x2a4365, 0x1a283d);
    grid.position.y = 0;
    this.stageGroup.add(grid);
  }

  _setupResizeObserver() {
    this._handleResize = () => {
      if (!this.container) return;
      const w = Math.max(this.container.clientWidth || 800, 320);
      const h = Math.max(this.container.clientHeight || 600, 320);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.labelRenderer.setSize(w, h);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(this._handleResize);
      this._resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this._handleResize);
  }

  /**
   * Chuyển camera tới các góc nhìn chuẩn: default, perspective, front, side, top.
   */
  setCameraPreset(preset, binHeightCm = 45, binDepthCm = 26) {
    const centerY = binHeightCm * 0.52;
    const scale = Math.max(1, binHeightCm / 45);

    const presets = {
      default: {
        pos: new THREE.Vector3(62 * scale, 54 * scale, 78 * scale),
        target: new THREE.Vector3(2, centerY, 4),
      },
      perspective: {
        pos: new THREE.Vector3(-64 * scale, 56 * scale, 76 * scale),
        target: new THREE.Vector3(0, centerY, 2),
      },
      front: {
        pos: new THREE.Vector3(0, centerY + 4, 96 * scale),
        target: new THREE.Vector3(0, centerY, 0),
      },
      side: {
        pos: new THREE.Vector3(96 * scale, centerY + 6, 6),
        target: new THREE.Vector3(0, centerY, 0),
      },
      top: {
        pos: new THREE.Vector3(0, 128 * scale, binDepthCm * 0.35),
        target: new THREE.Vector3(0, centerY * 0.65, 0),
      },
    };

    const chosen = presets[preset] || presets.default;
    this._camTransition = {
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: chosen.pos,
      endTarget: chosen.target,
      progress: 0,
      duration: 0.45,
    };
  }

  render(dtSec) {
    if (this._camTransition) {
      this._camTransition.progress = Math.min(1, this._camTransition.progress + dtSec / this._camTransition.duration);
      const t = 1 - Math.pow(1 - this._camTransition.progress, 3);
      this.camera.position.lerpVectors(this._camTransition.startPos, this._camTransition.endPos, t);
      this.controls.target.lerpVectors(this._camTransition.startTarget, this._camTransition.endTarget, t);
      if (this._camTransition.progress >= 1) {
        this._camTransition = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }

  dispose() {
    this.controls.removeEventListener('start', this._onControlsStart);
    this.controls.dispose();
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
    window.removeEventListener('resize', this._handleResize);
    disposeObject3D(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    if (this.labelRenderer.domElement.parentNode) {
      this.labelRenderer.domElement.parentNode.removeChild(this.labelRenderer.domElement);
    }
  }
}
