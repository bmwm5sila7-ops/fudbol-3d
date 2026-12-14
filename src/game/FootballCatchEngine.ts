import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { StadiumAudioEngine } from './audio';
import {
  GOAL_HEIGHT,
  GOAL_WIDTH,
  createBallMaterials,
  createFootballGoal,
  createGoalkeeperGloves,
  createStadiumEnvironment,
} from './models';
import { BALL_STYLES, createContactShadowTexture } from './textures';
import { BallStyleId, CatchFeedback, GamePhase, GameSnapshot } from './types';

const HIGHSCORE_STORAGE_KEY = 'football_catch_3d_highscore_v1';
const MUTE_STORAGE_KEY = 'football_catch_3d_muted_v1';
const MAX_LIVES = 5;
const CATCH_Z = -0.35;
const GOAL_HALF_W = GOAL_WIDTH / 2;

// Pre-allocated math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();

interface ActiveBall {
  mesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  targetRing: THREE.Mesh;
  styleId: BallStyleId;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  elapsed: number;
  duration: number;
  arcHeight: number;
  curveAmount: number;
  spinAxis: THREE.Vector3;
  spinSpeed: number;
  state: 'flying' | 'caught' | 'missed';
  postTimer: number;
  missVelocity: THREE.Vector3;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface EngineCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
  onFeedback: (feedback: CatchFeedback) => void;
}

export class FootballCatchEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private audio: StadiumAudioEngine;

  // Scene Actors & Props
  private stadiumSpectators: THREE.InstancedMesh | null = null;
  private spectatorBasePositions: Float32Array<ArrayBufferLike> = new Float32Array(0);
  private spectatorPhases: Float32Array<ArrayBufferLike> = new Float32Array(0);
  private crowdExcitement = 0;

  private goalNetGroup: THREE.Group | null = null;
  private netShake = 0;

  private glovesGroup: THREE.Group | null = null;
  private leftGlove: THREE.Group | null = null;
  private rightGlove: THREE.Group | null = null;

  // Ball assets & pools
  private ballGeo: THREE.SphereGeometry | null = null;
  private ballMaterials: Record<BallStyleId, THREE.MeshPhysicalMaterial> | null = null;
  private shadowGeo: THREE.PlaneGeometry | null = null;
  private shadowMat: THREE.MeshBasicMaterial | null = null;
  private targetRingGeo: THREE.RingGeometry | null = null;
  private activeBalls: ActiveBall[] = [];

  // Particle pool
  private particles: BurstParticle[] = [];
  private particleGeo: THREE.SphereGeometry | null = null;

  private disposables: Array<{ dispose: () => void }> = [];

  // Game State
  private phase: GamePhase = 'menu';
  private score = 0;
  private highScore = 0;
  private stage = 1;
  private lives = MAX_LIVES;
  private perfectCatches = 0;
  private totalShots = 0;
  private isNewRecord = false;
  private spawnTimer = 0.8;
  private feedbackSeq = 1;
  private webglError = false;

  // Keeper Controls State
  private keeperX = 0;
  private keeperY = 1.25;
  private targetKeeperX = 0;
  private targetKeeperY = 1.25;
  private pointerActive = false;
  private keys: Record<string, boolean> = {};
  private catchLungeTimer = 0;
  private timingWindowTimer = 0;
  private cameraShake = 0;

  // Touch drag tracking
  private touchLastX = 0;
  private touchLastY = 0;
  private isTouching = false;

  // Bound event listeners
  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.highScore = this.loadHighScore();
    const savedMute = this.loadMuteState();
    this.audio = new StadiumAudioEngine(savedMute);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f2036);
    this.scene.fog = new THREE.FogExp2(0x11243d, 0.0115);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 180);
    this.camera.position.set(0, 2.3, 3.8);
    this.camera.lookAt(0, 1.35, -14);

    this.boundResize = this.handleResize.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);

    this.initRendererAndScene();
    this.bindEvents();
    this.emitSnapshot();
    this.startLoop();
  }

  private loadHighScore(): number {
    try {
      const val = Number(localStorage.getItem(HIGHSCORE_STORAGE_KEY) || '0');
      return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(val: number) {
    try {
      localStorage.setItem(HIGHSCORE_STORAGE_KEY, String(val));
    } catch {
      // Ignore storage quota errors
    }
  }

  private loadMuteState(): boolean {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private saveMuteState(muted: boolean) {
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
    } catch {
      // Ignore storage errors
    }
  }

  private detectSoftwareGl(): boolean {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private initRendererAndScene() {
    this.isSoftwareGl = this.detectSoftwareGl();

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
      );
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';

      renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.webglError = true;
        this.emitSnapshot();
      });
      renderer.domElement.addEventListener('webglcontextrestored', () => {
        this.webglError = false;
        this.emitSnapshot();
      });

      this.container.innerHTML = '';
      this.container.appendChild(renderer.domElement);
      this.renderer = renderer;

      // Studio / Stadium Environment Map
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = envTex;
      this.disposables.push(envTex);
      pmremGenerator.dispose();

      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      // 3-Point Stadium Lighting (Warm Key + Cool Sky Hemisphere + Rim Light)
      const hemi = new THREE.HemisphereLight(0x93c5fd, 0x164223, 0.85);
      hemi.position.set(0, 40, 0);
      this.scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
      keyLight.position.set(16, 26, 10);
      keyLight.castShadow = !this.isSoftwareGl;
      keyLight.shadow.mapSize.width = 2048;
      keyLight.shadow.mapSize.height = 2048;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 85;
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 22;
      keyLight.shadow.camera.bottom = -22;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
      this.scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.95);
      rimLight.position.set(-18, 16, -42);
      this.scene.add(rimLight);

      // Build Stadium, Goal & Gloves
      const stadium = createStadiumEnvironment(maxAniso);
      this.scene.add(stadium.group);
      this.stadiumSpectators = stadium.spectators;
      this.spectatorBasePositions = stadium.spectatorBasePositions;
      this.spectatorPhases = stadium.spectatorPhases;
      this.disposables.push(...stadium.disposables);

      const goal = createFootballGoal(maxAniso);
      this.scene.add(goal.group);
      this.goalNetGroup = goal.netGroup;
      this.disposables.push(...goal.disposables);

      const gloves = createGoalkeeperGloves();
      gloves.group.position.set(0, this.keeperY, CATCH_Z);
      this.scene.add(gloves.group);
      this.glovesGroup = gloves.group;
      this.leftGlove = gloves.leftGlove;
      this.rightGlove = gloves.rightGlove;
      this.disposables.push(...gloves.disposables);

      // Shared Football Geometries & Materials
      this.ballGeo = new THREE.SphereGeometry(0.31, 32, 24);
      const ballMats = createBallMaterials(maxAniso);
      this.ballMaterials = ballMats.materials;
      this.disposables.push(this.ballGeo, ...ballMats.disposables);

      const contactShadowTex = createContactShadowTexture();
      this.shadowGeo = new THREE.PlaneGeometry(1.05, 1.05);
      this.shadowMat = new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      this.targetRingGeo = new THREE.RingGeometry(0.28, 0.36, 28);
      this.disposables.push(contactShadowTex, this.shadowGeo, this.shadowMat, this.targetRingGeo);

      this.particleGeo = new THREE.SphereGeometry(0.06, 8, 8);
      this.disposables.push(this.particleGeo);

      if (!this.isSoftwareGl) {
        renderer.compile(this.scene, this.camera);
      }
    } catch {
      this.webglError = true;
      this.emitSnapshot();
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.container.addEventListener('mousemove', this.boundMouseMove);
    this.container.addEventListener('mousedown', this.boundMouseDown);
    this.container.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    this.container.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    this.container.addEventListener('touchend', this.boundTouchEnd);
  }

  private handleResize() {
    if (!this.renderer) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  private handleKeyDown(e: KeyboardEvent) {
    this.keys[e.code] = true;

    if (e.code === 'Space') {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.triggerCatchAction();
      }
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.keys[e.code] = false;
  }

  private handleMouseMove(e: MouseEvent) {
    if (this.phase !== 'playing') return;
    const rect = this.container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1; // -1..1
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1); // -1..1

    this.pointerActive = true;
    this.targetKeeperX = THREE.MathUtils.clamp(nx * (GOAL_HALF_W - 0.15), -(GOAL_HALF_W - 0.2), GOAL_HALF_W - 0.2);
    this.targetKeeperY = THREE.MathUtils.clamp(1.45 + ny * 1.25, 0.42, GOAL_HEIGHT - 0.25);
  }

  private handleMouseDown(e: MouseEvent) {
    if (e.button !== 0) return;
    this.audio.unlock();
    if (this.phase === 'playing') {
      this.handleMouseMove(e);
      this.triggerCatchAction();
    }
  }

  private handleTouchStart(e: TouchEvent) {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    e.preventDefault();
    if (e.touches.length > 0) {
      const t = e.touches[0];
      this.isTouching = true;
      this.touchLastX = t.clientX;
      this.touchLastY = t.clientY;
      this.pointerActive = true;
      this.triggerCatchAction();
    }
  }

  private handleTouchMove(e: TouchEvent) {
    if (this.phase !== 'playing' || !this.isTouching || e.touches.length === 0) return;
    e.preventDefault();
    const t = e.touches[0];
    const rect = this.container.getBoundingClientRect();
    const dx = (t.clientX - this.touchLastX) / Math.max(rect.width, 1);
    const dy = (t.clientY - this.touchLastY) / Math.max(rect.height, 1);
    this.touchLastX = t.clientX;
    this.touchLastY = t.clientY;

    // Smooth responsive swipe sensitivity for mobile thumbs
    this.targetKeeperX = THREE.MathUtils.clamp(
      this.targetKeeperX + dx * 9.5,
      -(GOAL_HALF_W - 0.2),
      GOAL_HALF_W - 0.2,
    );
    this.targetKeeperY = THREE.MathUtils.clamp(
      this.targetKeeperY - dy * 5.2,
      0.42,
      GOAL_HEIGHT - 0.25,
    );
  }

  private handleTouchEnd() {
    this.isTouching = false;
  }

  public triggerCatchAction() {
    this.catchLungeTimer = 0.24;
    this.timingWindowTimer = 0.24;
  }

  public startGame() {
    this.audio.unlock();
    this.clearActiveBalls();
    this.score = 0;
    this.stage = 1;
    this.lives = MAX_LIVES;
    this.perfectCatches = 0;
    this.totalShots = 0;
    this.isNewRecord = false;
    this.spawnTimer = 0.55;
    this.keeperX = 0;
    this.keeperY = 1.25;
    this.targetKeeperX = 0;
    this.targetKeeperY = 1.25;
    this.phase = 'playing';

    this.audio.startCrowdAmbience();
    this.audio.playWhistle();
    this.emitSnapshot();
  }

  public pauseGame() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.audio.stopCrowdAmbience();
    this.emitSnapshot();
  }

  public resumeGame() {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    this.clock.getDelta(); // Flush accumulated pause time
    this.audio.startCrowdAmbience();
    this.emitSnapshot();
  }

  public returnToMenu() {
    this.clearActiveBalls();
    this.phase = 'menu';
    this.audio.stopCrowdAmbience();
    this.emitSnapshot();
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.saveMuteState(next);
    this.emitSnapshot();
    return next;
  }

  private clearActiveBalls() {
    for (const ball of this.activeBalls) {
      this.scene.remove(ball.mesh, ball.shadowMesh, ball.targetRing);
      (ball.targetRing.material as THREE.Material).dispose();
    }
    this.activeBalls = [];
  }

  private emitSnapshot() {
    this.callbacks.onSnapshot({
      phase: this.phase,
      score: this.score,
      highScore: this.highScore,
      stage: this.stage,
      lives: this.lives,
      maxLives: MAX_LIVES,
      catchesInStage: this.score % 10,
      perfectCatches: this.perfectCatches,
      totalShots: this.totalShots,
      isNewRecord: this.isNewRecord,
      muted: this.audio.isMuted(),
      webglError: this.webglError,
    });
  }

  private emitFeedback(text: string, kind: CatchFeedback['kind'], subtext?: string) {
    this.callbacks.onFeedback({
      id: this.feedbackSeq++,
      text,
      subtext,
      kind,
    });
  }

  private spawnBall() {
    if (!this.ballGeo || !this.ballMaterials || !this.shadowGeo || !this.shadowMat || !this.targetRingGeo) {
      return;
    }

    // Unlock richer ball varieties as stages progress
    const availableStyles: BallStyleId[] = ['classic'];
    if (this.score >= 3 || this.stage >= 2) availableStyles.push('emerald');
    if (this.score >= 6 || this.stage >= 2) availableStyles.push('cobalt');
    if (this.stage >= 2) availableStyles.push('gold');
    if (this.stage >= 3) availableStyles.push('crimson');

    const styleId = availableStyles[Math.floor(Math.random() * availableStyles.length)];
    const spec = BALL_STYLES[styleId];

    const mesh = new THREE.Mesh(this.ballGeo, this.ballMaterials[styleId]);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = true;

    const shadowMesh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.02;

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(spec.accentColor),
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const targetRing = new THREE.Mesh(this.targetRingGeo, ringMat);

    // Randomize launch angle across attacking half
    const startX = THREE.MathUtils.randFloat(-9.5, 9.5);
    const startY = THREE.MathUtils.randFloat(0.32, 0.65);
    const startZ = THREE.MathUtils.randFloat(-24, -15.5);

    const targetX = THREE.MathUtils.randFloat(-(GOAL_HALF_W - 0.55), GOAL_HALF_W - 0.55);
    const targetY = THREE.MathUtils.randFloat(0.42, GOAL_HEIGHT - 0.42);

    // Progressive speed scaling per stage and score
    const baseFlight = Math.max(0.72, 1.56 - (this.stage - 1) * 0.13 - Math.min(this.score * 0.008, 0.25));
    const duration = baseFlight / spec.speedMultiplier;

    const curveSign = Math.random() > 0.5 ? 1 : -1;
    const curveAmount = curveSign * THREE.MathUtils.randFloat(0.3, 1.4) * spec.curveFactor * Math.min(1.5, 0.75 + this.stage * 0.15);
    const arcHeight = THREE.MathUtils.randFloat(0.9, 2.2);

    const spinAxis = new THREE.Vector3(
      THREE.MathUtils.randFloat(-1, 1),
      THREE.MathUtils.randFloat(-1, 1),
      THREE.MathUtils.randFloat(-1, 1),
    ).normalize();

    targetRing.position.set(targetX, targetY, CATCH_Z + 0.04);
    mesh.position.set(startX, startY, startZ);
    shadowMesh.position.set(startX, 0.02, startZ);

    this.scene.add(mesh, shadowMesh, targetRing);
    this.activeBalls.push({
      mesh,
      shadowMesh,
      targetRing,
      styleId,
      startPos: new THREE.Vector3(startX, startY, startZ),
      targetPos: new THREE.Vector3(targetX, targetY, CATCH_Z),
      elapsed: 0,
      duration,
      arcHeight,
      curveAmount,
      spinAxis,
      spinSpeed: THREE.MathUtils.randFloat(9, 17),
      state: 'flying',
      postTimer: 0,
      missVelocity: new THREE.Vector3(),
    });

    this.totalShots += 1;
    this.audio.playKick();
  }

  private spawnCatchBurst(pos: THREE.Vector3, colorHex: string) {
    if (!this.particleGeo) return;
    const count = 12;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 2.4 + Math.random() * 2.8;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.sin(angle) * speed * 0.8 + 1.1,
          THREE.MathUtils.randFloat(-1.8, 1.0),
        ),
        life: 0,
        maxLife: 0.42 + Math.random() * 0.16,
      });
    }
  }

  private updateParticles(delta: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += delta;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 7.5 * delta;
      p.mesh.position.addScaledVector(p.vel, delta);
      const ratio = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(ratio);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
    }
  }

  private updateKeeper(delta: number) {
    const moveSpeed = 10.5;
    let kx = 0;
    let ky = 0;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) kx -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) kx += 1;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) ky += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) ky -= 1;

    if (kx !== 0 || ky !== 0) {
      this.pointerActive = false;
      this.targetKeeperX = THREE.MathUtils.clamp(
        this.targetKeeperX + kx * moveSpeed * delta,
        -(GOAL_HALF_W - 0.2),
        GOAL_HALF_W - 0.2,
      );
      this.targetKeeperY = THREE.MathUtils.clamp(
        this.targetKeeperY + ky * moveSpeed * 0.72 * delta,
        0.42,
        GOAL_HEIGHT - 0.25,
      );
    }

    const prevX = this.keeperX;
    const prevY = this.keeperY;
    const dampLambda = this.pointerActive ? 18 : 15;
    this.keeperX = THREE.MathUtils.damp(this.keeperX, this.targetKeeperX, dampLambda, delta);
    this.keeperY = THREE.MathUtils.damp(this.keeperY, this.targetKeeperY, dampLambda, delta);

    if (this.catchLungeTimer > 0) this.catchLungeTimer = Math.max(0, this.catchLungeTimer - delta);
    if (this.timingWindowTimer > 0) this.timingWindowTimer = Math.max(0, this.timingWindowTimer - delta);

    if (this.glovesGroup && this.leftGlove && this.rightGlove) {
      const lungeProgress = this.catchLungeTimer > 0 ? Math.sin((this.catchLungeTimer / 0.24) * Math.PI) : 0;
      const vx = (this.keeperX - prevX) / Math.max(delta, 0.001);
      const vy = (this.keeperY - prevY) / Math.max(delta, 0.001);

      this.glovesGroup.position.set(
        this.keeperX,
        this.keeperY,
        CATCH_Z - lungeProgress * 0.34,
      );

      // Dynamic dive bank & pitch
      this.glovesGroup.rotation.z = THREE.MathUtils.damp(
        this.glovesGroup.rotation.z,
        THREE.MathUtils.clamp(-vx * 0.045, -0.45, 0.45),
        12,
        delta,
      );
      this.glovesGroup.rotation.x = THREE.MathUtils.damp(
        this.glovesGroup.rotation.x,
        THREE.MathUtils.clamp(vy * 0.03, -0.3, 0.3) + lungeProgress * 0.16,
        12,
        delta,
      );

      // Clasp inward when catching
      const claspX = 0.34 - lungeProgress * 0.14;
      this.leftGlove.position.x = -claspX;
      this.rightGlove.position.x = claspX;
      this.leftGlove.rotation.y = 0.14 + lungeProgress * 0.35;
      this.rightGlove.rotation.y = -(0.14 + lungeProgress * 0.35);
    }
  }

  private updateBalls(delta: number) {
    this.spawnTimer -= delta;
    if (this.spawnTimer <= 0) {
      this.spawnBall();
      const nextInterval = Math.max(0.62, 1.55 - (this.stage - 1) * 0.14 - Math.min(this.score * 0.005, 0.25));
      this.spawnTimer = nextInterval * THREE.MathUtils.randFloat(0.86, 1.14);
    }

    for (let i = this.activeBalls.length - 1; i >= 0; i--) {
      const b = this.activeBalls[i];

      if (b.state === 'flying') {
        b.elapsed += delta;
        const t = Math.min(b.elapsed / b.duration, 1.25);

        // Parabolic arc + lateral curve
        const px = THREE.MathUtils.lerp(b.startPos.x, b.targetPos.x, t) + Math.sin(t * Math.PI) * b.curveAmount;
        const py = THREE.MathUtils.lerp(b.startPos.y, b.targetPos.y, t) + Math.sin(t * Math.PI) * b.arcHeight;
        const pz = THREE.MathUtils.lerp(b.startPos.z, b.targetPos.z, t);

        b.mesh.position.set(px, Math.max(0.31, py), pz);
        b.mesh.rotateOnAxis(b.spinAxis, b.spinSpeed * delta);

        // Ground contact shadow follows X/Z and shrinks softly with height
        b.shadowMesh.position.set(px, 0.02, pz);
        const shadowScale = Math.max(0.45, 1.15 - py * 0.16);
        b.shadowMesh.scale.setScalar(shadowScale);

        // Target indicator ring shrinks into ball size as it approaches CATCH_Z
        const ringProgress = THREE.MathUtils.clamp(t, 0, 1);
        const ringScale = THREE.MathUtils.lerp(2.1, 0.95, ringProgress);
        b.targetRing.scale.setScalar(ringScale);
        const ringMat = b.targetRing.material as THREE.MeshBasicMaterial;
        ringMat.opacity = 0.25 + ringProgress * 0.65;
        // Highlight ring bright emerald when inside catch timing zone!
        if (pz >= CATCH_Z - 1.35 && pz <= CATCH_Z + 0.55) {
          ringMat.color.setHex(0x34d399);
        }

        // Check collision near catch plane
        if (pz >= CATCH_Z - 0.85 && pz <= CATCH_Z + 0.45) {
          const dist = Math.hypot(px - this.keeperX, py - this.keeperY);
          const isPerfectTiming = this.timingWindowTimer > 0;
          const catchRadius = isPerfectTiming ? 1.26 : 1.04;

          if (dist <= catchRadius) {
            b.state = 'caught';
            b.postTimer = 0;
            this.catchLungeTimer = 0.24;
            this.score += 1;
            if (isPerfectTiming) {
              this.perfectCatches += 1;
            }

            const prevStage = this.stage;
            const nextStage = Math.floor(this.score / 10) + 1;
            this.stage = nextStage;

            if (this.score > this.highScore) {
              this.highScore = this.score;
              this.isNewRecord = true;
              this.saveHighScore(this.highScore);
            }

            this.crowdExcitement = 1.0;
            this.cameraShake = 0.12;
            const spec = BALL_STYLES[b.styleId];
            this.spawnCatchBurst(b.mesh.position, isPerfectTiming ? '#34d399' : spec.accentColor);
            this.audio.playCatch(isPerfectTiming);

            if (nextStage > prevStage) {
              this.audio.playStageUp();
              this.crowdExcitement = 1.6;
              this.emitFeedback(
                `${nextStage}-BOSQICH OCHILDI!`,
                'stage',
                'To‘plar tezlashmoqda — diqqatni jamlang!',
              );
            } else {
              this.emitFeedback(
                isPerfectTiming ? 'ANIQ TUTISH! +1' : 'TUTILDI! +1',
                isPerfectTiming ? 'perfect' : 'catch',
                spec.nameUz,
              );
            }

            this.emitSnapshot();
            continue;
          }
        }

        // Ball passed goal line uncaught -> GOAL / MISS
        if (pz > CATCH_Z + 0.52) {
          b.state = 'missed';
          b.postTimer = 0;
          const vx = (px - b.startPos.x) / b.duration;
          b.missVelocity.set(vx * 0.45, -1.2, 6.2);
          b.targetRing.visible = false;

          this.lives = Math.max(0, this.lives - 1);
          this.netShake = 1.0;
          this.cameraShake = 0.28;
          this.audio.playMiss();
          this.emitFeedback('GOL! O‘TKAZIB YUBORDINGIZ', 'miss', `Qolgan jonlar: ${this.lives}`);

          if (this.lives <= 0) {
            this.phase = 'gameover';
            this.audio.stopCrowdAmbience();
            this.audio.playWhistle();
          }
          this.emitSnapshot();
        }
      } else if (b.state === 'caught') {
        b.postTimer += delta;
        // Snap briefly into the gloves then shrink out cleanly
        b.mesh.position.set(this.keeperX, this.keeperY, CATCH_Z - 0.24);
        b.targetRing.visible = false;
        b.shadowMesh.visible = false;
        const s = Math.max(0.01, 1 - b.postTimer / 0.16);
        b.mesh.scale.setScalar(s);
        if (b.postTimer >= 0.16) {
          this.scene.remove(b.mesh, b.shadowMesh, b.targetRing);
          (b.targetRing.material as THREE.Material).dispose();
          this.activeBalls.splice(i, 1);
        }
      } else if (b.state === 'missed') {
        b.postTimer += delta;
        b.mesh.position.addScaledVector(b.missVelocity, delta);
        b.missVelocity.y -= 9.5 * delta;
        b.missVelocity.z *= 0.94;
        if (b.mesh.position.y < 0.31) {
          b.mesh.position.y = 0.31;
          b.missVelocity.y = Math.abs(b.missVelocity.y) * 0.42;
        }
        if (b.mesh.position.z > 1.75) {
          b.mesh.position.z = 1.75;
          b.missVelocity.z *= -0.3;
        }
        b.shadowMesh.position.set(b.mesh.position.x, 0.02, b.mesh.position.z);

        if (b.postTimer >= 0.58) {
          this.scene.remove(b.mesh, b.shadowMesh, b.targetRing);
          (b.targetRing.material as THREE.Material).dispose();
          this.activeBalls.splice(i, 1);
        }
      }
    }
  }

  private updateEnvironment(delta: number, elapsed: number) {
    // Animate instanced spectators in stands
    if (this.stadiumSpectators) {
      this.crowdExcitement = Math.max(0, this.crowdExcitement - delta * 0.9);
      const count = this.stadiumSpectators.count;
      const amp = 0.055 + this.crowdExcitement * 0.16;
      const speed = 3.2 + this.crowdExcitement * 4.5;

      for (let i = 0; i < count; i++) {
        const bx = this.spectatorBasePositions[i * 3];
        const by = this.spectatorBasePositions[i * 3 + 1];
        const bz = this.spectatorBasePositions[i * 3 + 2];
        const phase = this.spectatorPhases[i];
        const bounce = Math.abs(Math.sin(elapsed * speed + phase)) * amp;

        _dummy.position.set(bx, by + bounce, bz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.stadiumSpectators.setMatrixAt(i, _dummy.matrix);
      }
      this.stadiumSpectators.instanceMatrix.needsUpdate = true;
    }

    // Net ripple response on goal conceded
    if (this.goalNetGroup) {
      if (this.netShake > 0) {
        this.netShake = Math.max(0, this.netShake - delta * 2.4);
        const wave = Math.sin(elapsed * 42) * this.netShake * 0.12;
        this.goalNetGroup.scale.set(1 + wave * 0.2, 1, 1 + Math.abs(wave) * 0.8);
      } else {
        this.goalNetGroup.scale.set(1, 1, 1);
      }
    }

    // Camera choreography: gentle idle stadium sweep in menu, responsive keeper follow in play
    if (this.phase === 'menu') {
      const panX = Math.sin(elapsed * 0.35) * 1.45;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, panX, 3, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 2.45 + Math.cos(elapsed * 0.4) * 0.12, 3, delta);
      _vecA.set(panX * 0.3, 1.35, -14);
      this.camera.lookAt(_vecA);
    } else {
      if (this.cameraShake > 0) {
        this.cameraShake = Math.max(0, this.cameraShake - delta * 1.8);
      }
      const shakeX = (Math.random() - 0.5) * this.cameraShake * 0.35;
      const shakeY = (Math.random() - 0.5) * this.cameraShake * 0.28;

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.keeperX * 0.24, 8, delta) + shakeX;
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 2.22 + (this.keeperY - 1.25) * 0.14, 8, delta) + shakeY;
      _vecA.set(this.keeperX * 0.14, 1.35, -14);
      this.camera.lookAt(_vecA);
    }
  }

  private afterDraw(cb: () => void) {
    if (!this.renderer || this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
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

  private startLoop() {
    const tick = () => {
      if (this.disposed || !this.renderer) return;
      const rawDelta = this.clock.getDelta();
      const delta = Math.min(rawDelta, 0.05);
      const elapsed = this.clock.getElapsedTime();

      if (this.phase === 'playing') {
        this.updateKeeper(delta);
        this.updateBalls(delta);
      }
      this.updateParticles(delta);
      this.updateEnvironment(delta, elapsed);

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.container.removeEventListener('mousemove', this.boundMouseMove);
    this.container.removeEventListener('mousedown', this.boundMouseDown);
    this.container.removeEventListener('touchstart', this.boundTouchStart);
    this.container.removeEventListener('touchmove', this.boundTouchMove);
    this.container.removeEventListener('touchend', this.boundTouchEnd);

    this.clearActiveBalls();
    this.particles.forEach((p) => {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    });
    this.particles = [];

    this.disposables.forEach((d) => d.dispose());
    this.disposables = [];

    this.audio.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
