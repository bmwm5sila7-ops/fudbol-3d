import * as THREE from 'three';
import { BallStyleId, BallStyleSpec } from './types';

export const BALL_STYLES: Record<BallStyleId, BallStyleSpec> = {
  classic: {
    id: 'classic',
    nameUz: 'Klassik To‘p',
    primaryColor: '#f8fafc',
    secondaryColor: '#0f172a',
    accentColor: '#cbd5e1',
    speedMultiplier: 1.0,
    curveFactor: 0.35,
  },
  gold: {
    id: 'gold',
    nameUz: 'Oltin Chempion',
    primaryColor: '#fbbf24',
    secondaryColor: '#1e1b18',
    accentColor: '#fef08a',
    speedMultiplier: 1.08,
    curveFactor: 0.75,
  },
  crimson: {
    id: 'crimson',
    nameUz: 'Tezkor Olovli',
    primaryColor: '#ef4444',
    secondaryColor: '#18181b',
    accentColor: '#fdba74',
    speedMultiplier: 1.18,
    curveFactor: 0.55,
  },
  cobalt: {
    id: 'cobalt',
    nameUz: 'Elektr Ko‘k',
    primaryColor: '#38bdf8',
    secondaryColor: '#0f172a',
    accentColor: '#e0f2fe',
    speedMultiplier: 1.05,
    curveFactor: 1.0,
  },
  emerald: {
    id: 'emerald',
    nameUz: 'Zumrad Pro',
    primaryColor: '#10b981',
    secondaryColor: '#f8fafc',
    accentColor: '#6ee7b7',
    speedMultiplier: 1.12,
    curveFactor: 0.65,
  },
};

export function createPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 1024;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base turf stripes (mowed grass pattern)
  const stripeCount = 16;
  const stripeH = height / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1b6e35' : '#22823f';
    ctx.fillRect(0, i * stripeH, width, stripeH + 1);
  }

  // Subtle organic grass blade noise
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const alpha = 0.04 + Math.random() * 0.06;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(8,35,16,${alpha})`;
    ctx.fillRect(x, y, 2, 4);
  }

  // Field boundary & markings (pitch spans width 34m, length 68m mapped onto canvas)
  // Goal is near bottom of texture (y ~ 1880), camera behind goal looking up toward y=0
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.lineWidth = 8;

  const padX = 72;
  const topY = 72;
  const bottomY = height - 160;
  const fieldW = width - padX * 2;
  const centerX = width / 2;

  // Outer pitch lines
  ctx.strokeRect(padX, topY, fieldW, bottomY - topY);

  // Halfway line & center circle near top
  const midY = topY + 220;
  ctx.beginPath();
  ctx.moveTo(padX, midY);
  ctx.lineTo(width - padX, midY);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerX, midY, 150, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.beginPath();
  ctx.arc(centerX, midY, 9, 0, Math.PI * 2);
  ctx.fill();

  // Penalty Box (18-yard box) at the defender's goal (bottom)
  const penBoxW = 540;
  const penBoxH = 390;
  ctx.strokeRect(centerX - penBoxW / 2, bottomY - penBoxH, penBoxW, penBoxH);

  // 6-yard goal area
  const goalBoxW = 280;
  const goalBoxH = 155;
  ctx.strokeRect(centerX - goalBoxW / 2, bottomY - goalBoxH, goalBoxW, goalBoxH);

  // Penalty spot
  const penSpotY = bottomY - 265;
  ctx.beginPath();
  ctx.arc(centerX, penSpotY, 9, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arc ("D") outside the 18-yard box
  ctx.beginPath();
  ctx.arc(centerX, penSpotY, 170, Math.PI * 1.22, Math.PI * 1.78);
  ctx.stroke();

  // Corner arcs
  const cornerR = 36;
  ctx.beginPath();
  ctx.arc(padX, bottomY, cornerR, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width - padX, bottomY, cornerR, Math.PI, Math.PI * 1.5);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createSoccerBallTexture(
  spec: BallStyleSpec,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const width = 512;
  const height = 256;

  // Albedo canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cCtx = colorCanvas.getContext('2d')!;

  // Bump canvas
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = spec.primaryColor;
  cCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#e5e5e5';
  bCtx.fillRect(0, 0, width, height);

  // Draw crisp geodesic-inspired soccer panel grid across equirectangular UV
  const cols = 6;
  const rows = 3;
  const cellW = width / cols;
  const cellH = height / rows;

  const drawPolygon = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radiusX: number,
    radiusY: number,
    sides: number,
    rot: number,
  ) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const px = cx + Math.cos(a) * radiusX;
      const py = cy + Math.sin(a) * radiusY;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
      const cx = c * cellW + offsetX;
      const cy = r * cellH;
      // Stretch horizontally near poles to avoid severe UV pinch
      const latFactor = Math.max(0.45, Math.sin((cy / height) * Math.PI));
      const rx = 24 / latFactor;
      const ry = 22;

      // Secondary pentagon patch
      drawPolygon(cCtx, cx, cy, rx, ry, 5, -Math.PI / 2);
      cCtx.fillStyle = spec.secondaryColor;
      cCtx.fill();

      // Accent border ring around patch
      cCtx.lineWidth = 3.2;
      cCtx.strokeStyle = spec.accentColor;
      cCtx.stroke();

      // Recessed seam groove in bump map
      drawPolygon(bCtx, cx, cy, rx + 1, ry + 1, 5, -Math.PI / 2);
      bCtx.lineWidth = 5;
      bCtx.strokeStyle = '#333333';
      bCtx.stroke();

      // Radiating panel seams
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
        const sx = cx + Math.cos(a) * rx;
        const sy = cy + Math.sin(a) * ry;
        const ex = cx + Math.cos(a) * (rx * 2.1);
        const ey = cy + Math.sin(a) * (ry * 2.1);

        cCtx.beginPath();
        cCtx.moveTo(sx, sy);
        cCtx.lineTo(ex, ey);
        cCtx.lineWidth = 2;
        cCtx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
        cCtx.stroke();

        bCtx.beginPath();
        bCtx.moveTo(sx, sy);
        bCtx.lineTo(ex, ey);
        bCtx.lineWidth = 4;
        bCtx.strokeStyle = '#404040';
        bCtx.stroke();
      }
    }
  }

  // Subtle leather grain texture
  for (let i = 0; i < 2400; i++) {
    const gx = Math.random() * width;
    const gy = Math.random() * height;
    cCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
    cCtx.fillRect(gx, gy, 2, 2);
    bCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(120,120,120,0.08)';
    bCtx.fillRect(gx, gy, 2, 2);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createGoalNetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 3.5;

  const step = 32;
  for (let x = -size; x <= size * 2; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, size);
    ctx.lineTo(x + size, 0);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

export function createAdBoardTexture(text: string, bgHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 96);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 14, 96);
  ctx.fillRect(498, 0, 14, 96);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(3, 10, 6, 0.72)');
  grad.addColorStop(0.55, 'rgba(3, 10, 6, 0.32)');
  grad.addColorStop(1, 'rgba(3, 10, 6, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
