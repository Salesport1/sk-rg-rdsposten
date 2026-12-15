import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { soundEngine } from './audio';
import { buildCityBuildingsAndVehicles, type CarrierRig } from './buildingsAndVehicles';
import { createTextureLibrary, type TextureLibrary } from './textures';
import type {
  DeliveryAddress,
  DistrictId,
  EnterableBuilding,
  GamePhase,
  HudSnapshot,
  ObstacleBox,
  QualityPreset,
  VehicleState,
  VehicleType,
} from './types';
import { buildStockholmTerrain } from './worldBuilder';
import {
  DISTRICTS,
  DOCKS,
  getAddressesForDistrict,
  getGroundInfoAt,
  LAND_Y,
  WATER_Y,
} from './worldData';

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _camTarget = new THREE.Vector3();
const _camIdeal = new THREE.Vector3();
const _shoulderRight = new THREE.Vector3();

// Subtle 35mm Film Grain + Natural Nordic Color Grading + Soft Edge Shallow-DOF Vignette
const NordicCinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainIntensity: { value: 0.032 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrainIntensity;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vUv - 0.5;
      float dist = length(center);

      // Subtle optical edge softness (shallow 35mm lens falloff)
      float blurAmt = smoothstep(0.32, 0.78, dist) * 0.0014;
      vec4 c0 = texture2D(tDiffuse, vUv);
      vec4 c1 = texture2D(tDiffuse, vUv + vec2(blurAmt, 0.0));
      vec4 c2 = texture2D(tDiffuse, vUv - vec2(blurAmt, 0.0));
      vec3 col = (c0.rgb * 2.0 + c1.rgb + c2.rgb) * 0.25;

      // Natural Nordic daylight color grading: slightly warm sunlit highlights, cool slate shadows
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.95, 0.99, 1.04);
      vec3 highlightTint = vec3(1.03, 1.00, 0.95);
      col *= mix(shadowTint, highlightTint, smoothstep(0.18, 0.85, lum));

      // Gentle optical vignette
      col *= 1.0 - smoothstep(0.45, 0.95, dist) * 0.22;

      // Subtle 35mm film grain
      float grain = (rand(vUv + fract(uTime)) - 0.5) * uGrainIntensity;
      col += grain;

      gl_FragColor = vec4(max(col, 0.0), c0.a);
    }
  `,
};

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class StockholmMailEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinemaPass: ShaderPass | null = null;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private bounceLight: THREE.DirectionalLight;
  private textures: TextureLibrary;
  private isSoftwareGl: boolean;
  private quality: QualityPreset = 'ultra';

  private enterables: EnterableBuilding[] = [];
  private obstacles: ObstacleBox[] = [];
  private carrier!: CarrierRig;
  private vehicles: VehicleState[] = [];
  private waterUniforms!: { uTime: { value: number } };
  private lighthouseBeam!: THREE.Group;
  private godRaysGroup!: THREE.Group;
  private dustMotes!: THREE.Points;

  private beaconGroup = new THREE.Group();
  private beaconMap = new Map<string, THREE.Group>();
  private activeTargetBeam!: THREE.Mesh;
  private particlePool: Particle[] = [];

  // Simulation State
  private phase: GamePhase = 'title';
  private district: DistrictId = 'full_shift';
  private addresses: DeliveryAddress[] = [];
  private deliveredIds = new Set<string>();
  private activeTargetIndex = 0;

  private playerX = 0;
  private playerY = LAND_Y;
  private playerZ = 6;
  private playerHeading = Math.PI;
  private walkAnimPhase = 0;
  private isDashing = false;

  // Impact & Ragdoll Blend State (damped spring momentum)
  private ragdollBlend = 0;
  private ragdollTimer = 0;
  private ragdollImpX = 0;
  private ragdollImpZ = 0;
  private ragdollVelX = 0;
  private ragdollVelZ = 0;

  private currentVehicle: VehicleState | null = null;
  private insideBuilding: EnterableBuilding | null = null;
  private insideTunnel = false;
  private fikaBoostSeconds = 0;
  private score = 0;
  private elapsedSeconds = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private cameraShake = 0;

  // 35mm Over-the-Shoulder Camera Orbit State
  private camYaw = 0;
  private camPitch = 0.34;
  private camDist = 11.5;
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Input state
  private heldKeys = new Set<string>();
  private justPressed = new Set<string>();

  private frameId = 0;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;
  private onHudUpdate: (hud: HudSnapshot) => void;

  constructor(container: HTMLElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    // 1. Software WebGL detection
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Atmospheric Horizon Fog & RoomEnvironment
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xb8d0df);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0xb8d0df, 0.0042);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 4. 35mm Cinema Lens Camera (39° FOV)
    this.camera = new THREE.PerspectiveCamera(39, w / h, 0.3, 600);
    this.camera.position.set(18, 16, 26);

    // 5. Golden-Hour Nordic Lighting Rig + Bounce Fill (<= 1 shadow caster)
    const hemi = new THREE.HemisphereLight(0x9bc7e6, 0x434a3e, 0.68);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe6bf, 1.85);
    this.sunLight.position.set(62, 68, 46);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 230;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm ochre/granite bounce light from sunlit city facades
    this.bounceLight = new THREE.DirectionalLight(0xdca772, 0.42);
    this.bounceLight.position.set(-55, 18, -50);
    this.scene.add(this.bounceLight);

    // 6. Build Real-Map Stockholm World, Weathered Materials & Actors
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTextureLibrary(maxAniso);

    const envRes = buildStockholmTerrain(this.scene, this.textures, this.isSoftwareGl);
    this.waterUniforms = envRes.waterUniforms;
    this.lighthouseBeam = envRes.lighthouseBeam;
    this.godRaysGroup = envRes.godRaysGroup;
    this.dustMotes = envRes.dustMotes;
    this.obstacles.push(...envRes.obstacles);

    const actorRes = buildCityBuildingsAndVehicles(this.scene, this.textures, this.isSoftwareGl);
    this.enterables = actorRes.enterables;
    this.obstacles.push(...actorRes.obstacles);
    this.carrier = actorRes.carrier;
    this.vehicles = actorRes.vehicles;

    this.scene.add(this.beaconGroup);
    this.initTargetBeamAndParticles();

    // 7. Hardware Post-Processing Pipeline (Natural Bloom + Film Grain + Color Grading)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.42, 0.88);
      this.composer.addPass(this.bloomPass);

      this.cinemaPass = new ShaderPass(NordicCinemaShader);
      this.composer.addPass(this.cinemaPass);

      this.composer.addPass(new OutputPass());
    }

    this.applyQualitySettings();
    this.setupShift('full_shift', false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  public setQuality(q: QualityPreset) {
    this.quality = q;
    this.applyQualitySettings();
    this.emitHud();
  }

  private applyQualitySettings() {
    const ultra = this.quality === 'ultra';
    this.godRaysGroup.visible = ultra;
    this.dustMotes.visible = ultra;
    this.bounceLight.intensity = ultra ? 0.42 : 0.24;

    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(ultra ? Math.min(window.devicePixelRatio, 2) : 1);
      this.renderer.shadowMap.enabled = ultra;
      if (this.bloomPass) this.bloomPass.enabled = ultra;
      if (this.cinemaPass) this.cinemaPass.enabled = ultra;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
    }
  }

  private initTargetBeamAndParticles() {
    const beamGeo = new THREE.CylinderGeometry(0.55, 0.9, 18, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe6b817,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.activeTargetBeam = new THREE.Mesh(beamGeo, beamMat);
    this.activeTargetBeam.visible = false;
    this.scene.add(this.activeTargetBeam);

    const pGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < 32; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xe6b817 : 0x38bdf8 });
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1 });
    }
  }

  private spawnParticles(x: number, y: number, z: number, count: number, isWake = false) {
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.life <= 0) {
        p.mesh.position.set(x, y, z);
        p.mesh.visible = true;
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        if (isWake) {
          mat.color.setHex(0xe0f2fe);
          p.vx = (Math.random() - 0.5) * 1.4;
          p.vy = 0.4 + Math.random() * 0.6;
          p.vz = (Math.random() - 0.5) * 1.4;
          p.maxLife = 0.45;
        } else {
          mat.color.setHex(spawned % 2 === 0 ? 0xe6b817 : 0x38bdf8);
          const ang = (spawned / count) * Math.PI * 2;
          const spd = 2.2 + Math.random() * 2.5;
          p.vx = Math.cos(ang) * spd;
          p.vy = 3.5 + Math.random() * 3.5;
          p.vz = Math.sin(ang) * spd;
          p.maxLife = 0.85;
        }
        p.life = p.maxLife;
        spawned++;
        if (spawned >= count) break;
      }
    }
  }

  private rebuildBeacons() {
    while (this.beaconGroup.children.length > 0) {
      this.beaconGroup.remove(this.beaconGroup.children[0]);
    }
    this.beaconMap.clear();

    for (const addr of this.addresses) {
      if (this.deliveredIds.has(addr.id)) continue;
      const g = new THREE.Group();
      const isPkg = addr.mailType === 'package';
      const ringColor = isPkg ? 0xd97706 : 0x38bdf8;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.15, 24),
        new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;

      const iconMesh = isPkg
        ? new THREE.Mesh(
            new THREE.BoxGeometry(0.65, 0.5, 0.65),
            new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x92400e, emissiveIntensity: 0.45, roughness: 0.5 }),
          )
        : new THREE.Mesh(
            new THREE.BoxGeometry(0.7, 0.45, 0.14),
            new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.45 }),
          );
      iconMesh.position.y = 1.65;

      g.add(ring, iconMesh);
      g.position.set(addr.dropPos[0], addr.dropPos[1], addr.dropPos[2]);
      this.beaconGroup.add(g);
      this.beaconMap.set(addr.id, g);
    }
  }

  public startShift(district: DistrictId) {
    soundEngine.unlock();
    this.setupShift(district, true);
  }

  public setupShift(district: DistrictId, enterPlay: boolean) {
    this.district = district;
    this.addresses = getAddressesForDistrict(district);
    this.deliveredIds.clear();
    this.activeTargetIndex = 0;
    this.score = 0;
    this.elapsedSeconds = 0;
    this.fikaBoostSeconds = 0;
    this.currentVehicle = null;
    this.insideBuilding = null;
    this.ragdollTimer = 0;
    this.ragdollBlend = 0;
    this.carrier.group.visible = true;

    const homePos: Record<string, [number, number, number, number]> = {
      bike_gamla: [5, LAND_Y, 16, 0],
      bike_depot: [-21, LAND_Y, -60, 0],
      bike_soder: [-53, LAND_Y, 8, Math.PI],
      truck_depot: [-14, LAND_Y, -64, Math.PI * 0.5],
      truck_soder: [-54, LAND_Y, -22, 0],
      truck_harbour: [74, LAND_Y, -4, Math.PI * 0.5],
      boat_gamla: [DOCKS[0].boatSpawn[0], WATER_Y, DOCKS[0].boatSpawn[2], DOCKS[0].boatHeading],
      boat_harbour: [DOCKS[1].boatSpawn[0], WATER_Y, DOCKS[1].boatSpawn[2], DOCKS[1].boatHeading],
    };
    for (const v of this.vehicles) {
      const hp = homePos[v.id];
      if (hp) {
        v.x = hp[0];
        v.y = hp[1];
        v.z = hp[2];
        v.heading = hp[3];
        v.speed = 0;
        v.group.position.set(v.x, v.y, v.z);
        v.group.rotation.set(0, v.heading, 0);
      }
    }

    if (district === 'norrmalm') {
      this.playerX = -25;
      this.playerZ = -56;
      this.playerHeading = 0;
    } else if (district === 'sodermalm') {
      this.playerX = -56;
      this.playerZ = 4;
      this.playerHeading = Math.PI;
    } else if (district === 'harbour') {
      this.playerX = 68;
      this.playerZ = -4;
      this.playerHeading = Math.PI * 0.5;
    } else if (district === 'archipelago') {
      this.playerX = 0;
      this.playerZ = 37;
      this.playerHeading = 0;
    } else {
      this.playerX = 0;
      this.playerZ = 10;
      this.playerHeading = Math.PI;
    }
    this.playerY = getGroundInfoAt(this.playerX, this.playerZ).y;
    this.carrier.group.position.set(this.playerX, this.playerY, this.playerZ);
    this.carrier.group.rotation.y = this.playerHeading;

    for (const b of this.enterables) {
      if (b.upperShell) b.upperShell.visible = true;
    }

    this.rebuildBeacons();
    this.phase = enterPlay ? 'playing' : 'title';
    if (enterPlay) {
      const dName = DISTRICTS.find((d) => d.id === district)?.name ?? district;
      this.showToast(`Dispatch issued for ${dName} · ${this.addresses.length} stops`);
    }
    this.emitHud();
  }

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    if (phase !== 'playing') {
      this.heldKeys.clear();
    }
    this.emitHud();
  }

  public cycleTarget() {
    const pending = this.addresses.filter((a) => !this.deliveredIds.has(a.id));
    if (pending.length === 0) return;
    this.activeTargetIndex = (this.activeTargetIndex + 1) % pending.length;
    const next = pending[this.activeTargetIndex];
    this.showToast(`Next Stop: ${next.streetName}`);
    this.emitHud();
  }

  public selectTargetById(id: string) {
    const pending = this.addresses.filter((a) => !this.deliveredIds.has(a.id));
    const idx = pending.findIndex((a) => a.id === id);
    if (idx >= 0) {
      this.activeTargetIndex = idx;
      this.showToast(`Next Stop: ${pending[idx].streetName}`);
      this.emitHud();
    }
  }

  public toggleMute(): boolean {
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    this.emitHud();
    return next;
  }

  public triggerPrimaryAction() {
    if (this.phase !== 'playing') return;
    this.handleInteractAction();
  }

  public triggerVehicleToggle() {
    if (this.phase !== 'playing') return;
    this.handleVehicleToggle();
  }

  private triggerImpactRagdoll(impX: number, impZ: number, reason: string) {
    const len = Math.hypot(impX, impZ) || 1;
    this.ragdollImpX = impX / len;
    this.ragdollImpZ = impZ / len;
    this.ragdollVelX = this.ragdollImpX * 6.5;
    this.ragdollVelZ = this.ragdollImpZ * 6.5;
    this.ragdollTimer = 1.05;
    this.cameraShake = 0.35;
    this.showToast(reason);
  }

  private showToast(msg: string) {
    this.toastMessage = msg;
    this.toastTimer = 3.2;
  }

  private getActiveTarget(): DeliveryAddress | null {
    const pending = this.addresses.filter((a) => !this.deliveredIds.has(a.id));
    if (pending.length === 0) return null;
    if (this.activeTargetIndex >= pending.length) {
      this.activeTargetIndex = 0;
    }
    return pending[this.activeTargetIndex];
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(w, h);
  };

  private onBlur = () => {
    this.heldKeys.clear();
    this.isDraggingCam = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      }
      return;
    }
    if (this.phase !== 'playing') return;

    if (!this.heldKeys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.heldKeys.add(e.code);

    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    this.isDraggingCam = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDraggingCam) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYaw -= dx * 0.006;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, 0.14, 1.15);
  };

  private onPointerUp = () => {
    this.isDraggingCam = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.015, 7.5, 32);
  };

  private isBlockedByObstacle(x: number, z: number, radius: number): boolean {
    for (const o of this.obstacles) {
      if (x + radius > o.minX && x - radius < o.maxX && z + radius > o.minZ && z - radius < o.maxZ) {
        return true;
      }
    }
    return false;
  }

  private findNearbyDeliverable(): DeliveryAddress | null {
    const maxDist = this.currentVehicle?.type === 'truck' ? 4.4 : 3.6;
    for (const addr of this.addresses) {
      if (this.deliveredIds.has(addr.id)) continue;
      const dx = this.playerX - addr.dropPos[0];
      const dz = this.playerZ - addr.dropPos[2];
      if (dx * dx + dz * dz <= maxDist * maxDist) {
        if (addr.isInterior && this.currentVehicle !== null) continue;
        return addr;
      }
    }
    return null;
  }

  private findNearbyVehicle(): VehicleState | null {
    let best: VehicleState | null = null;
    let bestD2 = 4.8 * 4.8;
    for (const v of this.vehicles) {
      const dx = this.playerX - v.x;
      const dz = this.playerZ - v.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = v;
      }
    }
    return best;
  }

  private findNearbyDock(): (typeof DOCKS)[number] | null {
    for (const d of DOCKS) {
      const cx = (d.minX + d.maxX) / 2;
      const cz = (d.minZ + d.maxZ) / 2;
      const dx = this.playerX - cx;
      const dz = this.playerZ - cz;
      if (dx * dx + dz * dz < 11 * 11) {
        return d;
      }
    }
    return null;
  }

  private handleInteractAction() {
    const addr = this.findNearbyDeliverable();
    if (addr) {
      this.deliveredIds.add(addr.id);
      const marker = this.beaconMap.get(addr.id);
      if (marker) {
        this.beaconGroup.remove(marker);
        this.beaconMap.delete(addr.id);
      }

      const pts = addr.mailType === 'package' ? 150 : 100;
      this.score += pts + (addr.isInterior ? 50 : 0);
      this.cameraShake = addr.mailType === 'package' ? 0.22 : 0.1;
      this.spawnParticles(addr.dropPos[0], addr.dropPos[1] + 1.0, addr.dropPos[2], 22);

      if (addr.mailType === 'package') {
        soundEngine.playDeliverPackage();
      } else {
        soundEngine.playDeliverLetter();
      }

      const remaining = this.addresses.length - this.deliveredIds.size;
      if (remaining === 0) {
        soundEngine.playShiftComplete();
        this.showToast(`All ${this.addresses.length} deliveries stamped & complete!`);
        this.phase = 'shift_complete';
      } else {
        this.showToast(`Stamped ${addr.mailType} for ${addr.recipient} (+${pts})`);
      }
      this.emitHud();
      return;
    }

    if (this.insideBuilding && this.insideBuilding.canBuyFika && this.currentVehicle === null) {
      this.fikaBoostSeconds = 25;
      soundEngine.playFikaBoost();
      this.spawnParticles(this.playerX, this.playerY + 1.4, this.playerZ, 12);
      this.showToast(`Fika Break at ${this.insideBuilding.name}: +35% stride speed`);
      this.emitHud();
    }
  }

  private handleVehicleToggle() {
    if (this.currentVehicle) {
      const v = this.currentVehicle;
      if (v.type === 'boat') {
        const dock = this.findNearbyDock();
        if (!dock) {
          this.showToast('Pull alongside a wooden pier to step ashore');
          return;
        }
        v.speed = 0;
        this.currentVehicle = null;
        this.playerX = dock.disembarkPos[0];
        this.playerY = dock.disembarkPos[1];
        this.playerZ = dock.disembarkPos[2];
        this.carrier.group.visible = true;
        this.showToast(`Moored at ${dock.name}`);
      } else {
        const wasMovingFast = Math.abs(v.speed) > 13;
        const sideX = v.x + Math.cos(v.heading) * 1.9;
        const sideZ = v.z - Math.sin(v.heading) * 1.9;
        const g = getGroundInfoAt(sideX, sideZ);
        if (g.onWalkable && !this.isBlockedByObstacle(sideX, sideZ, 0.45)) {
          this.playerX = sideX;
          this.playerZ = sideZ;
          this.playerY = g.y;
        } else {
          this.playerX = v.x;
          this.playerZ = v.z;
          this.playerY = v.y;
        }
        const exitVx = Math.sin(v.heading) * v.speed;
        const exitVz = Math.cos(v.heading) * v.speed;
        v.speed = 0;
        this.currentVehicle = null;
        this.carrier.group.visible = true;
        if (wasMovingFast) {
          this.triggerImpactRagdoll(exitVx, exitVz, 'Tumbled stepping off moving vehicle!');
        } else {
          this.showToast('On foot — walk into shops & apartments');
        }
      }
      this.emitHud();
      return;
    }

    const nearby = this.findNearbyVehicle();
    if (!nearby) {
      this.showToast('No postal bike, truck, or boat nearby');
      return;
    }
    this.currentVehicle = nearby;
    this.carrier.group.visible = false;
    soundEngine.playMountVehicle(nearby.type);
    this.showToast(`Boarded ${nearby.name}`);
    this.emitHud();
  }

  private updateSimulation(dt: number) {
    if (this.justPressed.has('KeyE') || this.justPressed.has('Space')) {
      this.handleInteractAction();
    }
    if (this.justPressed.has('KeyF')) {
      this.handleVehicleToggle();
    }
    if (this.justPressed.has('KeyB')) {
      if (this.currentVehicle?.type === 'truck') soundEngine.playTruckHorn();
      else if (this.currentVehicle?.type === 'boat') soundEngine.playBoatHorn();
      else soundEngine.playBikeBell();
    }
    if (this.justPressed.has('Tab')) {
      this.cycleTarget();
    }
    this.justPressed.clear();

    this.elapsedSeconds += dt;
    if (this.fikaBoostSeconds > 0) {
      this.fikaBoostSeconds = Math.max(0, this.fikaBoostSeconds - dt);
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }

    const fwdInput =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const turnInput =
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) -
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0);
    const dashHeld = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');

    const activeTarget = this.getActiveTarget();
    if (activeTarget) {
      this.activeTargetBeam.visible = true;
      this.activeTargetBeam.position.set(
        activeTarget.dropPos[0],
        activeTarget.dropPos[1] + 9,
        activeTarget.dropPos[2],
      );
      const isPkg = activeTarget.mailType === 'package';
      this.carrier.carriedPackage.visible = isPkg;
      this.carrier.carriedLetter.visible = !isPkg;
    } else {
      this.activeTargetBeam.visible = false;
      this.carrier.carriedPackage.visible = false;
      this.carrier.carriedLetter.visible = false;
    }

    if (this.currentVehicle === null) {
      // ON FOOT: Root-velocity synced locomotion + Strafe/Dash alignment + Ragdoll Impact Blend!
      const prevX = this.playerX;
      const prevZ = this.playerZ;
      this.isDashing = dashHeld && (fwdInput !== 0 || turnInput !== 0) && this.ragdollTimer <= 0;

      if (this.ragdollTimer > 0) {
        this.ragdollTimer = Math.max(0, this.ragdollTimer - dt);
        this.ragdollBlend = THREE.MathUtils.damp(this.ragdollBlend, this.ragdollTimer > 0.25 ? 1 : 0, 10, dt);
        const rNextX = this.playerX + this.ragdollVelX * dt;
        const rNextZ = this.playerZ + this.ragdollVelZ * dt;
        const gRx = getGroundInfoAt(rNextX, this.playerZ);
        if (gRx.onWalkable && !this.isBlockedByObstacle(rNextX, this.playerZ, 0.44)) {
          this.playerX = rNextX;
        } else {
          this.ragdollVelX *= -0.3;
        }
        const gRz = getGroundInfoAt(this.playerX, rNextZ);
        if (gRz.onWalkable && !this.isBlockedByObstacle(this.playerX, rNextZ, 0.44)) {
          this.playerZ = rNextZ;
        } else {
          this.ragdollVelZ *= -0.3;
        }
        this.ragdollVelX *= Math.exp(-5.2 * dt);
        this.ragdollVelZ *= Math.exp(-5.2 * dt);
      } else {
        this.ragdollBlend = THREE.MathUtils.damp(this.ragdollBlend, 0, 12, dt);

        if (fwdInput !== 0 || turnInput !== 0) {
          const sinY = Math.sin(this.camYaw);
          const cosY = Math.cos(this.camYaw);
          const forwardX = -sinY;
          const forwardZ = -cosY;
          const rightX = cosY;
          const rightZ = -sinY;
          let moveX = forwardX * fwdInput - rightX * turnInput;
          let moveZ = forwardZ * fwdInput - rightZ * turnInput;
          const len = Math.hypot(moveX, moveZ) || 1;
          moveX /= len;
          moveZ /= len;

          const baseSpeed = dashHeld ? 11.2 : 7.0;
          const boostMult = this.fikaBoostSeconds > 0 ? 1.35 : 1.0;
          const speed = baseSpeed * boostMult;

          const nextX = this.playerX + moveX * speed * dt;
          const nextZ = this.playerZ + moveZ * speed * dt;

          let blockedHit = false;
          const gX = getGroundInfoAt(nextX, this.playerZ);
          if (gX.onWalkable && !this.isBlockedByObstacle(nextX, this.playerZ, 0.44)) {
            this.playerX = nextX;
          } else {
            blockedHit = true;
          }
          const gZ = getGroundInfoAt(this.playerX, nextZ);
          if (gZ.onWalkable && !this.isBlockedByObstacle(this.playerX, nextZ, 0.44)) {
            this.playerZ = nextZ;
          } else {
            blockedHit = true;
          }

          // High-speed dash impact into obstacle triggers subtle stumble ragdoll momentum
          if (blockedHit && dashHeld && Math.hypot(this.playerX - prevX, this.playerZ - prevZ) < 0.02 * speed * dt) {
            this.triggerImpactRagdoll(-moveX, -moveZ, 'Bumped during sprint!');
          }

          // Align heading cleanly with actual displacement direction (prevents crab-sliding)
          const dispX = this.playerX - prevX;
          const dispZ = this.playerZ - prevZ;
          const dispLen = Math.hypot(dispX, dispZ);
          const alignX = dispLen > 0.002 ? dispX / dispLen : moveX;
          const alignZ = dispLen > 0.002 ? dispZ / dispLen : moveZ;
          const targetHeading = Math.atan2(alignX, alignZ);
          let diff = targetHeading - this.playerHeading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.playerHeading += diff * (1 - Math.exp(-16 * dt));
        }
      }

      const gFinal = getGroundInfoAt(this.playerX, this.playerZ);
      this.playerY = gFinal.y;
      this.insideTunnel = gFinal.inTunnel;

      // Exact root-velocity-locked stride phase (Zero foot sliding!)
      const actualVx = (this.playerX - prevX) / Math.max(dt, 0.0001);
      const actualVz = (this.playerZ - prevZ) / Math.max(dt, 0.0001);
      const actualSpeed = Math.hypot(actualVx, actualVz);

      // Compute forward vs strafe projection relative to character facing
      const faceX = Math.sin(this.playerHeading);
      const faceZ = Math.cos(this.playerHeading);
      const fwdProj = actualSpeed > 0.15 ? (actualVx * faceX + actualVz * faceZ) / actualSpeed : 1;
      const strafeProj = actualSpeed > 0.15 ? (actualVx * faceZ - actualVz * faceX) / actualSpeed : 0;

      if (actualSpeed > 0.25 && this.ragdollBlend < 0.2) {
        // Stride cycle directly tied to distance traveled (stride circumference ~ 1.85m)
        const strideFreq = (actualSpeed / 1.85) * Math.PI * 2;
        this.walkAnimPhase += strideFreq * dt;

        const amp = Math.min(1, actualSpeed / 7.2) * (this.isDashing ? 0.85 : 0.65);
        const s = Math.sin(this.walkAnimPhase);
        const c = Math.cos(this.walkAnimPhase);

        // Two-bone knee flexion & ankle lift on swing leg, straight plant on stance leg
        const swingL = s * amp * fwdProj;
        const swingR = -s * amp * fwdProj;
        this.carrier.leftLeg.rotation.x = swingL;
        this.carrier.rightLeg.rotation.x = swingR;
        this.carrier.leftLeg.rotation.z = s * amp * 0.45 * strafeProj;
        this.carrier.rightLeg.rotation.z = -s * amp * 0.45 * strafeProj;

        this.carrier.leftKnee.rotation.x = Math.max(0, -s) * amp * 1.15;
        this.carrier.rightKnee.rotation.x = Math.max(0, s) * amp * 1.15;

        // Ground-contact synced hip bob & dash forward lean
        this.carrier.bodyPivot.position.y = 0.72 + Math.abs(c) * 0.055 * amp;
        this.carrier.bodyPivot.rotation.x = THREE.MathUtils.damp(
          this.carrier.bodyPivot.rotation.x,
          this.isDashing ? 0.2 : 0.05,
          10,
          dt,
        );
        this.carrier.bodyPivot.rotation.z = THREE.MathUtils.damp(
          this.carrier.bodyPivot.rotation.z,
          -strafeProj * 0.12,
          10,
          dt,
        );

        this.carrier.leftArm.rotation.x = -s * amp * 0.75;
        this.carrier.rightArm.rotation.x = this.carrier.carriedPackage.visible ? -0.92 : s * amp * 0.75;
        soundEngine.playFootstep(this.insideBuilding !== null);
      } else {
        // Smooth rest settle
        this.carrier.leftLeg.rotation.x = THREE.MathUtils.damp(this.carrier.leftLeg.rotation.x, 0, 12, dt);
        this.carrier.rightLeg.rotation.x = THREE.MathUtils.damp(this.carrier.rightLeg.rotation.x, 0, 12, dt);
        this.carrier.leftLeg.rotation.z = THREE.MathUtils.damp(this.carrier.leftLeg.rotation.z, 0, 12, dt);
        this.carrier.rightLeg.rotation.z = THREE.MathUtils.damp(this.carrier.rightLeg.rotation.z, 0, 12, dt);
        this.carrier.leftKnee.rotation.x = THREE.MathUtils.damp(this.carrier.leftKnee.rotation.x, 0, 12, dt);
        this.carrier.rightKnee.rotation.x = THREE.MathUtils.damp(this.carrier.rightKnee.rotation.x, 0, 12, dt);
        this.carrier.bodyPivot.position.y = THREE.MathUtils.damp(this.carrier.bodyPivot.position.y, 0.72, 12, dt);
        this.carrier.bodyPivot.rotation.x = THREE.MathUtils.damp(this.carrier.bodyPivot.rotation.x, 0, 12, dt);
        this.carrier.bodyPivot.rotation.z = THREE.MathUtils.damp(this.carrier.bodyPivot.rotation.z, 0, 12, dt);
        this.carrier.leftArm.rotation.x = THREE.MathUtils.damp(this.carrier.leftArm.rotation.x, 0, 12, dt);
        this.carrier.rightArm.rotation.x = THREE.MathUtils.damp(
          this.carrier.rightArm.rotation.x,
          this.carrier.carriedPackage.visible ? -0.85 : 0,
          12,
          dt,
        );
      }

      // Apply Ragdoll Impact Blend over animated pose (smooth momentum instead of snapping!)
      if (this.ragdollBlend > 0.01) {
        const b = this.ragdollBlend;
        const localHitFwd = this.ragdollImpX * faceX + this.ragdollImpZ * faceZ;
        const localHitSide = this.ragdollImpX * faceZ - this.ragdollImpZ * faceX;
        this.carrier.bodyPivot.position.y = THREE.MathUtils.lerp(this.carrier.bodyPivot.position.y, 0.36, b);
        this.carrier.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.carrier.bodyPivot.rotation.x, localHitFwd * 1.05, b);
        this.carrier.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.carrier.bodyPivot.rotation.z, -localHitSide * 0.95, b);
        this.carrier.headPivot.rotation.x = THREE.MathUtils.lerp(this.carrier.headPivot.rotation.x, -localHitFwd * 0.65, b);
        this.carrier.leftArm.rotation.z = THREE.MathUtils.lerp(this.carrier.leftArm.rotation.z, -1.2, b);
        this.carrier.rightArm.rotation.z = THREE.MathUtils.lerp(this.carrier.rightArm.rotation.z, 1.2, b);
        this.carrier.leftLeg.rotation.x = THREE.MathUtils.lerp(this.carrier.leftLeg.rotation.x, 0.55, b);
        this.carrier.rightLeg.rotation.x = THREE.MathUtils.lerp(this.carrier.rightLeg.rotation.x, -0.45, b);
      } else {
        this.carrier.headPivot.rotation.x = THREE.MathUtils.damp(this.carrier.headPivot.rotation.x, 0, 10, dt);
        this.carrier.leftArm.rotation.z = THREE.MathUtils.damp(this.carrier.leftArm.rotation.z, 0, 10, dt);
        this.carrier.rightArm.rotation.z = THREE.MathUtils.damp(this.carrier.rightArm.rotation.z, 0, 10, dt);
      }

      this.carrier.group.position.set(this.playerX, this.playerY, this.playerZ);
      this.carrier.group.rotation.y = this.playerHeading;

      // Building cutaway detection
      let newInside: EnterableBuilding | null = null;
      for (const b of this.enterables) {
        const ib = b.interiorBounds;
        if (this.playerX >= ib.minX && this.playerX <= ib.maxX && this.playerZ >= ib.minZ && this.playerZ <= ib.maxZ) {
          newInside = b;
          break;
        }
      }
      if (newInside !== this.insideBuilding) {
        if (this.insideBuilding?.upperShell) {
          this.insideBuilding.upperShell.visible = true;
          this.insideBuilding.roofLights.forEach((l) => (l.intensity = 1.5));
        }
        if (newInside?.upperShell) {
          newInside.upperShell.visible = false;
          newInside.roofLights.forEach((l) => (l.intensity = 2.8));
          soundEngine.playDoorEnter();
          this.showToast(`Stepped inside ${newInside.name}`);
        }
        this.insideBuilding = newInside;
      }
    } else {
      // VEHICLE SIMULATION (Bike, Truck, Boat)
      this.isDashing = false;
      if (this.insideBuilding?.upperShell) {
        this.insideBuilding.upperShell.visible = true;
        this.insideBuilding = null;
      }

      const v = this.currentVehicle;
      const maxFwd = v.type === 'truck' ? 24 : v.type === 'boat' ? 22 : 16.5;
      const accel = v.type === 'truck' ? 24 : v.type === 'boat' ? 14 : 20;
      const boost = this.fikaBoostSeconds > 0 && v.type === 'bike' ? 1.25 : 1.0;

      if (fwdInput > 0) {
        v.speed = Math.min(maxFwd * boost, v.speed + accel * dt);
      } else if (fwdInput < 0) {
        v.speed = Math.max(-maxFwd * 0.45, v.speed - accel * 1.15 * dt);
      } else {
        v.speed *= Math.exp(-3.4 * dt);
        if (Math.abs(v.speed) < 0.08) v.speed = 0;
      }

      const turnRate = v.type === 'boat' ? 1.75 : v.type === 'bike' ? 2.6 : 2.15;
      const speedFactor =
        v.type === 'boat'
          ? 0.55 + 0.45 * Math.min(1, Math.abs(v.speed) / 8)
          : Math.min(1, Math.abs(v.speed) / 4);
      const steerDir = v.speed >= -0.1 ? 1 : -1;
      v.heading += turnInput * turnRate * speedFactor * steerDir * dt;

      const vx = Math.sin(v.heading) * v.speed;
      const vz = Math.cos(v.heading) * v.speed;
      const nextX = v.x + vx * dt;
      const nextZ = v.z + vz * dt;

      if (v.type === 'boat') {
        const g = getGroundInfoAt(nextX, nextZ);
        if (!g.onWalkable && Math.abs(nextX) < 235 && Math.abs(nextZ) < 235) {
          v.x = nextX;
          v.z = nextZ;
        } else {
          v.speed *= -0.25;
        }
        v.y = WATER_Y + Math.sin(this.elapsedSeconds * 2.4) * 0.08;
        v.group.rotation.z = THREE.MathUtils.damp(
          v.group.rotation.z,
          -turnInput * 0.09 * Math.min(1, Math.abs(v.speed) / 10),
          6,
          dt,
        );
        v.group.rotation.x = THREE.MathUtils.damp(
          v.group.rotation.x,
          -Math.min(1, Math.abs(v.speed) / 20) * 0.06,
          6,
          dt,
        );
        if (Math.abs(v.speed) > 4 && Math.random() < dt * 18) {
          this.spawnParticles(
            v.x - Math.sin(v.heading) * 3.2,
            WATER_Y + 0.1,
            v.z - Math.cos(v.heading) * 3.2,
            2,
            true,
          );
        }
      } else {
        const radius = v.type === 'truck' ? 1.55 : 0.75;
        const allowCheck = (px: number, pz: number) => {
          const g = getGroundInfoAt(px, pz);
          const surfaceOk = v.type === 'bike' ? g.onWalkable : g.onVehicleRoad;
          return surfaceOk && !this.isBlockedByObstacle(px, pz, radius);
        };
        if (allowCheck(nextX, v.z)) v.x = nextX;
        else v.speed *= 0.4;
        if (allowCheck(v.x, nextZ)) v.z = nextZ;
        else v.speed *= 0.4;

        const gFinal = getGroundInfoAt(v.x, v.z);
        v.y = gFinal.y;
        this.insideTunnel = gFinal.inTunnel;

        for (const w of v.wheels) {
          w.rotation.x += (v.speed / 0.42) * dt;
        }
      }

      v.group.position.set(v.x, v.y, v.z);
      v.group.rotation.y = v.heading;
      this.playerX = v.x;
      this.playerY = v.y;
      this.playerZ = v.z;
      this.playerHeading = v.heading;

      if (!this.isDraggingCam && Math.abs(v.speed) > 1.5) {
        const desiredYaw = v.heading + Math.PI;
        let diff = desiredYaw - this.camYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.camYaw += diff * (1 - Math.exp(-2.4 * dt));
      }
    }
  }

  private updateCameraAndAtmosphere(dt: number) {
    this.waterUniforms.uTime.value = this.elapsedSeconds;
    if (this.cinemaPass) {
      this.cinemaPass.uniforms.uTime.value = this.elapsedSeconds;
    }
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.85;
    }

    // Subtle floating dust mote drift in sunlit air
    if (this.dustMotes.visible) {
      this.dustMotes.rotation.y = Math.sin(this.elapsedSeconds * 0.06) * 0.03;
      this.dustMotes.position.y = Math.sin(this.elapsedSeconds * 0.45) * 0.28;
    }

    this.beaconMap.forEach((group, id) => {
      const icon = group.children[1];
      if (icon) {
        icon.rotation.y += dt * 1.8;
        icon.position.y = 1.65 + Math.sin(this.elapsedSeconds * 3 + id.length) * 0.18;
      }
    });

    for (const p of this.particlePool) {
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 9.8 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const s = Math.max(0.01, p.life / p.maxLife);
        p.mesh.scale.setScalar(s);
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    if (this.phase === 'title') {
      const t = performance.now() * 0.00016;
      _camIdeal.set(Math.sin(t) * 62, 26 + Math.sin(t * 1.5) * 4, Math.cos(t) * 62 - 18);
      _camTarget.set(0, 5, -18);
      this.camera.position.lerp(_camIdeal, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(_camTarget);
      return;
    }

    // 35mm Over-the-Shoulder Third-Person Framing!
    const isFoot = this.currentVehicle === null;
    const targetDist = this.insideBuilding
      ? 8.5
      : this.insideTunnel
        ? 9.5
        : this.currentVehicle?.type === 'boat'
          ? Math.max(this.camDist, 18)
          : isFoot
            ? Math.min(this.camDist, 11.5)
            : Math.max(this.camDist, 14.5);
    const targetPitch = this.insideBuilding ? 0.48 : this.insideTunnel ? 0.24 : this.camPitch;

    const horiz = Math.cos(targetPitch) * targetDist;
    const vert = Math.sin(targetPitch) * targetDist;

    // Right-shoulder offset puts the carrier gracefully left-of-center, opening the street ahead
    const shoulderOffset = isFoot ? 1.15 : this.currentVehicle?.type === 'truck' ? 1.5 : 1.0;
    _shoulderRight.set(Math.cos(this.camYaw) * shoulderOffset, 0, -Math.sin(this.camYaw) * shoulderOffset);

    _camTarget.set(
      this.playerX + _shoulderRight.x * 0.65,
      this.playerY + (isFoot ? 1.65 : 1.85),
      this.playerZ + _shoulderRight.z * 0.65,
    );
    _camIdeal.set(
      this.playerX + Math.sin(this.camYaw) * horiz + _shoulderRight.x,
      this.playerY + (isFoot ? 1.85 : 2.1) + vert,
      this.playerZ + Math.cos(this.camYaw) * horiz + _shoulderRight.z,
    );

    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      _camIdeal.x += (Math.random() - 0.5) * this.cameraShake * 0.9;
      _camIdeal.y += (Math.random() - 0.5) * this.cameraShake * 0.6;
    }

    this.camera.position.lerp(_camIdeal, 1 - Math.exp(-9.0 * dt));
    this.camera.lookAt(_camTarget);

    // Subtle dynamic FOV cue when dashing/accelerating
    const targetFov = this.isDashing || (this.currentVehicle && Math.abs(this.currentVehicle.speed) > 14) ? 43 : 39;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    this.sunLight.position.set(this.playerX + 62, this.playerY + 68, this.playerZ + 46);
    this.sunLight.target.position.set(this.playerX, this.playerY, this.playerZ);
    this.sunLight.target.updateMatrixWorld();
  }

  private emitHud() {
    const activeTarget = this.getActiveTarget();
    let targetDist = 0;
    let targetBearing = 0;
    if (activeTarget) {
      const dx = activeTarget.dropPos[0] - this.playerX;
      const dz = activeTarget.dropPos[2] - this.playerZ;
      targetDist = Math.round(Math.hypot(dx, dz));
      targetBearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
    }

    let nearbyPrompt: string | null = null;
    let nearbyActionKind: HudSnapshot['nearbyActionKind'] = null;
    const deliverable = this.findNearbyDeliverable();
    if (deliverable) {
      nearbyPrompt = `Press E · Stamp & Deliver ${deliverable.mailType} to ${deliverable.recipient}`;
      nearbyActionKind = 'deliver';
    } else if (this.insideBuilding?.canBuyFika && this.currentVehicle === null && this.fikaBoostSeconds <= 0) {
      nearbyPrompt = `Press E · Fika & Espresso (+35% stride)`;
      nearbyActionKind = 'fika';
    } else if (this.currentVehicle) {
      if (this.currentVehicle.type === 'boat') {
        const dock = this.findNearbyDock();
        if (dock) {
          nearbyPrompt = `Press F · Moor & Disembark at ${dock.name}`;
          nearbyActionKind = 'exit_vehicle';
        }
      } else {
        nearbyPrompt = `Press F · Disembark ${this.currentVehicle.name}`;
        nearbyActionKind = 'exit_vehicle';
      }
    } else {
      const nv = this.findNearbyVehicle();
      if (nv) {
        nearbyPrompt = `Press F · Board ${nv.name}`;
        nearbyActionKind = 'enter_vehicle';
      }
    }

    const pending = this.addresses.filter((a) => !this.deliveredIds.has(a.id));
    const vehicleType: VehicleType = this.currentVehicle ? this.currentVehicle.type : 'foot';
    const vehicleLabel = this.currentVehicle ? this.currentVehicle.name : 'On Foot';
    const dSummary = DISTRICTS.find((d) => d.id === this.district);

    this.onHudUpdate({
      phase: this.phase,
      quality: this.quality,
      district: this.district,
      districtName: dSummary ? dSummary.name : 'Stockholm',
      vehicle: vehicleType,
      vehicleLabel,
      speedKmh: this.currentVehicle ? Math.round(Math.abs(this.currentVehicle.speed) * 3.6) : 0,
      isDashing: this.isDashing,
      isStumbling: this.ragdollBlend > 0.15,
      insideBuildingName: this.insideBuilding ? this.insideBuilding.name : null,
      insideBuildingKind: this.insideBuilding ? this.insideBuilding.kind : null,
      insideTunnel: this.insideTunnel,
      fikaBoostSeconds: Math.ceil(this.fikaBoostSeconds),
      score: this.score,
      deliveriesDone: this.deliveredIds.size,
      deliveriesTotal: this.addresses.length,
      lettersRemaining: pending.filter((a) => a.mailType === 'letter').length,
      packagesRemaining: pending.filter((a) => a.mailType === 'package').length,
      activeTarget,
      targetDistanceM: targetDist,
      targetBearingDeg: targetBearing,
      nearbyPrompt,
      nearbyActionKind,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      muted: soundEngine.isMuted(),
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerHeading: this.playerHeading,
      addresses: this.addresses.map((a) => ({
        id: a.id,
        streetName: a.streetName,
        buildingName: a.buildingName,
        mailType: a.mailType,
        isInterior: a.isInterior,
        delivered: this.deliveredIds.has(a.id),
        x: a.dropPos[0],
        z: a.dropPos[2],
      })),
      toastMessage: this.toastMessage,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.phase === 'playing') {
      this.updateSimulation(dt);
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }

    this.updateCameraAndAtmosphere(dt);

    if (this.isSoftwareGl || this.quality === 'low' || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);

    this.composer?.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.textures.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
