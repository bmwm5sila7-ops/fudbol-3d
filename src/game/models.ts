import * as THREE from 'three';
import {
  BALL_STYLES,
  createAdBoardTexture,
  createGoalNetTexture,
  createPitchTexture,
  createSoccerBallTexture,
} from './textures';
import { BallStyleId } from './types';

export interface StadiumBuildResult {
  group: THREE.Group;
  spectators: THREE.InstancedMesh;
  spectatorBasePositions: Float32Array;
  spectatorPhases: Float32Array;
  disposables: Array<{ dispose: () => void }>;
}

export interface GoalBuildResult {
  group: THREE.Group;
  netGroup: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
}

export interface GlovesBuildResult {
  group: THREE.Group;
  leftGlove: THREE.Group;
  rightGlove: THREE.Group;
  disposables: Array<{ dispose: () => void }>;
}

export const GOAL_WIDTH = 7.6;
export const GOAL_HEIGHT = 3.0;
export const GOAL_DEPTH = 2.0;
export const GOAL_Z = 0; // Goal line sits at z = 0, net extends to +z behind keeper? Wait:
// Let's orient the scene clearly:
// Attacking shots come from negative Z (-24) toward the goal at Z = 0!
// Goal net extends behind the goal line from z = 0 to z = +2.1!
// Goalkeeper gloves guard the goal mouth just in front of/on the goal line around z = -0.35!
// Camera sits behind the goal / net looking out onto the pitch from z = +4.8, y = 2.45!
// Let's double check: if camera is at z = +4.8 looking at z = -10, then the net (from z = 0 to z = +2.1) sits between camera and keeper—Wait! If the net is between camera and keeper, the camera looks THROUGH the net!
// Let's think carefully: Should camera look through the net, OR should the camera be positioned slightly above/behind OR should we make the rear net crisp and translucent (like TV behind-the-goal cam) OR put the camera inside/above the crossbar looking out?
// Let's check! At z = +4.4, y = 3.35 looking at (0, 1.35, -10), the camera is ABOVE the goal crossbar (y = 3.0) and looks cleanly over the top net directly at the keeper gloves (at z = -0.5, y = 0.4..2.7) and the entire pitch!
// Let's verify the geometry of that camera angle:
// Camera at (0, 3.6, 4.4) looking at (0, 1.2, -10):
// Ray from (0, 3.6, 4.4) to (0, 0.5, -0.5) passes through z=2.0 at y = 3.6 - (2.4/4.9)*3.1 = 2.08 -> wait, the goal roof is y=3.0 from z=0 to z=2.0!
// Good catch! Let's do the math so the camera NEVER gets occluded by the top net:
// Option A: Camera at (0, 2.2, 1.4) INSIDE the goal just behind the keeper? No, then you don't see the goalposts framing the sides!
// Option B: Camera at (0, 4.2, 5.2) looking down-forward? At z=2.0, ray to (0, 0.4, -0.5) is at y = 4.2 - (3.2/5.7)*3.8 = 2.06 (still hits back net!).
// Option C: What if the camera is slightly IN FRONT/SIDE or behind-goal with an open/clean broadcast behind-goal camera at (0, 2.05, 3.6) where the rear net is ultra-fine high-transparency mesh (`opacity: 0.38`) AND the goalposts frame left & right cleanly — OR even better: what if the shots come from Z = -24 toward Z = 0, and the camera is at (0, 1.85, 3.4) with the back net transparent enough to read cleanly (real sports broadcast net-cam!), OR camera at (0, 4.6, 4.8) with a realistic tapered back net?
// Actually, let's check real football goalkeeper games (like Penalty Shooters / Keepy Uppy / Goalkeeper 3D):
// In the best 3D goalkeeper games, you want to clearly see BOTH:
// 1. The goalposts & crossbar framing the goal you're defending!
// 2. Your goalkeeper gloves clearly!
// 3. The incoming footballs from across the pitch!
// If the camera is at `(0, 2.25, 3.6)` looking at `(0, 1.35, -10)`:
// - The left goalpost is at `x = -3.8, z = 0`, right goalpost at `x = +3.8, z = 0`, crossbar at `y = 3.0, z = 0`. All 3 are completely visible framing the screen!
// - Your goalkeeper gloves are at `z = -0.35` (right in front of the goal line).
// - Behind the goal line (`z = 0` to `z = +1.8`), the goal net is rendered with `opacity: 0.34, depthWrite: false` and crisp white net strands on the sides/top/back — just like watching a penalty shootout from the behind-the-goal camera! Because the net strands are thin (`lineWidth: 2.5` on `256x256` with `repeat(10, 4)`), you see right through the mesh clearly onto the pitch without any visual clutter, while still seeing the net ripple when a ball gets past you!
// Let's check: when a ball passes `z = +0.2` (missed!), it flies into the back of the net (`z = +1.6`) and makes the net bulge/ripple! That feels SO authentic and satisfying!

export function createStadiumEnvironment(maxAnisotropy: number): StadiumBuildResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Extended outer stadium concrete/track apron (prevents floating world)
  const apronGeo = new THREE.PlaneGeometry(140, 140);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.88,
    metalness: 0.05,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;
  apron.receiveShadow = true;
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // Reddish athletic track border around pitch
  const trackGeo = new THREE.PlaneGeometry(42, 76);
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d26,
    roughness: 0.82,
    metalness: 0.04,
  });
  const track = new THREE.Mesh(trackGeo, trackMat);
  track.rotation.x = -Math.PI / 2;
  track.position.set(0, -0.02, -24);
  track.receiveShadow = true;
  group.add(track);
  disposables.push(trackGeo, trackMat);

  // 2. Main Football Pitch
  const pitchTexture = createPitchTexture(maxAnisotropy);
  const pitchGeo = new THREE.PlaneGeometry(34, 68);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTexture,
    roughness: 0.86,
    metalness: 0.02,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0, -24);
  pitch.receiveShadow = true;
  group.add(pitch);
  disposables.push(pitchTexture, pitchGeo, pitchMat);

  // 3. Perimeter Advertising Boards (along left, right, and far end)
  const adSpecs = [
    { text: 'FOOTBALL CATCH 3D', bg: '#0f172a', accent: '#10b981' },
    { text: 'STADIUM ARENA', bg: '#1e293b', accent: '#f59e0b' },
    { text: 'SUPER LIGA', bg: '#0b2545', accent: '#38bdf8' },
    { text: 'CHAMPIONS CUP', bg: '#1c1917', accent: '#ef4444' },
  ];
  const adGeo = new THREE.BoxGeometry(6.8, 1.0, 0.22);
  disposables.push(adGeo);
  const adMats = adSpecs.map((s) => {
    const tex = createAdBoardTexture(s.text, s.bg, s.accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.4,
      metalness: 0.1,
    });
    disposables.push(tex, mat);
    return mat;
  });

  // Left & right touchline boards
  for (let i = 0; i < 8; i++) {
    const zPos = 4 - i * 7.4;
    const matL = adMats[i % adMats.length];
    const boardL = new THREE.Mesh(adGeo, matL);
    boardL.position.set(-18.2, 0.5, zPos);
    boardL.rotation.y = Math.PI / 2;
    boardL.castShadow = true;
    boardL.receiveShadow = true;
    group.add(boardL);

    const matR = adMats[(i + 1) % adMats.length];
    const boardR = new THREE.Mesh(adGeo, matR);
    boardR.position.set(18.2, 0.5, zPos);
    boardR.rotation.y = -Math.PI / 2;
    boardR.castShadow = true;
    boardR.receiveShadow = true;
    group.add(boardR);
  }

  // Far end boards
  for (let i = -2; i <= 2; i++) {
    const boardFar = new THREE.Mesh(adGeo, adMats[Math.abs(i) % adMats.length]);
    boardFar.position.set(i * 7.2, 0.5, -56);
    boardFar.castShadow = true;
    boardFar.receiveShadow = true;
    group.add(boardFar);
  }

  // 4. Multi-Tier Stadium Stands
  const standMatConcrete = new THREE.MeshStandardMaterial({
    color: 0x293548,
    roughness: 0.8,
    metalness: 0.08,
  });
  const standMatRoof = new THREE.MeshStandardMaterial({
    color: 0x3b4963,
    roughness: 0.45,
    metalness: 0.45,
  });
  disposables.push(standMatConcrete, standMatRoof);

  // Helper to build a stepped stand section
  const addStandSection = (
    length: number,
    tiers: number,
    posX: number,
    posZ: number,
    rotY: number,
  ) => {
    const standGroup = new THREE.Group();
    standGroup.position.set(posX, 0, posZ);
    standGroup.rotation.y = rotY;

    for (let t = 0; t < tiers; t++) {
      const stepGeo = new THREE.BoxGeometry(length, 1.3, 2.6);
      disposables.push(stepGeo);
      const step = new THREE.Mesh(stepGeo, standMatConcrete);
      step.position.set(0, 0.65 + t * 1.25, t * 2.1);
      step.receiveShadow = true;
      standGroup.add(step);
    }

    // Overhanging stadium canopy roof
    const roofGeo = new THREE.BoxGeometry(length + 2, 0.5, tiers * 2.2 + 3);
    disposables.push(roofGeo);
    const roof = new THREE.Mesh(roofGeo, standMatRoof);
    roof.position.set(0, tiers * 1.25 + 4.5, tiers * 1.05);
    roof.rotation.x = 0.08;
    standGroup.add(roof);

    group.add(standGroup);
  };

  // Far, Left, Right, and Behind-Goal Stands
  addStandSection(48, 6, 0, -61, Math.PI);
  addStandSection(68, 5, -24, -26, -Math.PI / 2);
  addStandSection(68, 5, 24, -26, Math.PI / 2);
  addStandSection(48, 4, 0, 12, 0);

  // 5. Four Stadium Floodlight Towers (3-part composite structures)
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.4,
    metalness: 0.75,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.6,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef3c7,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  const mastGeo = new THREE.CylinderGeometry(0.45, 0.75, 24, 10);
  const headGeo = new THREE.BoxGeometry(5.6, 2.6, 0.8);
  const bulbGeo = new THREE.PlaneGeometry(5.0, 2.1);
  disposables.push(mastMat, headMat, bulbMat, mastGeo, headGeo, bulbGeo);

  const towerPositions: Array<[number, number]> = [
    [-25, -58],
    [25, -58],
    [-25, 6],
    [25, 6],
  ];
  for (const [tx, tz] of towerPositions) {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);

    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.y = 12;
    tower.add(mast);

    const head = new THREE.Mesh(headGeo, headMat);
    head.position.y = 24;
    head.lookAt(0, 0, -18);
    tower.add(head);

    const bulbs = new THREE.Mesh(bulbGeo, bulbMat);
    bulbs.position.z = 0.42;
    head.add(bulbs);

    group.add(tower);
  }

  // 6. Spectators (InstancedMesh seated in far, left, and right stands)
  const spectatorGeo = new THREE.CapsuleGeometry(0.28, 0.55, 4, 8);
  const spectatorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
  });
  disposables.push(spectatorGeo, spectatorMat);

  const spectatorEntries: Array<{ x: number; y: number; z: number; color: number }> = [];
  const jerseyColors = [0xef4444, 0x3b82f6, 0xf8fafc, 0xfbbf24, 0x10b981, 0xf97316, 0x6366f1];

  // Far stand spectators
  for (let tier = 0; tier < 5; tier++) {
    const sy = 1.65 + tier * 1.25;
    const sz = -61 - tier * 2.1;
    for (let x = -21; x <= 21; x += 1.45) {
      if (Math.random() > 0.14) {
        spectatorEntries.push({
          x: x + (Math.random() - 0.5) * 0.35,
          y: sy,
          z: sz + (Math.random() - 0.5) * 0.3,
          color: jerseyColors[Math.floor(Math.random() * jerseyColors.length)],
        });
      }
    }
  }

  // Left & Right stand spectators
  for (let tier = 0; tier < 4; tier++) {
    const sy = 1.65 + tier * 1.25;
    const offset = tier * 2.1;
    for (let z = -54; z <= 2; z += 1.65) {
      if (Math.random() > 0.16) {
        spectatorEntries.push({
          x: -24 - offset + (Math.random() - 0.5) * 0.3,
          y: sy,
          z: z + (Math.random() - 0.5) * 0.35,
          color: jerseyColors[Math.floor(Math.random() * jerseyColors.length)],
        });
      }
      if (Math.random() > 0.16) {
        spectatorEntries.push({
          x: 24 + offset + (Math.random() - 0.5) * 0.3,
          y: sy,
          z: z + (Math.random() - 0.5) * 0.35,
          color: jerseyColors[Math.floor(Math.random() * jerseyColors.length)],
        });
      }
    }
  }

  const count = spectatorEntries.length;
  const spectators = new THREE.InstancedMesh(spectatorGeo, spectatorMat, count);
  spectators.frustumCulled = false;

  const spectatorBasePositions = new Float32Array(count * 3);
  const spectatorPhases = new Float32Array(count);
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const entry = spectatorEntries[i];
    spectatorBasePositions[i * 3] = entry.x;
    spectatorBasePositions[i * 3 + 1] = entry.y;
    spectatorBasePositions[i * 3 + 2] = entry.z;
    spectatorPhases[i] = Math.random() * Math.PI * 2;

    dummy.position.set(entry.x, entry.y, entry.z);
    const s = 0.88 + Math.random() * 0.24;
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    spectators.setMatrixAt(i, dummy.matrix);

    tempColor.setHex(entry.color);
    spectators.setColorAt(i, tempColor);
  }
  spectators.instanceMatrix.needsUpdate = true;
  if (spectators.instanceColor) spectators.instanceColor.needsUpdate = true;
  spectators.computeBoundingSphere();
  group.add(spectators);

  return { group, spectators, spectatorBasePositions, spectatorPhases, disposables };
}

export function createFootballGoal(maxAnisotropy: number): GoalBuildResult {
  const group = new THREE.Group();
  const netGroup = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const postRadius = 0.11;
  const halfW = GOAL_WIDTH / 2;

  // Satin white powder-coated aluminum posts
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.26,
    metalness: 0.38,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.3,
    metalness: 0.72,
  });
  const supportMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.36,
    metalness: 0.55,
  });
  disposables.push(postMat, jointMat, supportMat);

  // Left & Right Upright Posts (pivoted at ground y=0)
  const uprightGeo = new THREE.CylinderGeometry(postRadius, postRadius, GOAL_HEIGHT, 20);
  const leftPost = new THREE.Mesh(uprightGeo, postMat);
  leftPost.position.set(-halfW, GOAL_HEIGHT / 2, GOAL_Z);
  leftPost.castShadow = true;
  leftPost.receiveShadow = true;
  group.add(leftPost);

  const rightPost = new THREE.Mesh(uprightGeo, postMat);
  rightPost.position.set(halfW, GOAL_HEIGHT / 2, GOAL_Z);
  rightPost.castShadow = true;
  rightPost.receiveShadow = true;
  group.add(rightPost);

  // Crossbar
  const crossbarGeo = new THREE.CylinderGeometry(postRadius, postRadius, GOAL_WIDTH + postRadius * 2, 20);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.set(0, GOAL_HEIGHT, GOAL_Z);
  crossbar.castShadow = true;
  crossbar.receiveShadow = true;
  group.add(crossbar);

  // Corner Joint Collars
  const jointGeo = new THREE.SphereGeometry(postRadius * 1.18, 16, 16);
  const leftJoint = new THREE.Mesh(jointGeo, jointMat);
  leftJoint.position.set(-halfW, GOAL_HEIGHT, GOAL_Z);
  group.add(leftJoint);

  const rightJoint = new THREE.Mesh(jointGeo, jointMat);
  rightJoint.position.set(halfW, GOAL_HEIGHT, GOAL_Z);
  group.add(rightJoint);

  // Rear ground base frame + angled net support bars
  const baseSideGeo = new THREE.CylinderGeometry(0.055, 0.055, GOAL_DEPTH, 12);
  const leftBase = new THREE.Mesh(baseSideGeo, supportMat);
  leftBase.rotation.x = Math.PI / 2;
  leftBase.position.set(-halfW, 0.055, GOAL_DEPTH / 2);
  group.add(leftBase);

  const rightBase = new THREE.Mesh(baseSideGeo, supportMat);
  rightBase.rotation.x = Math.PI / 2;
  rightBase.position.set(halfW, 0.055, GOAL_DEPTH / 2);
  group.add(rightBase);

  const backGroundGeo = new THREE.CylinderGeometry(0.055, 0.055, GOAL_WIDTH, 12);
  const backGroundBar = new THREE.Mesh(backGroundGeo, supportMat);
  backGroundBar.rotation.z = Math.PI / 2;
  backGroundBar.position.set(0, 0.055, GOAL_DEPTH);
  group.add(backGroundBar);

  // Top & diagonal rear stanchions
  const topSideGeo = new THREE.CylinderGeometry(0.05, 0.05, GOAL_DEPTH * 0.72, 12);
  const leftTopBar = new THREE.Mesh(topSideGeo, supportMat);
  leftTopBar.rotation.x = Math.PI / 2;
  leftTopBar.position.set(-halfW, GOAL_HEIGHT - 0.04, (GOAL_DEPTH * 0.72) / 2);
  group.add(leftTopBar);

  const rightTopBar = new THREE.Mesh(topSideGeo, supportMat);
  rightTopBar.rotation.x = Math.PI / 2;
  rightTopBar.position.set(halfW, GOAL_HEIGHT - 0.04, (GOAL_DEPTH * 0.72) / 2);
  group.add(rightTopBar);

  // Back diagonal poles
  const backSlopeLen = Math.hypot(GOAL_HEIGHT, GOAL_DEPTH * 0.28);
  const backSlopeAngle = Math.atan2(GOAL_DEPTH * 0.28, GOAL_HEIGHT);
  const backSlopeGeo = new THREE.CylinderGeometry(0.05, 0.05, backSlopeLen, 12);

  const leftSlope = new THREE.Mesh(backSlopeGeo, supportMat);
  leftSlope.position.set(-halfW, GOAL_HEIGHT / 2, GOAL_DEPTH * 0.86);
  leftSlope.rotation.x = -backSlopeAngle;
  group.add(leftSlope);

  const rightSlope = new THREE.Mesh(backSlopeGeo, supportMat);
  rightSlope.position.set(halfW, GOAL_HEIGHT / 2, GOAL_DEPTH * 0.86);
  rightSlope.rotation.x = -backSlopeAngle;
  group.add(rightSlope);

  disposables.push(uprightGeo, crossbarGeo, jointGeo, baseSideGeo, backGroundGeo, topSideGeo, backSlopeGeo);

  // Goal Net (Semi-transparent mesh panels so behind-the-goal camera remains super clear)
  const netTexBack = createGoalNetTexture(maxAnisotropy);
  netTexBack.repeat.set(16, 6);
  const netTexSide = createGoalNetTexture(maxAnisotropy);
  netTexSide.repeat.set(5, 6);
  const netTexTop = createGoalNetTexture(maxAnisotropy);
  netTexTop.repeat.set(16, 4);

  const makeNetMat = (map: THREE.CanvasTexture, opacity: number) =>
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

  const backNetMat = makeNetMat(netTexBack, 0.34);
  const sideNetMat = makeNetMat(netTexSide, 0.55);
  const topNetMat = makeNetMat(netTexTop, 0.45);

  const backNetGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_HEIGHT, 12, 6);
  const backNet = new THREE.Mesh(backNetGeo, backNetMat);
  backNet.position.set(0, GOAL_HEIGHT / 2, GOAL_DEPTH * 0.88);
  backNet.rotation.x = -backSlopeAngle * 0.85;
  netGroup.add(backNet);

  const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH * 0.88, GOAL_HEIGHT, 4, 6);
  const leftNet = new THREE.Mesh(sideNetGeo, sideNetMat);
  leftNet.rotation.y = Math.PI / 2;
  leftNet.position.set(-halfW, GOAL_HEIGHT / 2, GOAL_DEPTH * 0.44);
  netGroup.add(leftNet);

  const rightNet = new THREE.Mesh(sideNetGeo, sideNetMat);
  rightNet.rotation.y = Math.PI / 2;
  rightNet.position.set(halfW, GOAL_HEIGHT / 2, GOAL_DEPTH * 0.44);
  netGroup.add(rightNet);

  const topNetGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_DEPTH * 0.74, 12, 3);
  const topNet = new THREE.Mesh(topNetGeo, topNetMat);
  topNet.rotation.x = Math.PI / 2;
  topNet.position.set(0, GOAL_HEIGHT - 0.03, GOAL_DEPTH * 0.37);
  netGroup.add(topNet);

  group.add(netGroup);

  disposables.push(
    netTexBack,
    netTexSide,
    netTexTop,
    backNetMat,
    sideNetMat,
    topNetMat,
    backNetGeo,
    sideNetGeo,
    topNetGeo,
  );

  return { group, netGroup, disposables };
}

export function createGoalkeeperGloves(): GlovesBuildResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Varied PBR materials (latex palm is grippy/matte, backhand armor is semi-gloss, strap is crisp)
  const latexPalmMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.78,
    metalness: 0.04,
  });
  const backhandMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.32,
    metalness: 0.18,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.28,
    metalness: 0.45,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.62,
    metalness: 0.1,
  });

  disposables.push(latexPalmMat, backhandMat, accentMat, strapMat);

  // Shared geometries for both gloves
  const palmShape = new THREE.Shape();
  palmShape.moveTo(-0.14, -0.15);
  palmShape.lineTo(0.14, -0.15);
  palmShape.quadraticCurveTo(0.18, 0, 0.16, 0.14);
  palmShape.quadraticCurveTo(0, 0.18, -0.16, 0.14);
  palmShape.quadraticCurveTo(-0.18, 0, -0.14, -0.15);

  const palmGeo = new THREE.ExtrudeGeometry(palmShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  palmGeo.center();

  const backPlateGeo = new THREE.BoxGeometry(0.28, 0.26, 0.045);
  const fingerGeo = new THREE.CapsuleGeometry(0.035, 0.14, 4, 10);
  const thumbGeo = new THREE.CapsuleGeometry(0.038, 0.11, 4, 10);
  const cuffGeo = new THREE.CylinderGeometry(0.11, 0.125, 0.14, 16);
  const strapGeo = new THREE.BoxGeometry(0.24, 0.065, 0.16);

  disposables.push(palmGeo, backPlateGeo, fingerGeo, thumbGeo, cuffGeo, strapGeo);

  const buildSingleGlove = (isLeft: boolean) => {
    const glove = new THREE.Group();
    const sideSign = isLeft ? -1 : 1;

    // Palm (facing forward toward incoming shots at -Z)
    const palm = new THREE.Mesh(palmGeo, latexPalmMat);
    palm.castShadow = true;
    glove.add(palm);

    // Armored backhand facing camera (+Z)
    const backPlate = new THREE.Mesh(backPlateGeo, backhandMat);
    backPlate.position.set(0, 0.01, 0.042);
    backPlate.castShadow = true;
    glove.add(backPlate);

    // Accent stripe across backhand
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.052), accentMat);
    stripe.position.set(0, 0.03, 0.045);
    glove.add(stripe);
    disposables.push(stripe.geometry);

    // 4 Fingers
    const fingerOffsets = [-0.11, -0.038, 0.038, 0.11];
    const fingerLengths = [0.92, 1.05, 1.0, 0.85];
    fingerOffsets.forEach((fx, idx) => {
      const f = new THREE.Mesh(fingerGeo, latexPalmMat);
      f.position.set(fx, 0.24 + (fingerLengths[idx] - 1) * 0.04, -0.01);
      f.scale.set(1, fingerLengths[idx], 1);
      f.rotation.x = 0.12; // Slightly cupped forward ready to catch!
      f.castShadow = true;
      glove.add(f);

      const fBack = new THREE.Mesh(fingerGeo, backhandMat);
      fBack.position.set(fx, 0.24 + (fingerLengths[idx] - 1) * 0.04, 0.016);
      fBack.scale.set(0.86, fingerLengths[idx] * 0.92, 0.65);
      fBack.rotation.x = 0.12;
      glove.add(fBack);
    });

    // Opposable Thumb (pointing inward toward center)
    const thumb = new THREE.Mesh(thumbGeo, latexPalmMat);
    thumb.position.set(-sideSign * 0.2, 0.04, -0.02);
    thumb.rotation.z = sideSign * 0.72;
    thumb.rotation.x = 0.15;
    thumb.castShadow = true;
    glove.add(thumb);

    // Wrist cuff & velcro strap
    const cuff = new THREE.Mesh(cuffGeo, backhandMat);
    cuff.position.set(0, -0.22, 0.01);
    cuff.castShadow = true;
    glove.add(cuff);

    const strap = new THREE.Mesh(strapGeo, strapMat);
    strap.position.set(0, -0.21, 0.01);
    glove.add(strap);

    return glove;
  };

  const leftGlove = buildSingleGlove(true);
  leftGlove.position.set(-0.34, 0, 0);
  leftGlove.rotation.y = 0.14;
  leftGlove.rotation.z = 0.08;

  const rightGlove = buildSingleGlove(false);
  rightGlove.position.set(0.34, 0, 0);
  rightGlove.rotation.y = -0.14;
  rightGlove.rotation.z = -0.08;

  group.add(leftGlove, rightGlove);

  return { group, leftGlove, rightGlove, disposables };
}

export function createBallMaterials(
  maxAnisotropy: number,
): { materials: Record<BallStyleId, THREE.MeshPhysicalMaterial>; disposables: Array<{ dispose: () => void }> } {
  const disposables: Array<{ dispose: () => void }> = [];
  const materials = {} as Record<BallStyleId, THREE.MeshPhysicalMaterial>;

  (Object.keys(BALL_STYLES) as BallStyleId[]).forEach((id) => {
    const spec = BALL_STYLES[id];
    const { map, bumpMap } = createSoccerBallTexture(spec, maxAnisotropy);
    const mat = new THREE.MeshPhysicalMaterial({
      map,
      bumpMap,
      bumpScale: 0.018,
      roughness: id === 'gold' ? 0.22 : 0.32,
      metalness: id === 'gold' ? 0.45 : 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    materials[id] = mat;
    disposables.push(map, bumpMap, mat);
  });

  return { materials, disposables };
}
