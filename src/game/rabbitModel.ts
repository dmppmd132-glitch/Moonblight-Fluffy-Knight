import * as THREE from 'three';
import {
  CLOAK_CONFIGS,
  SKIN_CONFIGS,
  type CloakConfig,
  type CloakId,
  type SkinConfig,
  type SkinHeadgearType,
  type SkinId,
} from './skinConfigs';
import type { WeaponId } from './weapons';
import { createCosmeticAttachmentsController } from './cosmeticBuilder';
import {
  BACK_COSMETIC_MAP,
  DEFAULT_EQUIPPED_COSMETICS,
  FUR_COLOR_COSMETIC_MAP,
  type EquippedCosmetics,
} from './cosmeticCatalog';
import { getSoftContactShadowTexture } from '../systems/visualAtmosphere';

export {
  CLOAK_CONFIGS,
  SKIN_CONFIGS,
  type CloakConfig,
  type CloakId,
  type EquippedCosmetics,
  type SkinConfig,
  type SkinHeadgearType,
  type SkinId,
  type WeaponId,
};

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * 將單位長度或膠囊基準長度的手臂網格平滑對齊於兩點之間
 */
export function alignLimbCylinder(
  mesh: THREE.Mesh,
  startPos: THREE.Vector3,
  endPos: THREE.Vector3
): void {
  _vec3C.subVectors(endPos, startPos);
  const len = Math.max(0.02, _vec3C.length());
  mesh.position.copy(startPos).addScaledVector(_vec3C, 0.5);

  const capsuleBaseHeight = mesh.userData.capsuleBaseHeight as number | undefined;
  if (capsuleBaseHeight && capsuleBaseHeight > 0) {
    const jointOverlap = (mesh.userData.capsuleJointOverlap as number | undefined) ?? 0.095;
    mesh.scale.y = (len + jointOverlap) / capsuleBaseHeight;
  } else {
    mesh.scale.y = len;
  }

  mesh.quaternion.setFromUnitVectors(_upAxis, _vec3C.normalize());
}

function createCrescentGeometry(
  innerR: number,
  outerR: number,
  arcAngle: number,
  segments: number
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = -arcAngle * 0.5 + u * arcAngle;
    const taper = Math.sin(u * Math.PI);
    const rIn = THREE.MathUtils.lerp(outerR - 0.06, innerR, taper);
    const rOut = outerR;
    const c = Math.cos(ang);
    const s = Math.sin(ang);

    positions.push(c * rIn, 0, s * rIn);
    positions.push(c * rOut, 0, s * rOut);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 動態生成極細柔的絨布/盲盒霧面質感貼圖（BumpMap + RoughnessMap，線性色彩空間）
 */
function createFurTextures(): {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  for (let i = 0; i < bImg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 24;
    const bv = Math.max(0, Math.min(255, 128 + n));
    bImg.data[i] = bv;
    bImg.data[i + 1] = bv;
    bImg.data[i + 2] = bv;

    const rv = Math.max(195, Math.min(248, 224 + (Math.random() - 0.5) * 24));
    rImg.data[i] = rv;
    rImg.data[i + 1] = rv;
    rImg.data[i + 2] = rv;
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  return { bumpMap, roughnessMap };
}

/**
 * 動態生成戰損鍛鐵微細刮痕凹凸貼圖（BumpMap，線性色彩空間）
 */
function createWeatheredMetalBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 28;
    const v = Math.max(0, Math.min(255, 128 + n));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  // 疊加細微戰損刀痕與鎚鍛紋
  ctx.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 8 + Math.random() * 24;
    const ang = Math.random() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(30,30,30,0.45)' : 'rgba(205,205,205,0.22)';
    ctx.lineWidth = i % 5 === 0 ? 1.8 : 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * 動態生成青藍色月光符文光點放射貼圖（sRGB 色彩空間）
 */
function createRuneSparkleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
  grad.addColorStop(0.0, 'rgba(240, 253, 255, 1.0)');
  grad.addColorStop(0.24, 'rgba(125, 211, 252, 0.95)');
  grad.addColorStop(0.55, 'rgba(14, 165, 233, 0.35)');
  grad.addColorStop(1.0, 'rgba(14, 165, 233, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 動態生成聖光月輪法杖外環的發光符文刻紋環貼圖（sRGB 色彩空間）
 */
function createStaffRuneRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // 深紫銅底環
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.43, 0, Math.PI * 2);
  ctx.arc(cx, cy, size * 0.33, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(30, 20, 48, 0.92)';
  ctx.fill();

  // 內外細金線邊框
  ctx.strokeStyle = 'rgba(207, 158, 62, 0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.425, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.335, 0, Math.PI * 2);
  ctx.stroke();

  // 沿圓周繪製發光淡紫藍色奧術符文刻紋
  const runeGlyphs = ['ᛟ', 'ᚱ', 'ᚦ', 'ᚨ', 'ᛉ', 'ᚲ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᛁ', 'ᛃ', 'ᛈ', 'ᛊ', 'ᛏ', 'ᛒ', 'ᛖ'];
  ctx.save();
  ctx.font = 'bold 28px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#c084fc';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#e9d5ff';
  const rGlyph = size * 0.38;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(ang) * rGlyph, cy + Math.sin(ang) * rGlyph);
    ctx.rotate(ang + Math.PI * 0.5);
    ctx.fillText(runeGlyphs[i % runeGlyphs.length], 0, 0);
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 建立帶弧度與下擺微翹展開的短版騎士肩披風幾何體（樞紐位於領口上緣）
 */
function createCurvedCapeGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number
): THREE.BufferGeometry {
  const segW = 14;
  const segH = 10;
  const geo = new THREE.PlaneGeometry(1, height, segW, segH);
  geo.translate(0, -height * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const y = pos.getY(i);
    const v = Math.min(1, Math.max(0, -y / height));
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    // 中央向後凸出包覆上背，下緣懸空不穿入腰帶與尾巴
    const wrapArc = -Math.cos(nx * Math.PI) * 0.056;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.011 * v;
    const archZ = wrapArc - 0.025 - v * 0.11 - v * v * 0.072 + wave;

    pos.setX(i, nx * width);
    pos.setZ(i, archZ);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立貼合短披風兩側與底緣的暗金色圓滑滾邊
 */
function createCapeTrimGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number
): THREE.BufferGeometry {
  const segW = 14;
  const evalCapeEdge = (nx: number, v: number): THREE.Vector3 => {
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const wrapArc = -Math.cos(nx * Math.PI) * 0.056;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.011 * v;
    const archZ = wrapArc - 0.025 - v * 0.11 - v * v * 0.072 + wave;
    return new THREE.Vector3(nx * width, -height * v, archZ - 0.006);
  };

  const points: THREE.Vector3[] = [];
  for (let j = 0; j < 4; j++) {
    points.push(evalCapeEdge(-0.5, (j / 4) * 0.97));
  }
  for (let i = 0; i <= segW; i++) {
    const nx = -0.5 + i / segW;
    points.push(evalCapeEdge(nx, 0.97));
  }
  for (let j = 3; j >= 0; j--) {
    points.push(evalCapeEdge(0.5, (j / 4) * 0.97));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 36, 0.011, 8, false);
}

/**
 * 建立「耳根微窄、中段飽滿、耳尖微尖」的水滴型柔美兔耳（LatheGeometry）
 */
function createTeardropEarGeometry(scaleRadius: number, heightScale: number): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.04 * scaleRadius, 0.02 * heightScale),
    new THREE.Vector2(0.044 * scaleRadius, 0.095 * heightScale),
    new THREE.Vector2(0.066 * scaleRadius, 0.21 * heightScale),
    new THREE.Vector2(0.082 * scaleRadius, 0.32 * heightScale),
    new THREE.Vector2(0.072 * scaleRadius, 0.41 * heightScale),
    new THREE.Vector2(0.044 * scaleRadius, 0.485 * heightScale),
    new THREE.Vector2(0.016 * scaleRadius, 0.53 * heightScale),
    new THREE.Vector2(0.0, 0.545 * heightScale),
  ];
  const geo = new THREE.LatheGeometry(profile, 24);
  geo.computeVertexNormals();
  return geo;
}

const HEAD_ELLIPSOID_RX = 0.37 * 1.16;
const HEAD_ELLIPSOID_RY = 0.37 * 0.92;
const HEAD_ELLIPSOID_RZ = 0.37 * 1.02;

function evalHeadEllipsoid(
  phi: number,
  lat: number,
  pad: number,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const cosLat = Math.cos(lat);
  return target.set(
    (HEAD_ELLIPSOID_RX + pad) * cosLat * Math.sin(phi),
    (HEAD_ELLIPSOID_RY + pad) * Math.sin(lat),
    (HEAD_ELLIPSOID_RZ + pad) * cosLat * Math.cos(phi)
  );
}

/**
 * 建立頭頂可愛立體彎曲絨毛呆毛（Fur Tuft）幾何體
 */
function createFurTuftGeometry(
  height: number,
  baseRadius: number,
  leanX: number,
  leanZ: number
): THREE.BufferGeometry {
  const radialSegs = 12;
  const heightSegs = 10;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const t = iy / heightSegs;
    const cx = leanX * Math.pow(t, 1.55);
    const cy = height * t;
    const cz = leanZ * Math.pow(t, 1.55);

    const taper =
      t === 1
        ? 0
        : Math.sin(Math.PI * (0.14 + 0.84 * t)) * Math.pow(1 - t, 0.36);
    const r = baseRadius * taper;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const ang = (ix / radialSegs) * Math.PI * 2;
      positions.push(
        cx + Math.cos(ang) * r,
        cy,
        cz + Math.sin(ang) * r * 0.86
      );
    }
  }

  const ringStride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * ringStride + ix;
      const b = a + 1;
      const c = (iy + 1) * ringStride + ix;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立女武神 V 型白銀頭冠幾何體（環繞額頭與後腦勺，正面形成 V 字護額）
 */
function createValkyrieCircletGeometry(): THREE.BufferGeometry {
  const phiSegs = 72;
  // 6 個剖面點：內下 -> 外下 -> 外中脊 -> 外上 -> 內上 -> 內中
  const profileCount = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();

  for (let i = 0; i <= phiSegs; i++) {
    const phi = -Math.PI + (i / phiSegs) * Math.PI * 2;
    const absPhi = Math.abs(phi);

    let latCenter = 0.255;
    let halfLat = 0.068;

    if (absPhi < 0.78) {
      const u = absPhi / 0.78;
      latCenter = 0.255 - 0.148 * Math.pow(1 - u, 1.15) + 0.052 * Math.sin(u * Math.PI);
      halfLat = 0.068 + 0.082 * Math.pow(1 - u, 1.35);
    }

    const cross: Array<[number, number]> = [
      [latCenter - halfLat * 0.92, -0.006],
      [latCenter - halfLat, 0.017],
      [latCenter - halfLat * 0.12, 0.031],
      [latCenter + halfLat, 0.017],
      [latCenter + halfLat * 0.92, -0.006],
      [latCenter, -0.009],
    ];

    for (const [lat, pad] of cross) {
      evalHeadEllipsoid(phi, lat, pad, p);
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let i = 0; i < phiSegs; i++) {
    const base = i * profileCount;
    const next = (i + 1) * profileCount;
    for (let k = 0; k < profileCount; k++) {
      const kNext = (k + 1) % profileCount;
      const a = base + k;
      const b = base + kNext;
      const c = next + k;
      const d = next + kNext;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立尖角朝上的對稱新月寶石幾何體（用於女武神頭冠正面護額）
 */
function createUpwardCrescentGeometry(outerR: number, depth: number): THREE.BufferGeometry {
  const theta0 = Math.PI * 0.17;
  const theta1 = Math.PI - theta0;
  const x0 = outerR * Math.cos(theta0);
  const y0 = outerR * Math.sin(theta0);
  const cy = outerR * 0.35;
  const innerR = Math.hypot(x0, y0 - cy);
  const alpha0 = Math.atan2(y0 - cy, x0);
  const alpha1 = Math.atan2(y0 - cy, -x0);

  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, theta1, Math.PI * 2 + theta0, false);
  shape.absarc(0, cy, innerR, alpha0, alpha1, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.28,
    bevelSize: depth * 0.22,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 建立女武神耳側立體水滴羽毛幾何體
 */
function createFeatherGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -width * 0.22);
  shape.quadraticCurveTo(length * 0.36, -width * 0.56, length * 0.78, -width * 0.28);
  shape.quadraticCurveTo(length * 0.96, -width * 0.08, length, width * 0.08);
  shape.quadraticCurveTo(length * 0.72, width * 0.44, length * 0.28, width * 0.36);
  shape.quadraticCurveTo(length * 0.06, width * 0.26, 0, width * 0.12);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize: thickness * 0.35,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/**
 * 計算暗金十字稜角半盔（Crusader Helm）上蓋前緣的倒 V 字眉框高度
 */
function getCrusaderVisorLat(phi: number): number {
  const absPhi = Math.abs(phi);
  if (absPhi <= 0.56) {
    // 中央眉心向下尖突 (-0.095)，越過雙眼上方拱起 (+0.16)
    return THREE.MathUtils.lerp(-0.095, 0.16, absPhi / 0.56);
  }
  if (absPhi <= 1.38) {
    // 由眼尾斜降到兩側太陽穴圓鈕位置 (-0.04)
    return THREE.MathUtils.lerp(0.16, -0.04, (absPhi - 0.56) / (1.38 - 0.56));
  }
  // 後腦勺包覆下降形成護頸輪廓
  return THREE.MathUtils.lerp(-0.04, -0.44, Math.min(1, (absPhi - 1.38) / (Math.PI - 1.38)));
}

/**
 * 建立 Low-Poly 稜角切面十字軍上盔蓋幾何體（含耳洞挖空與後方微翹護頸裙）
 */
function createCrusaderDomeGeometry(): THREE.BufferGeometry {
  const phiSegs = 18;
  const latSegs = 6;
  const positions: number[] = [];

  const evalDomePoint = (phi: number, row: number): THREE.Vector3 => {
    const v = row / latSegs;
    const minLat = getCrusaderVisorLat(phi);
    const maxLat = Math.PI * 0.485;
    const lat = THREE.MathUtils.lerp(minLat, maxLat, v);
    const pad = 0.032 + Math.sin(v * Math.PI * 0.65) * 0.01;
    return evalHeadEllipsoid(phi, lat, pad);
  };

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const cx = (a.x + b.x + c.x) / 3;
    const cy = (a.y + b.y + c.y) / 3;
    const cz = (a.z + b.z + c.z) / 3;

    // 挖空頭頂左右兩側水滴兔耳穿出洞口
    if (cy > 0.21) {
      const ex = (Math.abs(cx) - 0.166) / 0.068;
      const ez = (cz + 0.018) / 0.048;
      if (ex * ex + ez * ez < 1.0) {
        return;
      }
    }

    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const dPhi = (Math.PI * 2) / phiSegs;
  const grid: THREE.Vector3[][] = [];

  for (let r = 0; r <= latSegs; r++) {
    const rowPts: THREE.Vector3[] = [];
    const stagger = (r % 2) * dPhi * 0.5;
    for (let i = 0; i < phiSegs; i++) {
      let phi = -Math.PI + i * dPhi + stagger;
      if (phi > Math.PI) phi -= Math.PI * 2;
      rowPts.push(evalDomePoint(phi, r));
    }
    grid.push(rowPts);
  }

  for (let r = 0; r < latSegs; r++) {
    const rowA = grid[r];
    const rowB = grid[r + 1];
    const even = r % 2 === 0;
    for (let i = 0; i < phiSegs; i++) {
      const iNext = (i + 1) % phiSegs;
      if (even) {
        pushTri(rowA[i], rowA[iNext], rowB[i]);
        pushTri(rowA[iNext], rowB[iNext], rowB[i]);
      } else {
        pushTri(rowA[i], rowA[iNext], rowB[iNext]);
        pushTri(rowA[i], rowB[iNext], rowB[i]);
      }
    }
  }

  // 頭頂收口（Low-Poly 尖頂多邊形）
  const apex = evalHeadEllipsoid(0, Math.PI * 0.5, 0.04);
  const topRow = grid[latSegs];
  for (let i = 0; i < phiSegs; i++) {
    const iNext = (i + 1) % phiSegs;
    pushTri(topRow[i], topRow[iNext], apex);
  }

  // 後腦勺下緣微向外翹出的 Low-Poly 護頸裙甲片
  for (let i = 0; i < phiSegs; i++) {
    const phi0 = -Math.PI + i * dPhi;
    const phi1 = -Math.PI + (i + 1) * dPhi;
    const midPhi = (phi0 + phi1) * 0.5;
    if (Math.abs(midPhi) > 1.72) {
      const top0 = evalDomePoint(phi0, 0);
      const top1 = evalDomePoint(phi1, 0);
      const bot0 = evalHeadEllipsoid(phi0, getCrusaderVisorLat(phi0) - 0.21, 0.088);
      const bot1 = evalHeadEllipsoid(phi1, getCrusaderVisorLat(phi1) - 0.21, 0.088);
      pushTri(top0, bot0, top1);
      pushTri(top1, bot0, bot1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立 Low-Poly 稜角切面下臉頰與下巴護甲（Bevor）幾何體，留出清晰眼眶露縫
 */
function createCrusaderBevorGeometry(): THREE.BufferGeometry {
  const phiSegs = 10;
  const latSegs = 3;
  const maxPhi = 1.42;
  const positions: number[] = [];

  const evalBevorPoint = (phi: number, row: number): THREE.Vector3 => {
    const v = row / latSegs; // 0 = 下緣, 1 = 上緣
    const absPhi = Math.abs(phi);

    // 上緣：在眼睛正下方平緩掠過（y ≈ -0.10），中央略微上收露鼻頭，兩側斜向上接圓鈕
    let topLat = -0.225;
    if (absPhi <= 0.54) {
      topLat = THREE.MathUtils.lerp(-0.225, -0.29, absPhi / 0.54);
    } else {
      topLat = THREE.MathUtils.lerp(-0.29, -0.075, (absPhi - 0.54) / (maxPhi - 0.54));
    }

    // 下緣：中央下巴微尖包覆（y ≈ -0.31），兩側收高避免穿入胸甲與披風
    const botLat = THREE.MathUtils.lerp(-1.05, -0.56, Math.pow(absPhi / maxPhi, 1.25));
    const lat = THREE.MathUtils.lerp(botLat, topLat, v);

    const chinBulge = Math.max(0, 1 - absPhi / 1.1) * 0.016;
    const pad = 0.032 + chinBulge + (1 - v) * 0.008;
    return evalHeadEllipsoid(phi, lat, pad);
  };

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const dPhi = (maxPhi * 2) / phiSegs;
  const grid: THREE.Vector3[][] = [];
  for (let r = 0; r <= latSegs; r++) {
    const rowPts: THREE.Vector3[] = [];
    for (let i = 0; i <= phiSegs; i++) {
      const stagger = r % 2 === 1 && i > 0 && i < phiSegs ? dPhi * 0.25 : 0;
      const phi = -maxPhi + i * dPhi + stagger;
      rowPts.push(evalBevorPoint(phi, r));
    }
    grid.push(rowPts);
  }

  for (let r = 0; r < latSegs; r++) {
    const rowA = grid[r];
    const rowB = grid[r + 1];
    for (let i = 0; i < phiSegs; i++) {
      if ((i + r) % 2 === 0) {
        pushTri(rowA[i], rowA[i + 1], rowB[i]);
        pushTri(rowA[i + 1], rowB[i + 1], rowB[i]);
      } else {
        pushTri(rowA[i], rowA[i + 1], rowB[i + 1]);
        pushTri(rowA[i], rowB[i + 1], rowB[i]);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立貼合十字軍頭盔弧度的立體十字架幾何體
 */
function createCrusaderCrossGeometry(
  armW: number,
  armH: number,
  barThickness: number,
  depth: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = armW * 0.5;
  const hh = armH * 0.5;
  const ht = barThickness * 0.5;

  shape.moveTo(-ht, hh);
  shape.lineTo(ht, hh);
  shape.lineTo(ht, ht);
  shape.lineTo(hw, ht);
  shape.lineTo(hw, -ht);
  shape.lineTo(ht, -ht);
  shape.lineTo(ht, -hh);
  shape.lineTo(-ht, -hh);
  shape.lineTo(-ht, -ht);
  shape.lineTo(-hw, -ht);
  shape.lineTo(-hw, ht);
  shape.lineTo(-ht, ht);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geo.translate(0, 0, -depth * 0.5);

  // 微微沿 X 軸與 Y 軸向後彎曲以貼合頭盔額頭曲率
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setZ(i, z - (x * x * 1.15 + y * y * 0.95));
  }
  pos.needsUpdate = true;

  const flatGeo = geo.toNonIndexed();
  geo.dispose();
  flatGeo.computeVertexNormals();
  return flatGeo;
}

/**
 * 建立立體月牙形飾品幾何體（用於頭盔新月徽記與斗篷月紋）
 */
function createMoonCharmGeometry(outerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, -Math.PI * 0.42, Math.PI * 0.65, false);
  shape.absarc(outerR * 0.38, outerR * 0.08, outerR * 0.74, Math.PI * 0.58, -Math.PI * 0.36, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.25,
    bevelSize: depth * 0.2,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

/**
 * 動態生成稻荷神域巫祝朱紅櫻花紋樣和服貼圖（sRGB 色彩空間）
 */
function createMikoSakuraTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, size, size);

  // 細微織布橫紋
  ctx.fillStyle = 'rgba(127, 29, 29, 0.22)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }

  // 下擺白色滾邊線條
  ctx.fillStyle = '#fff1f2';
  ctx.fillRect(0, size - 14, size, 5);

  const drawSakura = (cx: number, cy: number, r: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(255, 241, 242, 0.88)';
    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.rotate((p * Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * 0.45, -r * 0.65, -r * 0.18, -r);
      ctx.lineTo(0, -r * 0.82);
      ctx.lineTo(r * 0.18, -r);
      ctx.quadraticCurveTo(r * 0.45, -r * 0.65, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.restore();
  };

  const blossoms: Array<[number, number, number]> = [
    [34, 40, 14],
    [108, 28, 10],
    [186, 52, 15],
    [232, 118, 12],
    [68, 112, 13],
    [146, 126, 11],
    [28, 188, 15],
    [104, 198, 14],
    [194, 192, 16],
    [236, 212, 11],
  ];
  for (const [bx, by, br] of blossoms) {
    drawSakura(bx, by, br);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * 建立蒼穹星界聖騎 V 型寶藍金邊額冠幾何體（含前後雙峰，不遮擋雙耳與頭頂）
 */
function createAstralCircletGeometry(): THREE.BufferGeometry {
  const phiSegs = 64;
  const profileCount = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();

  for (let i = 0; i <= phiSegs; i++) {
    const phi = -Math.PI + (i / phiSegs) * Math.PI * 2;
    const absPhi = Math.abs(phi);

    let latCenter = 0.22;
    let halfLat = 0.062;

    if (absPhi < 0.82) {
      const u = absPhi / 0.82;
      // 正面中央向上凸出額冠尖峰、下緣形成 V 字護額
      latCenter = 0.22 + 0.045 * Math.pow(1 - u, 1.25) - 0.04 * Math.sin(u * Math.PI);
      halfLat = 0.062 + 0.105 * Math.pow(1 - u, 1.35);
    } else if (absPhi > 2.35) {
      const u = (Math.PI - absPhi) / (Math.PI - 2.35);
      halfLat = 0.062 + 0.052 * Math.pow(1 - u, 1.2);
    }

    const cross: Array<[number, number]> = [
      [latCenter - halfLat * 0.9, -0.004],
      [latCenter - halfLat, 0.018],
      [latCenter, 0.03],
      [latCenter + halfLat, 0.018],
      [latCenter + halfLat * 0.9, -0.004],
      [latCenter, -0.008],
    ];

    for (const [lat, pad] of cross) {
      evalHeadEllipsoid(phi, lat, pad, p);
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let i = 0; i < phiSegs; i++) {
    const base = i * profileCount;
    const next = (i + 1) * profileCount;
    for (let k = 0; k < profileCount; k++) {
      const kNext = (k + 1) % profileCount;
      const a = base + k;
      const b = base + kNext;
      const c = next + k;
      const d = next + kNext;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立尖角護裙甲片幾何體（用於蒼穹星界聖騎前後開衩分片護裙）
 */
function createTassetPlateGeometry(
  topW: number,
  midW: number,
  height: number,
  thickness: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-topW * 0.5, 0);
  shape.lineTo(topW * 0.5, 0);
  shape.lineTo(midW * 0.5, -height * 0.62);
  shape.lineTo(0, -height);
  shape.lineTo(-midW * 0.5, -height * 0.62);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: thickness * 0.25,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/**
 * 建立緋紅血月獵人哥德三角寬簷帽幾何體（預留雙耳孔洞讓長耳完整穿出）
 */
function createHunterTricornBrimGeometry(): THREE.BufferGeometry {
  const phiSegs = 48;
  const rSegs = 5;
  const innerR = 0.14;
  const outerR = 0.52;
  const positions: number[] = [];

  const evalBrimPt = (phi: number, rFrac: number): THREE.Vector3 => {
    const r = THREE.MathUtils.lerp(innerR, outerR, rFrac);
    const x = Math.sin(phi) * r * 1.06;
    const z = Math.cos(phi) * r * 0.98;
    // 三角帽捲邊造型：左右兩側高翹、後方微翹、正前方微壓低形成經典三角輪廓
    const sideLift = Math.pow(Math.abs(Math.sin(phi)), 1.45) * 0.125;
    const backLift = Math.pow(Math.max(0, -Math.cos(phi)), 1.6) * 0.088;
    const frontDip = Math.pow(Math.max(0, Math.cos(phi)), 2.0) * -0.025;
    const y = (sideLift + backLift + frontDip) * Math.pow(rFrac, 1.35) - rFrac * 0.015;
    return new THREE.Vector3(x, y, z);
  };

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const cx = (a.x + b.x + c.x) / 3;
    const cz = (a.z + b.z + c.z) / 3;
    // 挖空左右兔耳穿出通道（對應 earL / earR 在帽緣上的投影）
    const ex = (Math.abs(cx) - 0.165) / 0.078;
    const ez = (cz + 0.02) / 0.058;
    if (ex * ex + ez * ez < 1.0) {
      return;
    }
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  const grid: THREE.Vector3[][] = [];
  for (let ir = 0; ir <= rSegs; ir++) {
    const rFrac = ir / rSegs;
    const row: THREE.Vector3[] = [];
    for (let ip = 0; ip < phiSegs; ip++) {
      const phi = (ip / phiSegs) * Math.PI * 2;
      row.push(evalBrimPt(phi, rFrac));
    }
    grid.push(row);
  }

  for (let ir = 0; ir < rSegs; ir++) {
    const rowA = grid[ir];
    const rowB = grid[ir + 1];
    for (let ip = 0; ip < phiSegs; ip++) {
      const ipNext = (ip + 1) % phiSegs;
      pushTri(rowA[ip], rowB[ip], rowA[ipNext]);
      pushTri(rowA[ipNext], rowB[ip], rowB[ipNext]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立緋紅血月獵人「高立領鋸齒短披風」幾何體（正前方喉部敞開、兩側高領立起、下擺微鋸齒）
 */
function createHunterMantleGeometry(): THREE.BufferGeometry {
  const phiSegs = 28;
  const vSegs = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  const minPhi = 0.52;
  const maxPhi = Math.PI * 2 - 0.52;

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs; // 0 = 立領頂端, 1 = 披風下擺
    for (let ip = 0; ip <= phiSegs; ip++) {
      const u = ip / phiSegs;
      const phi = THREE.MathUtils.lerp(minPhi, maxPhi, u);
      const backFactor = 0.5 - 0.5 * Math.cos(phi); // 0 = 前領口, 1 = 正後方
      const jag = Math.sin(u * Math.PI * 7.0) * 0.022 * Math.pow(v, 2.2);

      const yTop = 0.695 + backFactor * 0.035;
      const yBot = 0.43 - backFactor * 0.05 + jag;
      const y = THREE.MathUtils.lerp(yTop, yBot, v);

      const rTop = 0.285 + backFactor * 0.055;
      const rMid = 0.245;
      const rBot = 0.34 + backFactor * 0.055;
      const r = v < 0.38
        ? THREE.MathUtils.lerp(rTop, rMid, v / 0.38)
        : THREE.MathUtils.lerp(rMid, rBot, (v - 0.38) / 0.62);

      positions.push(Math.sin(phi) * r * 1.08, y, Math.cos(phi) * r * 0.96 - 0.018);
    }
  }

  const stride = phiSegs + 1;
  for (let iv = 0; iv < vSegs; iv++) {
    for (let ip = 0; ip < phiSegs; ip++) {
      const a = iv * stride + ip;
      const b = a + 1;
      const c = (iv + 1) * stride + ip;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立緋紅血月獵人「後方中央分叉長風衣下擺」（Split Coat，中央留寬缺口完整露出白尾巴）
 */
function createHunterSplitCoatSkirtGeometry(): THREE.BufferGeometry {
  const phiSegs = 26;
  const vSegs = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  // 涵蓋從左前襟繞過側面到左後擺（及鏡像右半側，中央正後方保留缺口讓圓尾巴完全露出）
  const buildHalf = (sideSign: number) => {
    const baseVertex = positions.length / 3;
    const phiStart = 0.24; // 正前方開襟
    const phiEnd = Math.PI - 0.44; // 後方中央分叉缺口（約 ±25° 留空）

    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs;
      for (let ip = 0; ip <= phiSegs; ip++) {
        const u = ip / phiSegs;
        const phi = sideSign * THREE.MathUtils.lerp(phiStart, phiEnd, u);
        const y = THREE.MathUtils.lerp(0.355, 0.115 - Math.sin(u * Math.PI) * 0.025, v);
        const r = THREE.MathUtils.lerp(0.285, 0.345, Math.pow(v, 0.85));
        positions.push(Math.sin(phi) * r * 1.07, y, Math.cos(phi) * r * 0.95);
      }
    }

    const stride = phiSegs + 1;
    for (let iv = 0; iv < vSegs; iv++) {
      for (let ip = 0; ip < phiSegs; ip++) {
        const a = baseVertex + iv * stride + ip;
        const b = a + 1;
        const c = baseVertex + (iv + 1) * stride + ip;
        const d = c + 1;
        if (sideSign > 0) {
          indices.push(a, c, b);
          indices.push(b, c, d);
        } else {
          indices.push(a, b, c);
          indices.push(b, d, c);
        }
      }
    }
  };

  buildHalf(1);
  buildHalf(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立稻荷神域巫祝「背對稱立體大紅蝴蝶結」雙環與飄帶幾何體
 */
function createRibbonLoopGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -height * 0.18);
  shape.quadraticCurveTo(width * 0.48, -height * 0.62, width, -height * 0.36);
  shape.quadraticCurveTo(width * 1.12, 0, width, height * 0.38);
  shape.quadraticCurveTo(width * 0.48, height * 0.64, 0, height * 0.2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: depth * 0.25,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

interface OrbitingRuneConfig {
  baseY: number;
  radius: number;
  angle: number;
  speed: number;
  bobAmp: number;
  phase: number;
}

export type WeaponType = WeaponId;

export interface RabbitModelRefs {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  headSocket: THREE.Group;
  backSocket: THREE.Group;
  earL: THREE.Group;
  earR: THREE.Group;
  footL: THREE.Mesh;
  footR: THREE.Mesh;
  cape: THREE.Mesh;
  weaponPivot: THREE.Group;
  weaponPivotBasePos: THREE.Vector3;
  swordGroup: THREE.Group;
  twinBladeR: THREE.Group;
  twinBladeL: THREE.Group;
  staffGroup: THREE.Group;
  scytheGroup: THREE.Group;
  bowGroup: THREE.Group;
  katanaGroup: THREE.Group;
  katanaScabbardGroup: THREE.Group;
  rightShoulderLocal: THREE.Vector3;
  rightArmMesh: THREE.Mesh;
  leftHand: THREE.Mesh;
  leftUpperArm: THREE.Mesh;
  leftForearm: THREE.Mesh;
  leftShoulderLocal: THREE.Vector3;
  leftElbowHint: THREE.Vector3;
  lowerGripAnchor: THREE.Object3D;
  bladeBaseAnchor: THREE.Object3D;
  bladeTipAnchor: THREE.Object3D;
  katanaLowerGripAnchor: THREE.Object3D;
  katanaBaseAnchor: THREE.Object3D;
  katanaTipAnchor: THREE.Object3D;
  contactShadow: THREE.Mesh;
  slashPivot: THREE.Group;
  slashVfx: THREE.Mesh;
  slashCoreVfx: THREE.Mesh;
  defaultSlashGeo: THREE.BufferGeometry;
  defaultSlashCoreGeo: THREE.BufferGeometry;
  katanaSlashGeo: THREE.BufferGeometry;
  katanaSlashCoreGeo: THREE.BufferGeometry;
  slashMat: THREE.MeshBasicMaterial;
  slashCoreMat: THREE.MeshBasicMaterial;
  slamRing: THREE.Mesh;
  slamRingMat: THREE.MeshBasicMaterial;
  setWeaponVisual: (weapon: WeaponId) => void;
  applySkin: (skinId: SkinId, cloakId?: CloakId) => void;
  getCurrentSkin: () => SkinId;
  applyCloak: (cloakId: CloakId) => void;
  getCurrentCloak: () => CloakId;
  applyCustomCosmetics: (loadout: EquippedCosmetics) => void;
  getCustomCosmetics: () => EquippedCosmetics;
  setWeaponRefinementTier: (tier: number) => void;
  updateVisuals: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * 純程式碼建構《月蝕之刃：絨毛騎士》黑暗奇幻 Q 版戰損騎士兔子角色、黑暗符文大劍、月光雙刀與可切換造型系統
 */
export function buildRabbitModel(
  scene: THREE.Scene,
  initialSkin: SkinId = 'moonlight_knight',
  initialCloak: CloakId = 'moonlight_short_cape'
): RabbitModelRefs {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };

  // =========================================================================
  // 0. 高級暖灰象牙白絨毛 PBR 材質（含視角邊緣月光冷光 Fresnel Rim）與金屬裝備材質
  // =========================================================================
  const furTextures = createFurTextures();
  trackTex(furTextures.bumpMap);
  trackTex(furTextures.roughnessMap);

  const metalBumpTex = trackTex(createWeatheredMetalBumpTexture());
  const sparkleTex = trackTex(createRuneSparkleTexture());

  const furRimColorUniform = { value: new THREE.Color(0.56, 0.86, 1.0) };

  const furMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8eaf0,
      roughness: 0.92,
      metalness: 0.0,
      bumpMap: furTextures.bumpMap,
      bumpScale: 0.011,
      roughnessMap: furTextures.roughnessMap,
      sheen: 0.86,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xcffafe),
      envMapIntensity: 0.62,
    })
  );
  furMat.customProgramCacheKey = () => 'rabbit_fur_moon_fresnel_v2';
  furMat.onBeforeCompile = (shader) => {
    shader.uniforms.uFurRimColor = furRimColorUniform;
    shader.fragmentShader =
      'uniform vec3 uFurRimColor;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      vec3 furViewDir = normalize( vViewPosition );
      float furRimDot = 1.0 - clamp( dot( normal, furViewDir ), 0.0, 1.0 );
      float furRim = pow( furRimDot, 2.75 );
      totalEmissiveRadiance += uFurRimColor * furRim * 0.44;
      `
      );
  };

  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4aec2,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.55,
    })
  );

  // 戰損迷你騎士半盔材質（霧面鍛造鐵灰：強化金屬光影對比）
  const knightHelmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424e,
      metalness: 0.9,
      roughness: 0.36,
      bumpMap: metalBumpTex,
      bumpScale: 0.01,
      envMapIntensity: 1.28,
      side: THREE.DoubleSide,
    })
  );

  // 暗銀色騎士胸甲、護頸甲與腰間護裙材質
  const knightSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x566070,
      metalness: 0.88,
      roughness: 0.28,
      bumpMap: metalBumpTex,
      bumpScale: 0.007,
      envMapIntensity: 1.32,
      side: THREE.DoubleSide,
    })
  );

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.35,
    })
  );

  const cloakVelvetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x451238,
      roughness: 0.86,
      metalness: 0.03,
      sheen: 0.95,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(0xa855f7),
      envMapIntensity: 0.58,
      side: THREE.DoubleSide,
    })
  );

  const darkGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcf9e3e,
      metalness: 0.92,
      roughness: 0.2,
      envMapIntensity: 1.38,
    })
  );

  // 款式 A：女武神白銀頭冠與珍珠白羽翼材質
  const valkyrieSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e2ec,
      metalness: 0.9,
      roughness: 0.18,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    })
  );

  const valkyrieWingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fb,
      roughness: 0.42,
      metalness: 0.1,
      clearcoat: 0.34,
      clearcoatRoughness: 0.28,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xe0f2fe),
      envMapIntensity: 0.85,
    })
  );

  const valkyrieGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.65,
      roughness: 0.12,
      metalness: 0.18,
    })
  );

  // 款式 B：暗金十字 Low-Poly 稜角鍛鐵與古暗金材質
  const crusaderIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x323947,
      metalness: 0.78,
      roughness: 0.36,
      envMapIntensity: 1.2,
      flatShading: true,
      side: THREE.DoubleSide,
    })
  );

  const crusaderGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc89b3c,
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 1.35,
      flatShading: true,
    })
  );

  const leatherBeltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x472a1c,
      roughness: 0.72,
      metalness: 0.06,
    })
  );

  const moonCoreGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.35,
      roughness: 0.14,
      metalness: 0.22,
    })
  );

  // 療癒系「豆豆眼」純黑高光澤材質
  const beanEyeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x090b10,
      roughness: 0.1,
      metalness: 0.04,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08,
    })
  );

  const eyeCatchlightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    })
  );

  const blushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf89fb7,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.45,
      metalness: 0.02,
    })
  );

  const mouthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b354b,
      roughness: 0.6,
      metalness: 0.04,
    })
  );

  // =========================================================================
  // 1. 黃金 Q 版軀幹 + 暗銀騎士胸甲 + 月光核心寶石 + 皮革腰帶與兩側金屬護裙 + 斗篷
  // =========================================================================
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 28, 22)), furMat);
  torso.scale.set(1.06, 0.94, 0.92);
  torso.position.y = 0.38;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // 暗銀色騎士半身胸甲（僅覆蓋前半身 180 度，背面絕不凸出穿模）
  const cuirassGroup = new THREE.Group();
  cuirassGroup.position.set(0, 0.38, 0.006);
  bodyPivot.add(cuirassGroup);

  const cuirassShell = new THREE.Mesh(
    trackGeo(
      new THREE.SphereGeometry(
        0.29,
        28,
        16,
        Math.PI * 0.07,
        Math.PI * 0.86,
        Math.PI * 0.21,
        Math.PI * 0.34
      )
    ),
    knightSilverMat
  );
  cuirassShell.scale.set(1.06, 0.94, 0.94);
  cuirassShell.castShadow = true;
  cuirassShell.receiveShadow = true;
  cuirassGroup.add(cuirassShell);

  // 胸甲前領口護領半環（Gorget Rim，僅覆蓋前方）
  const cuirassNeckRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.184, 0.015, 10, 22, Math.PI * 0.9)),
    darkGoldMat
  );
  cuirassNeckRim.rotation.x = Math.PI * 0.5;
  cuirassNeckRim.rotation.z = Math.PI * 0.05;
  cuirassNeckRim.position.set(0, 0.205, 0);
  cuirassNeckRim.scale.set(1.06, 0.94, 1);
  cuirassGroup.add(cuirassNeckRim);

  // 胸甲下緣前方暗金半弧鑲邊
  const cuirassLowerRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.286, 0.011, 8, 24, Math.PI * 0.88)),
    darkGoldMat
  );
  cuirassLowerRim.rotation.x = Math.PI * 0.5;
  cuirassLowerRim.rotation.z = Math.PI * 0.06;
  cuirassLowerRim.position.set(0, -0.042, 0);
  cuirassLowerRim.scale.set(1.06, 0.94, 1);
  cuirassGroup.add(cuirassLowerRim);

  // 胸甲正中央 V 字護脊裝飾
  const chestPlateRidge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, 0.16, 0.025)),
    darkGoldMat
  );
  chestPlateRidge.position.set(0, 0.085, 0.264);
  chestPlateRidge.rotation.x = -0.32;
  cuirassGroup.add(chestPlateRidge);

  // 胸甲正中央青藍色發光「月光核心寶石」
  const chestCoreGroup = new THREE.Group();
  chestCoreGroup.position.set(0, 0.1, 0.278);
  chestCoreGroup.rotation.x = -0.34;
  cuirassGroup.add(chestCoreGroup);

  const chestCoreBezel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.046, 0.01, 8, 18)),
    darkGoldMat
  );
  chestCoreGroup.add(chestCoreBezel);

  const chestCoreBack = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.014, 14)),
    knightHelmMat
  );
  chestCoreBack.rotation.x = Math.PI * 0.5;
  chestCoreBack.position.z = -0.005;
  chestCoreGroup.add(chestCoreBack);

  const chestCoreGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.036, 0)),
    moonCoreGlowMat
  );
  chestCoreGem.scale.set(0.88, 1.15, 0.62);
  chestCoreGem.position.z = 0.006;
  chestCoreGroup.add(chestCoreGem);

  // 兩側迷你圓弧肩甲（Pauldrons），貼合披風皮革領帶而不阻擋手臂
  const pauldronGeo = trackGeo(
    new THREE.SphereGeometry(0.088, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)
  );
  const pauldronTrimGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.0085, 8, 20));

  const pauldronL = new THREE.Group();
  pauldronL.position.set(0.245, 0.55, 0.06);
  pauldronL.rotation.set(0.08, 0, -0.58);
  const pauldronLPlate = new THREE.Mesh(pauldronGeo, knightSilverMat);
  pauldronLPlate.scale.set(1.04, 0.84, 1.1);
  pauldronLPlate.castShadow = true;
  pauldronL.add(pauldronLPlate);
  const pauldronLTrim = new THREE.Mesh(pauldronTrimGeo, darkGoldMat);
  pauldronLTrim.rotation.x = Math.PI * 0.5;
  pauldronLTrim.scale.set(1.04, 1.1, 1);
  pauldronL.add(pauldronLTrim);
  bodyPivot.add(pauldronL);

  const pauldronR = new THREE.Group();
  pauldronR.position.set(-0.245, 0.55, 0.06);
  pauldronR.rotation.set(0.08, 0, 0.58);
  const pauldronRPlate = new THREE.Mesh(pauldronGeo, knightSilverMat);
  pauldronRPlate.scale.set(1.04, 0.84, 1.1);
  pauldronRPlate.castShadow = true;
  pauldronR.add(pauldronRPlate);
  const pauldronRTrim = new THREE.Mesh(pauldronTrimGeo, darkGoldMat);
  pauldronRTrim.rotation.x = Math.PI * 0.5;
  pauldronRTrim.scale.set(1.04, 1.1, 1);
  pauldronR.add(pauldronRTrim);
  bodyPivot.add(pauldronR);

  // 圓肚子中間的棕色皮革騎士腰帶 + 金色新月腰帶扣 + 右側腰間立體迷你棕色皮革小腰包
  const beltGroup = new THREE.Group();
  beltGroup.position.set(0, 0.332, 0);
  bodyPivot.add(beltGroup);

  const beltStrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.28, 0.025, 12, 36)),
    leatherBeltMat
  );
  beltStrap.rotation.x = Math.PI * 0.5;
  beltStrap.scale.set(1.06, 0.92, 1.32);
  beltStrap.castShadow = true;
  beltGroup.add(beltStrap);

  // 正面金色新月腰帶扣（對應圖 1 正面三視圖）
  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(0, 0, 0.275);
  beltGroup.add(buckleGroup);

  const buckleBackPad = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.014, 16)),
    leatherBeltMat
  );
  buckleBackPad.rotation.x = Math.PI * 0.5;
  buckleGroup.add(buckleBackPad);

  const crescentBuckleMesh = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.056, 0.016)),
    darkGoldMat
  );
  crescentBuckleMesh.position.set(0.008, 0, 0.012);
  crescentBuckleMesh.rotation.z = -0.18;
  crescentBuckleMesh.castShadow = true;
  buckleGroup.add(crescentBuckleMesh);

  // 右側腰間立體迷你棕色皮革小腰包（-X 側，含皮袋主體、掀蓋、皮帶環與金色圓扣）
  const hipPouchGroup = new THREE.Group();
  hipPouchGroup.position.set(-0.292, -0.012, 0.015);
  hipPouchGroup.rotation.set(0.04, -Math.PI * 0.5, 0.14);
  beltGroup.add(hipPouchGroup);

  const pouchShape = new THREE.Shape();
  pouchShape.moveTo(-0.042, 0.036);
  pouchShape.lineTo(0.042, 0.036);
  pouchShape.lineTo(0.048, -0.038);
  pouchShape.quadraticCurveTo(0.045, -0.055, 0.025, -0.058);
  pouchShape.lineTo(-0.025, -0.058);
  pouchShape.quadraticCurveTo(-0.045, -0.055, -0.048, -0.038);
  pouchShape.closePath();

  const pouchBodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(pouchShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    })
  );
  pouchBodyGeo.translate(0, 0, -0.017);
  const pouchBody = new THREE.Mesh(pouchBodyGeo, leatherBeltMat);
  pouchBody.castShadow = true;
  hipPouchGroup.add(pouchBody);

  const pouchFlapShape = new THREE.Shape();
  pouchFlapShape.moveTo(-0.046, 0.042);
  pouchFlapShape.lineTo(0.046, 0.042);
  pouchFlapShape.lineTo(0.048, -0.006);
  pouchFlapShape.quadraticCurveTo(0, -0.024, -0.048, -0.006);
  pouchFlapShape.closePath();

  const pouchFlapGeo = trackGeo(
    new THREE.ExtrudeGeometry(pouchFlapShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2,
    })
  );
  pouchFlapGeo.translate(0, 0, -0.006);
  const pouchFlap = new THREE.Mesh(pouchFlapGeo, leatherBeltMat);
  pouchFlap.position.set(0, 0.004, 0.022);
  pouchFlap.castShadow = true;
  hipPouchGroup.add(pouchFlap);

  const pouchLoop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.044, 0.018)),
    leatherBeltMat
  );
  pouchLoop.position.set(0, 0.046, -0.012);
  hipPouchGroup.add(pouchLoop);

  const pouchClaspStud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 12)),
    darkGoldMat
  );
  pouchClaspStud.rotation.x = Math.PI * 0.5;
  pouchClaspStud.position.set(0, -0.006, 0.032);
  hipPouchGroup.add(pouchClaspStud);

  // 預留上背部配件插槽（backSocket）：棕色皮革肩帶 + 金扣 + 金邊深紫短披風（下緣精準停在腰帶上方）
  const backSocket = new THREE.Group();
  bodyPivot.add(backSocket);

  const cloakLeatherYoke = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.214, 0.022, 12, 28)),
    leatherBeltMat
  );
  cloakLeatherYoke.rotation.x = Math.PI * 0.52;
  cloakLeatherYoke.position.set(0, 0.578, -0.016);
  cloakLeatherYoke.scale.set(1.02, 0.94, 0.78);
  cloakLeatherYoke.castShadow = true;
  backSocket.add(cloakLeatherYoke);

  for (const claspSide of [-1, 1]) {
    const cloakButton = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 14)),
      darkGoldMat
    );
    cloakButton.rotation.x = Math.PI * 0.34;
    cloakButton.rotation.z = claspSide * -0.22;
    cloakButton.position.set(claspSide * 0.142, 0.562, 0.145);
    backSocket.add(cloakButton);
  }

  const cape = new THREE.Mesh(
    trackGeo(createCurvedCapeGeometry(0.35, 0.51, 0.195)),
    cloakVelvetMat
  );
  cape.position.set(0, 0.585, -0.205);
  cape.rotation.x = 0.34;
  cape.castShadow = true;
  backSocket.add(cape);

  const capeTrim = new THREE.Mesh(
    trackGeo(createCapeTrimGeometry(0.35, 0.51, 0.195)),
    darkGoldMat
  );
  cape.add(capeTrim);

  const capeRuneSigil = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.04, 0.008)),
    darkGoldMat
  );
  capeRuneSigil.position.set(0, -0.118, -0.142);
  capeRuneSigil.rotation.y = Math.PI;
  cape.add(capeRuneSigil);

  // =========================================================================
  // 1.5 三套專屬高訂服裝軀幹、披風與背飾（掛載於 backSocket，與基礎鎧甲互斥切換）
  // =========================================================================
  // --- 材質準備 ---
  const astralBlueArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.86,
      roughness: 0.24,
      bumpMap: metalBumpTex,
      bumpScale: 0.006,
      envMapIntensity: 1.32,
      side: THREE.DoubleSide,
    })
  );
  const astralGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.92,
      roughness: 0.19,
      envMapIntensity: 1.38,
      side: THREE.DoubleSide,
    })
  );
  const astralEmeraldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.45,
      roughness: 0.12,
      metalness: 0.2,
    })
  );
  const astralLightWingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      transparent: true,
      opacity: 0.86,
      roughness: 0.18,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const hunterCoatMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1f242d,
      roughness: 0.84,
      metalness: 0.08,
      sheen: 0.55,
      sheenColor: new THREE.Color(0x4b5563),
      envMapIntensity: 0.6,
      side: THREE.DoubleSide,
    })
  );
  const hunterCrimsonMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7f1d1d,
      roughness: 0.86,
      metalness: 0.04,
      sheen: 0.85,
      sheenColor: new THREE.Color(0xef4444),
      envMapIntensity: 0.58,
      side: THREE.DoubleSide,
    })
  );
  const hunterFeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.35,
      roughness: 0.58,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const hunterStrapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.65,
    })
  );
  const hunterSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      metalness: 0.9,
      roughness: 0.21,
      envMapIntensity: 1.32,
    })
  );

  const mikoSakuraTex = trackTex(createMikoSakuraTexture());
  const mikoKimonoMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: mikoSakuraTex,
      roughness: 0.85,
      metalness: 0.03,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xfda4af),
      envMapIntensity: 0.62,
      side: THREE.DoubleSide,
    })
  );
  const mikoVermilionMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      roughness: 0.8,
      metalness: 0.04,
      sheen: 0.72,
      sheenColor: new THREE.Color(0xfca5a5),
      envMapIntensity: 0.62,
      side: THREE.DoubleSide,
    })
  );
  const mikoWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff1f2,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.58,
      side: THREE.DoubleSide,
    })
  );
  const mikoGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.9,
      roughness: 0.2,
      envMapIntensity: 1.35,
    })
  );
  const foxPorcelainMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.26,
      metalness: 0.04,
      clearcoat: 0.75,
      clearcoatRoughness: 0.16,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    })
  );

  // -------------------------------------------------------------------------
  // ① 蒼穹星界聖騎（astral_paladin）身體護甲、開衩護裙與發光光翼
  // -------------------------------------------------------------------------
  const astralBodyGroup = new THREE.Group();
  astralBodyGroup.visible = false;
  backSocket.add(astralBodyGroup);

  const astralCuirass = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.292, 28, 18, 0, Math.PI * 2, Math.PI * 0.2, Math.PI * 0.42)),
    astralBlueArmorMat
  );
  astralCuirass.position.set(0, 0.382, 0.004);
  astralCuirass.scale.set(1.07, 0.95, 0.94);
  astralCuirass.castShadow = true;
  astralBodyGroup.add(astralCuirass);

  const astralCollarRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.19, 0.016, 10, 28)),
    astralGoldMat
  );
  astralCollarRim.rotation.x = Math.PI * 0.5;
  astralCollarRim.position.set(0, 0.585, 0.004);
  astralCollarRim.scale.set(1.05, 0.94, 1);
  astralBodyGroup.add(astralCollarRim);

  // 胸前金邊 V 護板與菱形翡翠寶石
  const astralChestBezel = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.056, 0)),
    astralGoldMat
  );
  astralChestBezel.scale.set(0.88, 1.25, 0.35);
  astralChestBezel.position.set(0, 0.485, 0.275);
  astralChestBezel.rotation.x = -0.3;
  astralBodyGroup.add(astralChestBezel);

  const astralChestGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.04, 0)),
    astralEmeraldMat
  );
  astralChestGem.scale.set(0.84, 1.22, 0.48);
  astralChestGem.position.set(0, 0.485, 0.284);
  astralChestGem.rotation.x = -0.3;
  astralBodyGroup.add(astralChestGem);

  // 雙側寶藍金邊肩甲
  for (const side of [-1, 1]) {
    const aPauldron = new THREE.Group();
    aPauldron.position.set(side * 0.255, 0.555, 0.04);
    aPauldron.rotation.set(0.06, 0, side * -0.58);
    const plate = new THREE.Mesh(pauldronGeo, astralBlueArmorMat);
    plate.scale.set(1.12, 0.88, 1.15);
    plate.castShadow = true;
    aPauldron.add(plate);
    const rim = new THREE.Mesh(pauldronTrimGeo, astralGoldMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.scale.set(1.12, 1.15, 1);
    aPauldron.add(rim);
    astralBodyGroup.add(aPauldron);
  }

  // 腰帶與「前後開衩寶藍金邊分片護裙（Tassets）」（背面中央留出空隙完整露出白色尾巴）
  const astralBelt = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.284, 0.022, 10, 32)),
    astralBlueArmorMat
  );
  astralBelt.rotation.x = Math.PI * 0.5;
  astralBelt.position.set(0, 0.338, 0);
  astralBelt.scale.set(1.07, 0.94, 1.15);
  astralBodyGroup.add(astralBelt);

  const astralBeltGoldTrim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.288, 0.008, 8, 32)),
    astralGoldMat
  );
  astralBeltGoldTrim.rotation.x = Math.PI * 0.5;
  astralBeltGoldTrim.position.set(0, 0.352, 0);
  astralBeltGoldTrim.scale.set(1.07, 0.94, 1);
  astralBodyGroup.add(astralBeltGoldTrim);

  const astralBeltBuckle = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.044, 0)),
    astralGoldMat
  );
  astralBeltBuckle.scale.set(0.95, 1.15, 0.42);
  astralBeltBuckle.position.set(0, 0.338, 0.276);
  astralBodyGroup.add(astralBeltBuckle);

  const tassetBaseGeo = trackGeo(createTassetPlateGeometry(0.145, 0.175, 0.185, 0.016));
  const tassetTrimGeo = trackGeo(createTassetPlateGeometry(0.158, 0.19, 0.198, 0.01));
  const tassetGemGeo = trackGeo(new THREE.OctahedronGeometry(0.018, 0));

  // 7 片環狀護裙：正面 1 片 + 左右前側 2 片 + 左右正側 2 片 + 左右後側 2 片（正後方 phi = ±π 留空）
  const tassetAngles = [0, 0.62, -0.62, 1.32, -1.32, 2.08, -2.08];
  for (let i = 0; i < tassetAngles.length; i++) {
    const phi = tassetAngles[i];
    const tasset = new THREE.Group();
    const r = 0.292;
    tasset.position.set(Math.sin(phi) * r * 1.06, 0.335, Math.cos(phi) * r * 0.94);
    tasset.rotation.order = 'YXZ';
    tasset.rotation.y = phi;
    tasset.rotation.x = -0.26;

    const rimPlate = new THREE.Mesh(tassetTrimGeo, astralGoldMat);
    rimPlate.position.z = -0.002;
    tasset.add(rimPlate);

    const bluePlate = new THREE.Mesh(tassetBaseGeo, astralBlueArmorMat);
    bluePlate.position.z = 0.004;
    bluePlate.castShadow = true;
    tasset.add(bluePlate);

    const studGem = new THREE.Mesh(tassetGemGeo, astralEmeraldMat);
    studGem.scale.set(0.85, 1.2, 0.55);
    studGem.position.set(0, -0.125, 0.016);
    tasset.add(studGem);

    astralBodyGroup.add(tasset);
  }

  // 上背部一對半透明發光青白色光之小翅膀（animated in updateVisuals）
  const astralWingSpecs = [
    { length: 0.38, width: 0.088, angle: 0.72, y: 0.055, z: -0.018 },
    { length: 0.34, width: 0.082, angle: 0.48, y: 0.032, z: -0.012 },
    { length: 0.29, width: 0.074, angle: 0.24, y: 0.008, z: -0.006 },
    { length: 0.23, width: 0.066, angle: 0.0, y: -0.016, z: 0.0 },
    { length: 0.17, width: 0.056, angle: -0.22, y: -0.038, z: 0.005 },
  ];
  const astralWingFeathers = astralWingSpecs.map((s) =>
    trackGeo(createFeatherGeometry(s.length, s.width, 0.012))
  );

  function createAstralLightWing(side: number): THREE.Group {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(side * 0.115, 0.535, -0.22);
    wingPivot.rotation.order = 'YXZ';
    if (side > 0) {
      wingPivot.rotation.set(0.14, -0.45, 0.12);
    } else {
      wingPivot.rotation.set(0.14, Math.PI + 0.45, -0.12);
    }

    const wingCore = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.032, 10, 8)),
      astralLightWingMat
    );
    wingPivot.add(wingCore);

    astralWingSpecs.forEach((spec, idx) => {
      const blade = new THREE.Mesh(astralWingFeathers[idx], astralLightWingMat);
      blade.position.set(0.02, spec.y, spec.z);
      blade.rotation.z = spec.angle;
      wingPivot.add(blade);
    });

    astralBodyGroup.add(wingPivot);
    return wingPivot;
  }

  const astralWingL = createAstralLightWing(1);
  const astralWingR = createAstralLightWing(-1);

  // -------------------------------------------------------------------------
  // ② 緋紅血月獵人（crimson_bloodhunter）高立領紅披風 + 交叉皮帶與中央分叉風衣
  // -------------------------------------------------------------------------
  const hunterBodyGroup = new THREE.Group();
  hunterBodyGroup.visible = false;
  backSocket.add(hunterBodyGroup);

  // 高立領暗酒紅色鋸齒短披風
  const hunterMantle = new THREE.Mesh(
    trackGeo(createHunterMantleGeometry()),
    hunterCrimsonMat
  );
  hunterMantle.castShadow = true;
  hunterBodyGroup.add(hunterMantle);

  // 深炭黑獵人風衣上身包覆
  const hunterCoatTorso = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.292, 26, 18, 0, Math.PI * 2, Math.PI * 0.18, Math.PI * 0.44)),
    hunterCoatMat
  );
  hunterCoatTorso.position.set(0, 0.382, 0.002);
  hunterCoatTorso.scale.set(1.07, 0.95, 0.94);
  hunterCoatTorso.castShadow = true;
  hunterBodyGroup.add(hunterCoatTorso);

  // 後擺中央分叉長風衣下擺（Split Coat，讓白色圓球尾巴完整露出）
  const hunterCoatSkirt = new THREE.Mesh(
    trackGeo(createHunterSplitCoatSkirtGeometry()),
    hunterCoatMat
  );
  hunterCoatSkirt.castShadow = true;
  hunterBodyGroup.add(hunterCoatSkirt);

  // 前胸雙排銀扣與交叉棕色皮革肩帶 + 銀色獵人徽章
  for (const side of [-1, 1]) {
    for (const rowY of [0.47, 0.415]) {
      const coatBtn = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 10)),
        hunterSilverMat
      );
      coatBtn.rotation.x = Math.PI * 0.5;
      coatBtn.position.set(side * 0.048, rowY, 0.275);
      hunterBodyGroup.add(coatBtn);
    }
  }

  for (const strapSide of [-1, 1]) {
    const strapPts = [
      new THREE.Vector3(strapSide * 0.18, 0.585, -0.14),
      new THREE.Vector3(strapSide * 0.15, 0.605, 0.12),
      new THREE.Vector3(0, 0.47, 0.278),
      new THREE.Vector3(-strapSide * 0.24, 0.34, 0.14),
      new THREE.Vector3(-strapSide * 0.25, 0.335, -0.16),
    ];
    const strapMesh = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 24, 0.014, 6, false)),
      hunterStrapMat
    );
    strapMesh.castShadow = true;
    hunterBodyGroup.add(strapMesh);
  }

  // 左胸銀色菱形獵人徽章
  const hunterBrooch = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.036, 0)),
    hunterSilverMat
  );
  hunterBrooch.scale.set(0.85, 1.3, 0.35);
  hunterBrooch.position.set(0.125, 0.515, 0.25);
  hunterBrooch.rotation.set(-0.28, 0.42, 0);
  hunterBodyGroup.add(hunterBrooch);

  // 雙層棕色皮革腰帶與銀色方扣 + 雙側小皮包
  for (const beltOffY of [0.355, 0.312]) {
    const hBelt = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.288, 0.015, 8, 32)),
      hunterStrapMat
    );
    hBelt.rotation.x = Math.PI * 0.5;
    hBelt.position.set(0, beltOffY, 0);
    hBelt.scale.set(1.07, 0.94, 1.1);
    hunterBodyGroup.add(hBelt);
  }

  const hunterBuckle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.068, 0.052, 0.022)),
    hunterSilverMat
  );
  hunterBuckle.position.set(0, 0.335, 0.284);
  hunterBodyGroup.add(hunterBuckle);

  for (const pouchSide of [-1, 1]) {
    const hPouch = new THREE.Mesh(pouchBodyGeo, hunterStrapMat);
    hPouch.position.set(pouchSide * 0.305, 0.29, 0.04);
    hPouch.rotation.set(0, pouchSide * Math.PI * 0.5, pouchSide * -0.15);
    hPouch.scale.setScalar(0.95);
    hPouch.castShadow = true;
    hunterBodyGroup.add(hPouch);
  }

  // -------------------------------------------------------------------------
  // ③ 稻荷神域巫祝（inari_miko）紅白交領和服、注連繩金鈴與背後大紅蝴蝶結
  // -------------------------------------------------------------------------
  const mikoBodyGroup = new THREE.Group();
  mikoBodyGroup.visible = false;
  backSocket.add(mikoBodyGroup);

  // 朱紅櫻花和服主體
  const mikoTorsoKimono = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.292, 26, 18, 0, Math.PI * 2, Math.PI * 0.16, Math.PI * 0.48)),
    mikoKimonoMat
  );
  mikoTorsoKimono.position.set(0, 0.382, 0.002);
  mikoTorsoKimono.scale.set(1.07, 0.95, 0.94);
  mikoTorsoKimono.castShadow = true;
  mikoBodyGroup.add(mikoTorsoKimono);

  // 紅白交領 V 字和服領口（白色半衿 + 朱紅外領）
  for (const side of [-1, 1]) {
    const whiteCollarPts = [
      new THREE.Vector3(side * 0.15, 0.59, -0.11),
      new THREE.Vector3(side * 0.165, 0.595, 0.11),
      new THREE.Vector3(side * 0.02, 0.46, 0.278),
    ];
    const whiteCollar = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(whiteCollarPts), 14, 0.021, 8, false)),
      mikoWhiteMat
    );
    mikoBodyGroup.add(whiteCollar);

    const redLapelPts = [
      new THREE.Vector3(side * 0.175, 0.578, -0.11),
      new THREE.Vector3(side * 0.19, 0.578, 0.11),
      new THREE.Vector3(-side * 0.015, 0.435, 0.284),
    ];
    const redLapel = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(redLapelPts), 14, 0.02, 8, false)),
      mikoVermilionMat
    );
    mikoBodyGroup.add(redLapel);

    // 寬鬆振袖肩袖罩（懸於雙肩不卡手臂動作）
    const furisodeSleeve = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.088, 0.125, 0.18, 12, 1, true)),
      mikoKimonoMat
    );
    furisodeSleeve.position.set(side * 0.275, 0.495, 0.045);
    furisodeSleeve.rotation.z = side * 0.48;
    furisodeSleeve.castShadow = true;
    mikoBodyGroup.add(furisodeSleeve);

    const sleeveCuffTrim = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.122, 0.01, 6, 18)),
      mikoWhiteMat
    );
    sleeveCuffTrim.rotation.x = Math.PI * 0.5;
    sleeveCuffTrim.position.set(0, -0.088, 0);
    furisodeSleeve.add(sleeveCuffTrim);
  }

  // 和服裙擺（後中央同樣開衩讓圓尾巴完整探出）+ 白色花邊襯裙
  const mikoSkirt = new THREE.Mesh(
    trackGeo(createHunterSplitCoatSkirtGeometry()),
    mikoKimonoMat
  );
  mikoSkirt.scale.set(1.02, 0.92, 1.02);
  mikoSkirt.position.y = 0.042;
  mikoSkirt.castShadow = true;
  mikoBodyGroup.add(mikoSkirt);

  const mikoPetticoat = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.282, 0.325, 0.055, 22, 1, false, -Math.PI * 0.72, Math.PI * 1.44)),
    mikoWhiteMat
  );
  mikoPetticoat.position.set(0, 0.155, 0.02);
  mikoBodyGroup.add(mikoPetticoat);

  // 腰間粗編織「金色注連繩」+ 兩枚白色紙垂（Shide）
  const shimenawaGroup = new THREE.Group();
  shimenawaGroup.position.set(0, 0.348, 0);
  mikoBodyGroup.add(shimenawaGroup);

  const shimenawaCore = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.292, 0.024, 10, 32)),
    mikoGoldMat
  );
  shimenawaCore.rotation.x = Math.PI * 0.5;
  shimenawaCore.scale.set(1.07, 0.95, 1.05);
  shimenawaCore.castShadow = true;
  shimenawaGroup.add(shimenawaCore);

  // 沿注連繩斜向絞織凸節呈現麻繩編織質感
  const ropeTwistGeo = trackGeo(new THREE.SphereGeometry(0.027, 8, 8));
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const node = new THREE.Mesh(ropeTwistGeo, mikoGoldMat);
    node.position.set(Math.sin(ang) * 0.312, 0, Math.cos(ang) * 0.278);
    node.scale.set(0.95, 1.08, 0.95);
    shimenawaGroup.add(node);
  }

  // 正前兩道白色曲折紙垂
  for (const shideSide of [-1, 1]) {
    const shide = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.032, 0.095, 0.012)),
      mikoWhiteMat
    );
    shide.position.set(shideSide * 0.115, -0.055, 0.278);
    shide.rotation.set(-0.22, shideSide * 0.28, shideSide * -0.18);
    shimenawaGroup.add(shide);
  }

  // 正面正中央朱紅繩結 + 立體金色大鈴鐺（animated in updateVisuals）
  const bellKnot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.026, 10, 8)),
    mikoVermilionMat
  );
  bellKnot.position.set(0, 0.01, 0.285);
  shimenawaGroup.add(bellKnot);

  const inariBellGroup = new THREE.Group();
  inariBellGroup.position.set(0, -0.005, 0.292);
  shimenawaGroup.add(inariBellGroup);

  const bellSphere = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.058, 18, 14)),
    mikoGoldMat
  );
  bellSphere.position.set(0, -0.058, 0.01);
  bellSphere.castShadow = true;
  inariBellGroup.add(bellSphere);

  const bellEquator = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.058, 0.007, 6, 20)),
    mikoGoldMat
  );
  bellEquator.rotation.x = Math.PI * 0.5;
  bellEquator.position.set(0, -0.058, 0.01);
  inariBellGroup.add(bellEquator);

  const bellSlit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.058, 0.012, 0.02)),
    darkMetalMat
  );
  bellSlit.position.set(0, -0.088, 0.052);
  inariBellGroup.add(bellSlit);

  // 上背部「立體朱紅色大蝴蝶結」與兩條飄帶（位於尾巴上方 y = 0.49，不遮擋白尾巴）
  const mikoBackBowGroup = new THREE.Group();
  mikoBackBowGroup.position.set(0, 0.485, -0.245);
  mikoBodyGroup.add(mikoBackBowGroup);

  const bowCenterKnot = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.072, 0.078, 0.068)),
    mikoVermilionMat
  );
  bowCenterKnot.castShadow = true;
  mikoBackBowGroup.add(bowCenterKnot);

  const bowLoopGeo = trackGeo(createRibbonLoopGeometry(0.185, 0.145, 0.048));
  for (const bSide of [-1, 1]) {
    const loop = new THREE.Mesh(bowLoopGeo, mikoVermilionMat);
    if (bSide < 0) loop.scale.x = -1;
    loop.rotation.y = bSide * -0.24;
    loop.rotation.z = bSide * 0.14;
    loop.castShadow = true;
    mikoBackBowGroup.add(loop);
  }

  const streamerGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.25, 0.014));
  const miniBellGeo = trackGeo(new THREE.SphereGeometry(0.022, 10, 8));
  const inariStreamerL = new THREE.Group();
  inariStreamerL.position.set(0.06, -0.03, -0.01);
  inariStreamerL.rotation.set(0.18, 0, 0.44);
  const sMeshL = new THREE.Mesh(streamerGeo, mikoVermilionMat);
  sMeshL.position.y = -0.125;
  sMeshL.castShadow = true;
  inariStreamerL.add(sMeshL);
  const sBellL = new THREE.Mesh(miniBellGeo, mikoGoldMat);
  sBellL.position.set(0, -0.255, 0);
  inariStreamerL.add(sBellL);
  mikoBackBowGroup.add(inariStreamerL);

  const inariStreamerR = new THREE.Group();
  inariStreamerR.position.set(-0.06, -0.03, -0.01);
  inariStreamerR.rotation.set(0.18, 0, -0.44);
  const sMeshR = new THREE.Mesh(streamerGeo, mikoVermilionMat);
  sMeshR.position.y = -0.125;
  sMeshR.castShadow = true;
  inariStreamerR.add(sMeshR);
  const sBellR = new THREE.Mesh(miniBellGeo, mikoGoldMat);
  sBellR.position.set(0, -0.255, 0);
  inariStreamerR.add(sBellR);
  mikoBackBowGroup.add(inariStreamerR);

  // 2. 蓬鬆白色圓球小尾巴（雲朵球簇造型，完整露在短披風與腰帶下方）
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 16, 14)), furMat);
  tail.position.set(0, 0.228, -0.296);
  tail.castShadow = true;
  bodyPivot.add(tail);

  const tailPuffGeo = trackGeo(new THREE.SphereGeometry(0.052, 12, 10));
  const tailPuffDirs: Array<[number, number, number, number]> = [
    [0.058, 0.042, -0.02, 0.96],
    [-0.058, 0.042, -0.02, 0.96],
    [0.062, -0.028, -0.022, 0.94],
    [-0.062, -0.028, -0.022, 0.94],
    [0.0, 0.062, -0.028, 0.92],
    [0.0, -0.058, -0.026, 0.9],
    [0.042, 0.015, -0.064, 0.9],
    [-0.042, 0.015, -0.064, 0.9],
    [0.0, -0.012, -0.072, 0.95],
  ];
  for (const [px, py, pz, pScale] of tailPuffDirs) {
    const puff = new THREE.Mesh(tailPuffGeo, furMat);
    puff.position.set(px, py, pz);
    puff.scale.setScalar(pScale);
    puff.castShadow = true;
    tail.add(puff);
  }

  // 3. 圓潤短萌雙腳 + 深鐵灰色迷你騎士短靴
  const footGeo = trackGeo(new THREE.SphereGeometry(0.105, 16, 12));
  const footPadGeo = trackGeo(new THREE.SphereGeometry(0.04, 10, 8));
  const bootToeGeo = trackGeo(
    new THREE.SphereGeometry(0.098, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
  );
  const bootShaftGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.082, 0.115, 16));
  const bootCuffGeo = trackGeo(new THREE.TorusGeometry(0.09, 0.014, 8, 20));
  const bootSoleGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.098, 0.022, 16));
  const bootTongueGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.095, 0.024));

  function attachKnightBoot(footMesh: THREE.Mesh): {
    baseBoot: THREE.Group;
    astralBoot: THREE.Group;
    hunterBoot: THREE.Group;
    mikoSandal: THREE.Group;
  } {
    // 抵消 footL/footR 的 (0.92, 0.62, 1.32) 非均勻縮放，保持短靴精準比例
    const bootRoot = new THREE.Group();
    bootRoot.scale.set(1 / 0.92, 1 / 0.62, 1 / 1.32);
    footMesh.add(bootRoot);

    // 1. 基礎騎士鐵靴
    const baseBoot = new THREE.Group();
    bootRoot.add(baseBoot);

    const toeCap = new THREE.Mesh(bootToeGeo, knightHelmMat);
    toeCap.scale.set(0.95, 0.72, 1.36);
    toeCap.position.set(0, -0.01, 0.008);
    toeCap.castShadow = true;
    baseBoot.add(toeCap);

    const sole = new THREE.Mesh(bootSoleGeo, darkMetalMat);
    sole.scale.set(0.94, 1, 1.34);
    sole.position.set(0, -0.046, 0.004);
    baseBoot.add(sole);

    const shaft = new THREE.Mesh(bootShaftGeo, knightHelmMat);
    shaft.scale.set(0.96, 1, 1.02);
    shaft.position.set(0, 0.068, -0.024);
    shaft.castShadow = true;
    baseBoot.add(shaft);

    const cuff = new THREE.Mesh(bootCuffGeo, knightSilverMat);
    cuff.rotation.x = Math.PI * 0.5;
    cuff.scale.set(0.98, 1.04, 1);
    cuff.position.set(0, 0.122, -0.024);
    baseBoot.add(cuff);

    const shinGuard = new THREE.Mesh(bootTongueGeo, knightSilverMat);
    shinGuard.position.set(0, 0.068, 0.064);
    shinGuard.rotation.x = -0.12;
    baseBoot.add(shinGuard);

    // 2. 蒼穹星界聖騎（寶藍金邊護脛戰靴）
    const astralBoot = new THREE.Group();
    astralBoot.visible = false;
    bootRoot.add(astralBoot);

    const aSole = new THREE.Mesh(bootSoleGeo, astralGoldMat);
    aSole.scale.set(0.94, 1, 1.34);
    aSole.position.set(0, -0.046, 0.004);
    astralBoot.add(aSole);

    const aShaft = new THREE.Mesh(bootShaftGeo, astralBlueArmorMat);
    aShaft.scale.set(0.96, 1, 1.02);
    aShaft.position.set(0, 0.068, -0.024);
    astralBoot.add(aShaft);

    const aCuff = new THREE.Mesh(bootCuffGeo, astralGoldMat);
    aCuff.rotation.x = Math.PI * 0.5;
    aCuff.scale.set(0.98, 1.04, 1);
    aCuff.position.set(0, 0.122, -0.024);
    astralBoot.add(aCuff);

    const aGem = new THREE.Mesh(tassetGemGeo, astralEmeraldMat);
    aGem.position.set(0, 0.095, 0.066);
    astralBoot.add(aGem);

    // 3. 緋紅血月獵人（深棕皮靴）
    const hunterBoot = new THREE.Group();
    hunterBoot.visible = false;
    bootRoot.add(hunterBoot);

    const hToe = new THREE.Mesh(bootToeGeo, hunterStrapMat);
    hToe.scale.set(0.95, 0.72, 1.36);
    hToe.position.set(0, -0.01, 0.008);
    hunterBoot.add(hToe);

    const hShaft = new THREE.Mesh(bootShaftGeo, hunterStrapMat);
    hShaft.scale.set(0.96, 1, 1.02);
    hShaft.position.set(0, 0.068, -0.024);
    hunterBoot.add(hShaft);

    const hCuff = new THREE.Mesh(bootCuffGeo, hunterCoatMat);
    hCuff.rotation.x = Math.PI * 0.5;
    hCuff.scale.set(0.98, 1.04, 1);
    hCuff.position.set(0, 0.122, -0.024);
    hunterBoot.add(hCuff);

    // 4. 稻荷神域巫祝（白足袋與朱紅草履）
    const mikoSandal = new THREE.Group();
    mikoSandal.visible = false;
    bootRoot.add(mikoSandal);

    const zoriBase = new THREE.Mesh(bootSoleGeo, mikoVermilionMat);
    zoriBase.scale.set(0.96, 1.2, 1.38);
    zoriBase.position.set(0, -0.048, 0.006);
    mikoSandal.add(zoriBase);

    const zoriStrapL = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.11)),
      mikoVermilionMat
    );
    zoriStrapL.position.set(0.036, 0.01, 0.015);
    zoriStrapL.rotation.set(0.28, -0.32, 0);
    mikoSandal.add(zoriStrapL);

    const zoriStrapR = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.014, 0.11)),
      mikoVermilionMat
    );
    zoriStrapR.position.set(-0.036, 0.01, 0.015);
    zoriStrapR.rotation.set(0.28, 0.32, 0);
    mikoSandal.add(zoriStrapR);

    const tabiAnkle = new THREE.Mesh(bootShaftGeo, mikoWhiteMat);
    tabiAnkle.scale.set(0.9, 0.85, 0.95);
    tabiAnkle.position.set(0, 0.06, -0.024);
    mikoSandal.add(tabiAnkle);

    return { baseBoot, astralBoot, hunterBoot, mikoSandal };
  }

  const footL = new THREE.Mesh(footGeo, furMat);
  footL.scale.set(0.92, 0.62, 1.32);
  footL.position.set(0.165, 0.062, 0.085);
  footL.castShadow = true;
  const footLPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footLPad.scale.set(1, 0.35, 0.9);
  footLPad.position.set(0, -0.042, 0.055);
  footL.add(footLPad);
  const footLBoots = attachKnightBoot(footL);
  bodyPivot.add(footL);

  const footR = new THREE.Mesh(footGeo, furMat);
  footR.scale.set(0.92, 0.62, 1.32);
  footR.position.set(-0.165, 0.062, 0.085);
  footR.castShadow = true;
  const footRPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footRPad.scale.set(1, 0.35, 0.9);
  footRPad.position.set(0, -0.042, 0.055);
  footR.add(footRPad);
  const footRBoots = attachKnightBoot(footR);
  bodyPivot.add(footR);

  // =========================================================================
  // 4. 乾淨軟萌麻糬大頭 + 戰損迷你騎士半盔（耳朵穿出設計）+ 豆豆眼 + 腮紅
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.91, 0.04);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.37, 32, 24)), furMat);
  head.scale.set(1.16, 0.92, 1.02);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // 預留頭頂配件插槽（headSocket）：掛載騎士半盔或暗影兜帽飾品
  const headSocket = new THREE.Group();
  headPivot.add(headSocket);

  // [款式 A] 白銀女武神羽翼輕盔組（valkyrie_circlet：露頂呆毛 + V 型白銀頭冠 + 新月寶石 + 雙層白羽翼）
  const valkyrieCircletGroup = new THREE.Group();
  headSocket.add(valkyrieCircletGroup);

  // 頭頂正中央 3 撮可愛白色絨毛呆毛（完整露出白色頭頂，不覆蓋頭盔）
  const headTuftGroup = new THREE.Group();
  headTuftGroup.position.set(0, 0.324, 0.055);
  valkyrieCircletGroup.add(headTuftGroup);

  const tuftCenter = new THREE.Mesh(
    trackGeo(createFurTuftGeometry(0.145, 0.036, 0.028, -0.032)),
    furMat
  );
  tuftCenter.castShadow = true;
  headTuftGroup.add(tuftCenter);

  const tuftRight = new THREE.Mesh(
    trackGeo(createFurTuftGeometry(0.112, 0.03, -0.036, -0.022)),
    furMat
  );
  tuftRight.position.set(-0.022, -0.005, 0.01);
  tuftRight.castShadow = true;
  headTuftGroup.add(tuftRight);

  const tuftFront = new THREE.Mesh(
    trackGeo(createFurTuftGeometry(0.082, 0.024, 0.034, 0.014)),
    furMat
  );
  tuftFront.position.set(0.02, -0.008, 0.026);
  tuftFront.castShadow = true;
  headTuftGroup.add(tuftFront);

  // V 型白銀金屬弧形頭冠
  const circletBand = new THREE.Mesh(
    trackGeo(createValkyrieCircletGeometry()),
    valkyrieSilverMat
  );
  circletBand.castShadow = true;
  circletBand.receiveShadow = true;
  valkyrieCircletGroup.add(circletBand);

  // 正面 V 型護額中央鑲嵌發光青藍色「新月寶石」（尖角朝上）
  const valkyrieCrescentGroup = new THREE.Group();
  valkyrieCrescentGroup.position.set(0, 0.044, 0.404);
  valkyrieCrescentGroup.rotation.x = -0.14;
  valkyrieCircletGroup.add(valkyrieCrescentGroup);

  const valkyrieCrescentBezel = new THREE.Mesh(
    trackGeo(createUpwardCrescentGeometry(0.052, 0.012)),
    valkyrieSilverMat
  );
  valkyrieCrescentBezel.position.z = -0.004;
  valkyrieCrescentGroup.add(valkyrieCrescentBezel);

  const valkyrieCrescentGem = new THREE.Mesh(
    trackGeo(createUpwardCrescentGeometry(0.043, 0.016)),
    valkyrieGemMat
  );
  valkyrieCrescentGem.position.z = 0.004;
  valkyrieCrescentGroup.add(valkyrieCrescentGem);

  // 左右兩側耳側雙層白羽翼（每側 5 片外層主羽 + 3 片內層覆羽 + 銀質翼脊）
  const primaryFeatherSpecs = [
    { length: 0.34, width: 0.072, angle: 0.68, y: 0.058, z: -0.036 },
    { length: 0.30, width: 0.068, angle: 0.48, y: 0.038, z: -0.026 },
    { length: 0.25, width: 0.064, angle: 0.28, y: 0.016, z: -0.016 },
    { length: 0.20, width: 0.058, angle: 0.08, y: -0.006, z: -0.006 },
    { length: 0.15, width: 0.052, angle: -0.14, y: -0.026, z: 0.004 },
  ];
  const primaryFeatherGeos = primaryFeatherSpecs.map((spec) =>
    trackGeo(createFeatherGeometry(spec.length, spec.width, 0.014))
  );

  const covertFeatherSpecs = [
    { length: 0.21, width: 0.06, angle: 0.56, y: 0.032, z: 0.016 },
    { length: 0.17, width: 0.056, angle: 0.3, y: 0.008, z: 0.022 },
    { length: 0.13, width: 0.05, angle: 0.02, y: -0.016, z: 0.026 },
  ];
  const covertFeatherGeos = covertFeatherSpecs.map((spec) =>
    trackGeo(createFeatherGeometry(spec.length, spec.width, 0.014))
  );

  const wingSpinePtsL = [
    new THREE.Vector3(-0.01, -0.01, 0.015),
    new THREE.Vector3(0.065, 0.038, 0.008),
    new THREE.Vector3(0.16, 0.125, -0.014),
    new THREE.Vector3(0.255, 0.235, -0.034),
  ];
  const wingSpineGeoL = trackGeo(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wingSpinePtsL), 18, 0.016, 8, false)
  );
  const wingSpineGeoR = trackGeo(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(wingSpinePtsL.map((v) => new THREE.Vector3(v.x, v.y, -v.z))),
      18,
      0.016,
      8,
      false
    )
  );
  const wingJointCapGeo = trackGeo(new THREE.SphereGeometry(0.026, 12, 10));

  function makeValkyrieWing(side: number): THREE.Group {
    const wing = new THREE.Group();
    wing.position.set(side * 0.422, 0.095, 0.045);
    wing.rotation.order = 'YXZ';
    if (side > 0) {
      wing.rotation.set(0.06, 0.42, 0.12);
    } else {
      wing.rotation.set(-0.06, Math.PI - 0.42, 0.12);
    }

    const zSign = side > 0 ? 1 : -1;
    const spine = new THREE.Mesh(side > 0 ? wingSpineGeoL : wingSpineGeoR, valkyrieSilverMat);
    spine.castShadow = true;
    wing.add(spine);

    const jointCap = new THREE.Mesh(wingJointCapGeo, valkyrieSilverMat);
    jointCap.scale.set(0.75, 1.05, 1.15);
    jointCap.position.set(0.005, 0.0, zSign * 0.012);
    wing.add(jointCap);

    primaryFeatherSpecs.forEach((spec, idx) => {
      const feather = new THREE.Mesh(primaryFeatherGeos[idx], valkyrieWingMat);
      feather.position.set(0.022, spec.y, zSign * spec.z);
      feather.rotation.z = spec.angle;
      feather.rotation.y = zSign * -0.14;
      feather.castShadow = true;
      wing.add(feather);
    });

    covertFeatherSpecs.forEach((spec, idx) => {
      const covert = new THREE.Mesh(covertFeatherGeos[idx], valkyrieWingMat);
      covert.position.set(0.018, spec.y, zSign * spec.z);
      covert.rotation.z = spec.angle;
      covert.rotation.y = zSign * -0.1;
      covert.castShadow = true;
      wing.add(covert);
    });

    valkyrieCircletGroup.add(wing);
    return wing;
  }

  makeValkyrieWing(1);
  makeValkyrieWing(-1);

  // [款式 B] 暗金十字稜角半盔組（crusader_helm：Low-Poly 切面鐵盔 + 下巴面甲 + 立體暗金十字 + 太陽穴圓鈕）
  const crusaderHelmGroup = new THREE.Group();
  crusaderHelmGroup.visible = false;
  headSocket.add(crusaderHelmGroup);

  const crusaderDome = new THREE.Mesh(
    trackGeo(createCrusaderDomeGeometry()),
    crusaderIronMat
  );
  crusaderDome.castShadow = true;
  crusaderDome.receiveShadow = true;
  crusaderHelmGroup.add(crusaderDome);

  const crusaderBevor = new THREE.Mesh(
    trackGeo(createCrusaderBevorGeometry()),
    crusaderIronMat
  );
  crusaderBevor.castShadow = true;
  crusaderBevor.receiveShadow = true;
  crusaderHelmGroup.add(crusaderBevor);

  // 前額眼眶上緣倒 V 字暗金裝飾邊條
  const browRimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const phi = THREE.MathUtils.lerp(-1.38, 1.38, i / 24);
    browRimPts.push(evalHeadEllipsoid(phi, getCrusaderVisorLat(phi), 0.039));
  }
  const crusaderBrowRim = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(browRimPts), 32, 0.014, 6, false)),
    crusaderGoldMat
  );
  crusaderBrowRim.castShadow = true;
  crusaderHelmGroup.add(crusaderBrowRim);

  // 頭盔正中央暗金脊線（由眉心貫穿頭頂至後腦勺）
  const crestPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 18; i++) {
    const lat = THREE.MathUtils.lerp(-0.095, Math.PI - 0.1, i / 18);
    if (lat <= Math.PI * 0.5) {
      crestPts.push(evalHeadEllipsoid(0, lat, 0.044));
    } else {
      crestPts.push(evalHeadEllipsoid(Math.PI, Math.PI - lat, 0.044));
    }
  }
  const crusaderCrest = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(crestPts), 28, 0.015, 6, false)),
    crusaderGoldMat
  );
  crusaderCrest.castShadow = true;
  crusaderHelmGroup.add(crusaderCrest);

  // 額頭正中央立體暗金十字架（外框暗金 + 內嵌鍛鐵十字）
  const crusaderCrossGroup = new THREE.Group();
  crusaderCrossGroup.position.set(0, 0.132, 0.388);
  crusaderCrossGroup.rotation.x = -0.44;
  crusaderHelmGroup.add(crusaderCrossGroup);

  const crossGoldFrame = new THREE.Mesh(
    trackGeo(createCrusaderCrossGeometry(0.185, 0.215, 0.056, 0.018)),
    crusaderGoldMat
  );
  crossGoldFrame.castShadow = true;
  crusaderCrossGroup.add(crossGoldFrame);

  const crossIronInlay = new THREE.Mesh(
    trackGeo(createCrusaderCrossGeometry(0.158, 0.188, 0.03, 0.022)),
    crusaderIronMat
  );
  crossIronInlay.position.z = 0.002;
  crusaderCrossGroup.add(crossIronInlay);

  // 頭盔頂部兩側讓水滴兔耳穿出的暗金護圈
  const earSocketGeo = trackGeo(new THREE.TorusGeometry(0.058, 0.013, 8, 22));
  const earSocketRimGeo = trackGeo(new THREE.TorusGeometry(0.061, 0.007, 6, 22));

  function makeEarSocket(side: number, parent: THREE.Group, ringMat: THREE.Material): void {
    const socket = new THREE.Group();
    socket.position.set(side * 0.168, 0.314, -0.018);
    socket.rotation.set(Math.PI * 0.48, side * 0.14, side * 0.21);

    const ring = new THREE.Mesh(earSocketGeo, ringMat);
    ring.scale.set(1.06, 0.72, 1.0);
    ring.castShadow = true;
    socket.add(ring);

    const goldAccent = new THREE.Mesh(earSocketRimGeo, crusaderGoldMat);
    goldAccent.position.z = -0.008;
    goldAccent.scale.set(1.08, 0.74, 1.0);
    socket.add(goldAccent);

    parent.add(socket);
  }

  makeEarSocket(1, crusaderHelmGroup, crusaderGoldMat);
  makeEarSocket(-1, crusaderHelmGroup, crusaderGoldMat);

  // 左右太陽穴圓形暗金護鈕（銜接上蓋與下巴面甲的關節飾扣）
  const cheekStudRingGeo = trackGeo(new THREE.TorusGeometry(0.064, 0.016, 8, 20));
  const cheekStudCoreGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.052, 0.02, 16));
  const cheekStudCenterGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.028, 12));

  for (const side of [-1, 1]) {
    const studGroup = new THREE.Group();
    studGroup.position.set(side * 0.448, -0.024, 0.052);
    studGroup.rotation.set(0.04, side * Math.PI * 0.46, side * 0.08);

    const studRing = new THREE.Mesh(cheekStudRingGeo, crusaderGoldMat);
    studRing.castShadow = true;
    studGroup.add(studRing);

    const studCore = new THREE.Mesh(cheekStudCoreGeo, crusaderIronMat);
    studCore.rotation.x = Math.PI * 0.5;
    studCore.position.z = -0.002;
    studGroup.add(studCore);

    const studCenter = new THREE.Mesh(cheekStudCenterGeo, crusaderGoldMat);
    studCenter.rotation.x = Math.PI * 0.5;
    studCenter.position.z = 0.006;
    studGroup.add(studCenter);

    crusaderHelmGroup.add(studGroup);
  }

  // [款式 C] 蒼穹星界聖騎「雙翼金龍王冠」（astral_crown：寶藍金邊 V 型額冠 + 翡翠寶石 + 雙側金色展翅羽翼）
  const astralCrownGroup = new THREE.Group();
  astralCrownGroup.visible = false;
  headSocket.add(astralCrownGroup);

  const astralCircletBand = new THREE.Mesh(
    trackGeo(createAstralCircletGeometry()),
    astralBlueArmorMat
  );
  astralCircletBand.castShadow = true;
  astralCrownGroup.add(astralCircletBand);

  // 額冠上緣亮金立體滾邊條
  const astralRimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 36; i++) {
    const phi = THREE.MathUtils.lerp(-Math.PI, Math.PI, i / 36);
    const absPhi = Math.abs(phi);
    const peak = absPhi < 0.8 ? 0.145 * Math.pow(1 - absPhi / 0.8, 1.3) : 0;
    astralRimPts.push(evalHeadEllipsoid(phi, 0.275 + peak, 0.025));
  }
  const astralGoldRim = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(astralRimPts), 44, 0.012, 6, true)),
    astralGoldMat
  );
  astralCrownGroup.add(astralGoldRim);

  // 正面 V 型額冠中央鑲嵌「菱形翡翠寶石」
  const astralForeheadBezel = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.056, 0)),
    astralGoldMat
  );
  astralForeheadBezel.scale.set(0.84, 1.32, 0.38);
  astralForeheadBezel.position.set(0, 0.095, 0.402);
  astralForeheadBezel.rotation.x = -0.26;
  astralCrownGroup.add(astralForeheadBezel);

  const astralForeheadGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.042, 0)),
    astralEmeraldMat
  );
  astralForeheadGem.scale.set(0.8, 1.28, 0.5);
  astralForeheadGem.position.set(0, 0.095, 0.411);
  astralForeheadGem.rotation.x = -0.26;
  astralCrownGroup.add(astralForeheadGem);

  // 頭部左右兩側向後上方展翅的金色羽翼側飾（不遮擋頭頂與雙耳）
  const astralHeadFeatherSpecs = [
    { length: 0.32, width: 0.068, angle: 0.78, y: 0.048, z: -0.026 },
    { length: 0.27, width: 0.064, angle: 0.56, y: 0.028, z: -0.018 },
    { length: 0.21, width: 0.058, angle: 0.34, y: 0.008, z: -0.01 },
    { length: 0.16, width: 0.052, angle: 0.12, y: -0.012, z: -0.002 },
  ];
  const astralHeadFeatherGeos = astralHeadFeatherSpecs.map((s) =>
    trackGeo(createFeatherGeometry(s.length, s.width, 0.014))
  );

  for (const side of [-1, 1]) {
    const crestWing = new THREE.Group();
    crestWing.position.set(side * 0.432, 0.078, 0.032);
    crestWing.rotation.order = 'YXZ';
    if (side > 0) {
      crestWing.rotation.set(0.05, 0.46, 0.14);
    } else {
      crestWing.rotation.set(-0.05, Math.PI - 0.46, 0.14);
    }

    const zSign = side > 0 ? 1 : -1;
    const rootPlate = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.036, 12, 10)),
      astralGoldMat
    );
    rootPlate.scale.set(0.75, 1.25, 1.0);
    crestWing.add(rootPlate);

    const sidePearl = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.018, 0)),
      astralEmeraldMat
    );
    sidePearl.position.set(0.005, -0.018, zSign * 0.022);
    crestWing.add(sidePearl);

    astralHeadFeatherSpecs.forEach((spec, idx) => {
      const feather = new THREE.Mesh(astralHeadFeatherGeos[idx], astralGoldMat);
      feather.position.set(0.016, spec.y, zSign * spec.z);
      feather.rotation.z = spec.angle;
      feather.rotation.y = zSign * -0.14;
      feather.castShadow = true;
      crestWing.add(feather);
    });

    astralCrownGroup.add(crestWing);
  }

  // [款式 D] 緋紅血月獵人「哥德三角獵人帽」（hunter_tricorn：雙耳孔洞設計 + 左側鮮紅羽毛飾品）
  const hunterHatGroup = new THREE.Group();
  hunterHatGroup.visible = false;
  hunterHatGroup.position.set(0, 0.265, 0.012);
  hunterHatGroup.rotation.set(0.08, 0, -0.03);
  headSocket.add(hunterHatGroup);

  const hunterBrim = new THREE.Mesh(
    trackGeo(createHunterTricornBrimGeometry()),
    hunterCoatMat
  );
  hunterBrim.castShadow = true;
  hunterHatGroup.add(hunterBrim);

  // 帽頂主體（位於雙耳前方略微傾後，不阻擋左右長耳根部）
  const hunterCrown = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.145, 0.182, 0.19, 18)),
    hunterCoatMat
  );
  hunterCrown.position.set(0, 0.092, 0.055);
  hunterCrown.scale.set(1.06, 1, 1.18);
  hunterCrown.castShadow = true;
  hunterHatGroup.add(hunterCrown);

  const hunterHatBand = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.178, 0.018, 8, 28)),
    hunterStrapMat
  );
  hunterHatBand.rotation.x = Math.PI * 0.5;
  hunterHatBand.position.set(0, 0.028, 0.055);
  hunterHatBand.scale.set(1.06, 1.18, 1);
  hunterHatGroup.add(hunterHatBand);

  const hunterHatClasp = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.026, 0)),
    hunterSilverMat
  );
  hunterHatClasp.scale.set(0.7, 1.15, 0.45);
  hunterHatClasp.position.set(0.165, 0.042, 0.115);
  hunterHatClasp.rotation.y = 0.85;
  hunterHatGroup.add(hunterHatClasp);

  // 左側帽簷鮮紅色羽毛飾品（0xef4444）
  const hunterRedFeather = new THREE.Mesh(
    trackGeo(createFeatherGeometry(0.36, 0.082, 0.014)),
    hunterFeatherMat
  );
  hunterRedFeather.position.set(0.168, 0.055, 0.085);
  hunterRedFeather.rotation.set(-0.22, -0.34, 0.42);
  hunterRedFeather.castShadow = true;
  hunterHatGroup.add(hunterRedFeather);

  // [款式 E] 稻荷神域巫祝「側戴紅紋白狐面具」（kitsune_mask：右側太陽穴斜戴 + 紅色流蘇結 + 繞後細紅繩）
  const kitsuneMaskGroup = new THREE.Group();
  kitsuneMaskGroup.visible = false;
  headSocket.add(kitsuneMaskGroup);

  // 繞過後腦勺的細紅繩（連接面具兩側）
  const maskCordPts = [
    new THREE.Vector3(-0.34, 0.21, 0.18),
    new THREE.Vector3(-0.39, 0.22, 0.0),
    new THREE.Vector3(-0.24, 0.19, -0.31),
    new THREE.Vector3(0.0, 0.18, -0.37),
    new THREE.Vector3(0.24, 0.19, -0.31),
    new THREE.Vector3(0.35, 0.21, -0.08),
  ];
  const maskCord = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(maskCordPts), 28, 0.009, 6, false)),
    mikoVermilionMat
  );
  kitsuneMaskGroup.add(maskCord);

  // 斜戴於兔子右側太陽穴／耳根旁的立體狐狸面具
  const foxMaskPivot = new THREE.Group();
  foxMaskPivot.position.set(-0.318, 0.245, 0.185);
  foxMaskPivot.rotation.set(-0.46, -0.68, 0.28);
  kitsuneMaskGroup.add(foxMaskPivot);

  const foxFaceDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.135, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    foxPorcelainMat
  );
  foxFaceDome.rotation.x = Math.PI * 0.5;
  foxFaceDome.scale.set(0.88, 1.08, 0.52);
  foxFaceDome.castShadow = true;
  foxMaskPivot.add(foxFaceDome);

  // 狐狸尖吻與黑鼻尖
  const foxSnout = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.048, 0.095, 12)),
    foxPorcelainMat
  );
  foxSnout.rotation.x = Math.PI * 0.44;
  foxSnout.position.set(0, -0.048, 0.068);
  foxMaskPivot.add(foxSnout);

  const foxNoseDot = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.015, 10, 8)),
    darkMetalMat
  );
  foxNoseDot.position.set(0, -0.056, 0.114);
  foxMaskPivot.add(foxNoseDot);

  // 狐面具頂端雙尖耳 + 朱紅內耳與紅眼紋
  for (const eSide of [-1, 1]) {
    const foxEarOuter = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.044, 0.11, 8)),
      foxPorcelainMat
    );
    foxEarOuter.position.set(eSide * 0.068, 0.145, 0.008);
    foxEarOuter.rotation.z = eSide * -0.22;
    foxMaskPivot.add(foxEarOuter);

    const foxEarInner = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.025, 0.072, 6)),
      mikoVermilionMat
    );
    foxEarInner.position.set(eSide * 0.068, 0.138, 0.025);
    foxEarInner.rotation.z = eSide * -0.22;
    foxMaskPivot.add(foxEarInner);

    // 狐狸眼紋（斜挑紅色歌舞伎眼線）
    const eyeSlit = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.052, 0.013, 0.014)),
      mikoVermilionMat
    );
    eyeSlit.position.set(eSide * 0.048, 0.022, 0.062);
    eyeSlit.rotation.set(0, eSide * 0.35, eSide * 0.34);
    foxMaskPivot.add(eyeSlit);

    // 頰紋朱紅筆觸
    const cheekMark = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.042, 0.01, 0.012)),
      mikoVermilionMat
    );
    cheekMark.position.set(eSide * 0.064, -0.032, 0.054);
    cheekMark.rotation.set(0, eSide * 0.48, eSide * -0.18);
    foxMaskPivot.add(cheekMark);
  }

  // 額頭朱紅菱紋
  const maskForeheadMark = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.02, 0)),
    mikoVermilionMat
  );
  maskForeheadMark.scale.set(0.65, 1.35, 0.35);
  maskForeheadMark.position.set(0, 0.078, 0.058);
  foxMaskPivot.add(maskForeheadMark);

  // 面具下方垂掛金色珠與紅色流蘇結
  const tasselGroup = new THREE.Group();
  tasselGroup.position.set(-0.38, 0.125, 0.155);
  tasselGroup.rotation.z = -0.12;
  kitsuneMaskGroup.add(tasselGroup);

  const tasselBead = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.018, 10, 8)),
    mikoGoldMat
  );
  tasselGroup.add(tasselBead);

  const tasselFringe = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.028, 0.095, 10)),
    mikoVermilionMat
  );
  tasselFringe.position.set(0, -0.052, 0);
  tasselGroup.add(tasselFringe);

  // 小巧粉嫩兔鼻（保留原本可愛表情）
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 14, 12)), noseMat);
  nose.scale.set(1.25, 0.82, 0.65);
  nose.position.set(0, -0.052, 0.372);
  headPivot.add(nose);

  // 小巧溫柔「ω」微笑兔嘴
  const smileArcGeo = trackGeo(new THREE.TorusGeometry(0.02, 0.0055, 8, 16, Math.PI * 0.96));
  const smileL = new THREE.Mesh(smileArcGeo, mouthMat);
  smileL.position.set(0.019, -0.083, 0.364);
  smileL.rotation.set(-0.22, 0.1, Math.PI * 0.98);
  headPivot.add(smileL);

  const smileR = new THREE.Mesh(smileArcGeo, mouthMat);
  smileR.position.set(-0.019, -0.083, 0.364);
  smileR.rotation.set(-0.22, -0.1, Math.PI * 0.98);
  headPivot.add(smileR);

  // 療癒系「高光豆豆眼」：低眼位、寬眼距、純黑高光澤垂直微橢圓 + 僅一顆左上方極小純白高光點
  const beanEyeGeo = trackGeo(new THREE.SphereGeometry(0.044, 18, 16));
  const catchlightGeo = trackGeo(new THREE.SphereGeometry(0.0115, 10, 8));

  function makeBeanEye(side: number): THREE.Group {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.168, -0.044, 0.335);
    eyeGrp.rotation.set(0.08, side * 0.38, 0);

    const pupil = new THREE.Mesh(beanEyeGeo, beanEyeMat);
    pupil.scale.set(0.76, 1.18, 0.44);
    eyeGrp.add(pupil);

    const catchlight = new THREE.Mesh(catchlightGeo, eyeCatchlightMat);
    catchlight.scale.set(1, 1, 0.55);
    catchlight.position.set(0.011, 0.021, 0.016);
    eyeGrp.add(catchlight);

    headPivot.add(eyeGrp);
    return eyeGrp;
  }

  makeBeanEye(1);
  makeBeanEye(-1);

  // 鼻子兩側淡淡的粉紅橢圓腮紅
  const blushGeo = trackGeo(new THREE.SphereGeometry(0.046, 14, 12));
  const blushL = new THREE.Mesh(blushGeo, blushMat);
  blushL.scale.set(1.25, 0.62, 0.2);
  blushL.position.set(0.23, -0.095, 0.298);
  blushL.rotation.set(0.14, 0.56, -0.08);
  headPivot.add(blushL);

  const blushR = new THREE.Mesh(blushGeo, blushMat);
  blushR.scale.set(1.25, 0.62, 0.2);
  blushR.position.set(-0.23, -0.095, 0.298);
  blushR.rotation.set(0.14, -0.56, 0.08);
  headPivot.add(blushR);

  // =========================================================================
  // 5. 水滴型柔美兔耳（LatheGeometry 塑形 + 微微向外張開約 12 度，保留 earL/earR 動態物理）
  // =========================================================================
  const earOuterGeo = trackGeo(createTeardropEarGeometry(1.0, 1.0));
  const earInnerGeo = trackGeo(createTeardropEarGeometry(0.58, 0.7));

  const earL = new THREE.Group();
  earL.position.set(0.162, 0.245, -0.02);

  // 內層旋轉樞紐疊加 -0.07 rad，搭配 player.ts 基礎 -0.14 rad 共約 12 度外張角
  const earLShape = new THREE.Group();
  earLShape.rotation.z = -0.07;
  earL.add(earLShape);

  const earLOuter = new THREE.Mesh(earOuterGeo, furMat);
  earLOuter.scale.set(1.0, 1.0, 0.56);
  earLOuter.castShadow = true;
  earLShape.add(earLOuter);

  const earLInner = new THREE.Mesh(earInnerGeo, innerEarMat);
  earLInner.position.set(0, 0.085, 0.023);
  earLInner.scale.set(1.0, 1.0, 0.34);
  earLShape.add(earLInner);

  earL.rotation.z = -0.14;
  earL.rotation.x = -0.08;
  headPivot.add(earL);

  const earR = new THREE.Group();
  earR.position.set(-0.162, 0.245, -0.02);

  const earRShape = new THREE.Group();
  earRShape.rotation.z = 0.07;
  earR.add(earRShape);

  const earROuter = new THREE.Mesh(earOuterGeo, furMat);
  earROuter.scale.set(1.0, 1.0, 0.56);
  earROuter.castShadow = true;
  earRShape.add(earROuter);

  const earRInner = new THREE.Mesh(earInnerGeo, innerEarMat);
  earRInner.position.set(0, 0.085, 0.023);
  earRInner.scale.set(1.0, 1.0, 0.34);
  earRShape.add(earRInner);

  const earCuffRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.082, 0.009, 8, 22)),
    darkGoldMat
  );
  earCuffRing.position.set(0, 0.31, 0);
  earCuffRing.rotation.x = Math.PI * 0.5;
  earCuffRing.scale.set(1.03, 0.6, 1);
  earRShape.add(earCuffRing);

  earR.rotation.z = 0.14;
  earR.rotation.x = -0.08;
  headPivot.add(earR);

  // =========================================================================
  // 6. 圓滑膠囊體手臂與真實握劍結構（保留 weaponPivotBasePos 與斜舉角度）
  // =========================================================================
  const weaponPivotBasePos = new THREE.Vector3(-0.34, 0.68, 0.40);
  const weaponPivot = new THREE.Group();
  weaponPivot.position.copy(weaponPivotBasePos);
  weaponPivot.rotation.order = 'YXZ';
  bodyPivot.add(weaponPivot);

  const rightHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.084, 16, 14)), furMat);
  rightHand.position.set(0, 0, 0);
  rightHand.castShadow = true;
  weaponPivot.add(rightHand);

  const armCapsuleRadius = 0.058;
  const armCapsuleInnerLen = 0.28;
  const armCapsuleBaseHeight = armCapsuleInnerLen + armCapsuleRadius * 2;
  const armUnitGeo = trackGeo(
    new THREE.CapsuleGeometry(armCapsuleRadius, armCapsuleInnerLen, 10, 16)
  );

  const rightShoulderLocal = new THREE.Vector3(-0.24, 0.55, 0.07);
  const rightArmMesh = new THREE.Mesh(armUnitGeo, furMat);
  rightArmMesh.userData.capsuleBaseHeight = armCapsuleBaseHeight;
  rightArmMesh.userData.capsuleJointOverlap = 0.095;
  rightArmMesh.castShadow = true;
  alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);
  bodyPivot.add(rightArmMesh);

  // 黑暗符文大劍
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0, 0, 0);
  weaponPivot.add(swordGroup);

  const hiltLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1714,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const bladeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x252d3d,
      metalness: 0.94,
      roughness: 0.17,
      envMapIntensity: 1.38,
    })
  );
  const bladeRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.65,
      roughness: 0.16,
      metalness: 0.14,
    })
  );

  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.046, 0)), darkMetalMat);
  pommel.scale.set(1.05, 1.0, 0.9);
  pommel.position.set(0, -0.204, 0);
  swordGroup.add(pommel);

  const hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.33, 10)),
    hiltLeatherMat
  );
  hilt.position.set(0, -0.005, 0);
  swordGroup.add(hilt);

  const lowerGripAnchor = new THREE.Object3D();
  lowerGripAnchor.position.set(0, -0.1, 0);
  swordGroup.add(lowerGripAnchor);

  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 0.09)), darkMetalMat);
  guard.position.set(0, 0.18, 0);
  guard.castShadow = true;
  swordGroup.add(guard);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.084, 0);
  bladeShape.lineTo(0.084, 0);
  bladeShape.lineTo(0.058, 1.15);
  bladeShape.lineTo(0, 1.39);
  bladeShape.lineTo(-0.058, 1.15);
  bladeShape.closePath();

  const bladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    })
  );
  bladeGeo.translate(0, 0, -0.011);
  const blade = new THREE.Mesh(bladeGeo, bladeSteelMat);
  blade.position.set(0, 0.2, 0);
  blade.castShadow = true;
  swordGroup.add(blade);

  const runeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.96, 0.048)), bladeRuneMat);
  runeStrip.position.set(0, 0.76, 0);
  swordGroup.add(runeStrip);

  const bladeBaseAnchor = new THREE.Object3D();
  bladeBaseAnchor.position.set(0, 0.2, 0);
  swordGroup.add(bladeBaseAnchor);

  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0, 1.6, 0);
  swordGroup.add(bladeTipAnchor);

  // =========================================================================
  // 7. 左手白色圓球與膠囊體雙節手臂
  // =========================================================================
  const leftHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.082, 16, 14)), furMat);
  leftHand.position.set(-0.32, 0.67, 0.41);
  leftHand.castShadow = true;
  bodyPivot.add(leftHand);

  const leftUpperArm = new THREE.Mesh(armUnitGeo, furMat);
  leftUpperArm.userData.capsuleBaseHeight = armCapsuleBaseHeight;
  leftUpperArm.userData.capsuleJointOverlap = 0.095;
  leftUpperArm.castShadow = true;
  bodyPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(armUnitGeo, furMat);
  leftForearm.userData.capsuleBaseHeight = armCapsuleBaseHeight;
  leftForearm.userData.capsuleJointOverlap = 0.095;
  leftForearm.castShadow = true;
  bodyPivot.add(leftForearm);

  const leftShoulderLocal = new THREE.Vector3(0.24, 0.55, 0.1);
  const leftElbowHint = new THREE.Vector3(0.32, 0.49, 0.38);

  // =========================================================================
  // 7.5 第二武器：月光雙刀（Twinblades）
  // =========================================================================
  const twinBladeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.55,
      roughness: 0.14,
      metalness: 0.2,
    })
  );

  const twinPommelGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  const twinHiltGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 0.22, 10));

  const twinGuardShape = new THREE.Shape();
  twinGuardShape.moveTo(-0.12, 0.035);
  twinGuardShape.lineTo(-0.045, 0.0);
  twinGuardShape.lineTo(0.045, 0.0);
  twinGuardShape.lineTo(0.12, 0.035);
  twinGuardShape.lineTo(0.05, 0.055);
  twinGuardShape.lineTo(-0.05, 0.055);
  twinGuardShape.closePath();

  const twinGuardGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinGuardShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  twinGuardGeo.translate(0, 0, -0.016);

  const twinSpineShape = new THREE.Shape();
  twinSpineShape.moveTo(-0.032, 0);
  twinSpineShape.lineTo(0.024, 0);
  twinSpineShape.quadraticCurveTo(0.042, 0.34, 0.022, 0.56);
  twinSpineShape.lineTo(0, 0.72);
  twinSpineShape.lineTo(-0.036, 0.44);
  twinSpineShape.quadraticCurveTo(-0.048, 0.22, -0.032, 0);
  twinSpineShape.closePath();

  const twinSpineGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinSpineShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  twinSpineGeo.translate(0, 0, -0.007);

  const twinEdgeShape = new THREE.Shape();
  twinEdgeShape.moveTo(0.012, 0.01);
  twinEdgeShape.lineTo(0.052, 0.04);
  twinEdgeShape.quadraticCurveTo(0.078, 0.34, 0.042, 0.57);
  twinEdgeShape.lineTo(0, 0.72);
  twinEdgeShape.lineTo(-0.014, 0.55);
  twinEdgeShape.quadraticCurveTo(0.026, 0.32, 0.012, 0.01);
  twinEdgeShape.closePath();

  const twinEdgeGeo = trackGeo(
    new THREE.ExtrudeGeometry(twinEdgeShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
    })
  );
  twinEdgeGeo.translate(0, 0, -0.005);

  const twinCoreGemGeo = trackGeo(new THREE.OctahedronGeometry(0.022, 0));

  function createTwinBlade(isLeftHand: boolean): THREE.Group {
    const dagger = new THREE.Group();
    dagger.position.set(0, 0, 0);
    if (isLeftHand) {
      dagger.rotation.y = Math.PI;
    }

    const pommelMesh = new THREE.Mesh(twinPommelGeo, darkMetalMat);
    pommelMesh.position.set(0, -0.14, 0);
    dagger.add(pommelMesh);

    const hiltMesh = new THREE.Mesh(twinHiltGeo, hiltLeatherMat);
    hiltMesh.position.set(0, -0.01, 0);
    dagger.add(hiltMesh);

    const guardMesh = new THREE.Mesh(twinGuardGeo, darkMetalMat);
    guardMesh.position.set(0, 0.095, 0);
    guardMesh.castShadow = true;
    dagger.add(guardMesh);

    const guardGem = new THREE.Mesh(twinCoreGemGeo, twinBladeGlowMat);
    guardGem.scale.set(0.8, 1.3, 1.1);
    guardGem.position.set(0, 0.125, 0);
    dagger.add(guardGem);

    const spineMesh = new THREE.Mesh(twinSpineGeo, bladeSteelMat);
    spineMesh.position.set(0, 0.13, 0);
    spineMesh.castShadow = true;
    dagger.add(spineMesh);

    const glowEdgeMesh = new THREE.Mesh(twinEdgeGeo, twinBladeGlowMat);
    glowEdgeMesh.position.set(0, 0.13, 0);
    dagger.add(glowEdgeMesh);

    dagger.visible = false;
    return dagger;
  }

  const twinBladeR = createTwinBlade(false);
  weaponPivot.add(twinBladeR);

  const twinBladeL = createTwinBlade(true);
  leftHand.add(twinBladeL);

  // =========================================================================
  // 7.6 第三武器：聖光月輪法杖（staffGroup，綁定 weaponPivot 原點 (0,0,0)）
  // =========================================================================
  const staffGroup = new THREE.Group();
  staffGroup.position.set(0, 0, 0);
  staffGroup.visible = false;
  weaponPivot.add(staffGroup);

  const staffWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26153c,
      roughness: 0.64,
      metalness: 0.16,
      flatShading: true,
    })
  );
  const staffCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0x9333ea,
      emissiveIntensity: 2.55,
      roughness: 0.14,
      metalness: 0.22,
    })
  );
  const staffRuneRingTex = trackTex(createStaffRuneRingTexture());
  const staffRuneRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: staffRuneRingTex,
      emissiveMap: staffRuneRingTex,
      emissive: 0xa855f7,
      emissiveIntensity: 1.15,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.35,
      metalness: 0.45,
      side: THREE.DoubleSide,
    })
  );

  // 深紫黑色八角長柄
  const staffShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.023, 0.027, 1.44, 8)),
    staffWoodMat
  );
  staffShaft.position.set(0, 0.41, 0);
  staffShaft.castShadow = true;
  staffGroup.add(staffShaft);

  // 中段皮革纏繞握把（以 weaponPivot (0,0,0) 為中心）與上下金色束環
  const staffGripLeather = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.029, 0.029, 0.24, 12)),
    hiltLeatherMat
  );
  staffGripLeather.position.set(0, 0, 0);
  staffGroup.add(staffGripLeather);

  const staffGripWrapGeo = trackGeo(new THREE.TorusGeometry(0.03, 0.0042, 6, 16));
  for (let i = -3; i <= 3; i++) {
    const wrapRing = new THREE.Mesh(staffGripWrapGeo, hiltLeatherMat);
    wrapRing.position.set(0, i * 0.032, 0);
    wrapRing.rotation.x = Math.PI * 0.5 + 0.18;
    staffGroup.add(wrapRing);
  }

  for (const bandY of [-0.14, 0.14, 1.04]) {
    const goldBand = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12)),
      darkGoldMat
    );
    goldBand.position.set(0, bandY, 0);
    staffGroup.add(goldBand);

    const goldFlange = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.038, 0.0085, 8, 18)),
      darkGoldMat
    );
    goldFlange.rotation.x = Math.PI * 0.5;
    goldFlange.position.set(0, bandY, 0);
    staffGroup.add(goldFlange);
  }

  // 最底端金色底座（y ≈ -0.35）與左右各兩枚向外排開的金色新月裝飾
  const staffPommelGroup = new THREE.Group();
  staffPommelGroup.position.set(0, -0.35, 0);
  staffGroup.add(staffPommelGroup);

  const staffBottomNeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.052, 0.08, 10)),
    darkGoldMat
  );
  staffBottomNeck.position.set(0, 0.06, 0);
  staffPommelGroup.add(staffBottomNeck);

  const staffBottomCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.034, 0.09, 10)),
    darkGoldMat
  );
  staffBottomCore.position.set(0, -0.01, 0);
  staffPommelGroup.add(staffBottomCore);

  const staffBottomTip = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.038, 0)),
    darkGoldMat
  );
  staffBottomTip.scale.set(0.85, 1.4, 0.85);
  staffBottomTip.position.set(0, -0.08, 0);
  staffPommelGroup.add(staffBottomTip);

  const pommelGemGeo = trackGeo(new THREE.SphereGeometry(0.014, 10, 8));
  const pommelInnerCrescentGeo = trackGeo(createUpwardCrescentGeometry(0.054, 0.014));
  const pommelOuterCrescentGeo = trackGeo(createUpwardCrescentGeometry(0.036, 0.01));

  // 左右兩側各兩枚向外排開的金色新月裝飾
  for (const side of [-1, 1]) {
    const innerCrescent = new THREE.Mesh(pommelInnerCrescentGeo, darkGoldMat);
    innerCrescent.position.set(side * 0.054, 0.0, 0);
    innerCrescent.rotation.z = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    innerCrescent.castShadow = true;
    staffPommelGroup.add(innerCrescent);

    const outerCrescent = new THREE.Mesh(pommelOuterCrescentGeo, darkGoldMat);
    outerCrescent.position.set(side * 0.098, 0.004, 0);
    outerCrescent.rotation.z = side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
    outerCrescent.castShadow = true;
    staffPommelGroup.add(outerCrescent);

    const outerGem = new THREE.Mesh(pommelGemGeo, staffCrystalMat);
    outerGem.position.set(side * 0.118, 0.004, 0);
    outerGem.scale.setScalar(0.85);
    staffPommelGroup.add(outerGem);
  }

  // 前後立體小新月與紫寶石點綴
  for (const zSide of [-1, 1]) {
    const frontGem = new THREE.Mesh(pommelGemGeo, staffCrystalMat);
    frontGem.position.set(0, 0.052, zSide * 0.044);
    staffPommelGroup.add(frontGem);

    const frontMoon = new THREE.Mesh(pommelOuterCrescentGeo, darkGoldMat);
    frontMoon.position.set(0, -0.004, zSide * 0.042);
    frontMoon.rotation.y = zSide > 0 ? 0 : Math.PI;
    staffPommelGroup.add(frontMoon);
  }

  // 頂端渾天儀承接底座（y ≈ +1.12）
  const staffCrownCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.054, 0.034, 0.09, 12)),
    darkGoldMat
  );
  staffCrownCollar.position.set(0, 1.11, 0);
  staffCrownCollar.castShadow = true;
  staffGroup.add(staffCrownCollar);

  for (const zSide of [-1, 1]) {
    const crownGem = new THREE.Mesh(pommelGemGeo, staffCrystalMat);
    crownGem.position.set(0, 1.12, zSide * 0.044);
    crownGem.scale.set(0.8, 1.15, 0.7);
    staffGroup.add(crownGem);
  }

  // 頂端雙層立體渾天儀金環與中央雙錐菱形水晶（y = +1.35）
  const staffHeadCenterY = 1.35;
  const staffHaloRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.205, 0.021, 12, 36)),
    darkGoldMat
  );
  staffHaloRing.position.set(0, staffHeadCenterY, 0);
  staffHaloRing.castShadow = true;
  staffGroup.add(staffHaloRing);

  // 外環四方金鉚釘
  const staffPinGeo = trackGeo(new THREE.OctahedronGeometry(0.018, 0));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const pin = new THREE.Mesh(staffPinGeo, darkGoldMat);
    pin.position.set(
      Math.cos(a) * 0.205,
      staffHeadCenterY + Math.sin(a) * 0.205,
      0
    );
    staffGroup.add(pin);
  }

  // 外環內側符文刻紋環（前後雙面可見）
  const staffRuneBand = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.42)),
    staffRuneRingMat
  );
  staffRuneBand.position.set(0, staffHeadCenterY, 0);
  staffGroup.add(staffRuneBand);

  // 內部垂直交錯的立體渾天儀金環群組（每幀緩慢自轉）
  const staffInnerArmillary = new THREE.Group();
  staffInnerArmillary.position.set(0, staffHeadCenterY, 0);
  staffGroup.add(staffInnerArmillary);

  const staffInnerRingA = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.142, 0.011, 10, 32)),
    darkGoldMat
  );
  staffInnerRingA.rotation.set(0.24, Math.PI * 0.44, 0);
  staffInnerArmillary.add(staffInnerRingA);

  const staffInnerRingB = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.122, 0.0085, 8, 28)),
    darkGoldMat
  );
  staffInnerRingB.rotation.set(Math.PI * 0.5, 0.18, 0);
  staffInnerArmillary.add(staffInnerRingB);

  // 中央懸浮發光藍紫色雙錐菱形水晶（OctahedronGeometry）
  const staffCrystal = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.086, 0)),
    staffCrystalMat
  );
  staffCrystal.scale.set(0.72, 1.46, 0.72);
  staffCrystal.position.set(0, staffHeadCenterY, 0);
  staffGroup.add(staffCrystal);

  // =========================================================================
  // 7.65 第四武器：血月巨鐮（scytheGroup，綁定 weaponPivot 原點 (0,0,0)）
  // =========================================================================
  const scytheGroup = new THREE.Group();
  scytheGroup.position.set(0, 0, 0);
  scytheGroup.visible = false;
  weaponPivot.add(scytheGroup);

  const scytheCharcoalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x161a24,
      metalness: 0.88,
      roughness: 0.34,
      flatShading: true,
    })
  );
  const scytheSpineIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x383f4d,
      metalness: 0.86,
      roughness: 0.3,
      flatShading: true,
    })
  );
  const scytheGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb4c4,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.7,
      roughness: 0.15,
      metalness: 0.2,
    })
  );

  // 深炭黑八角修長金屬長柄（上頸略微前彎銜接鐮刃底座）
  const scytheShaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.34, 0),
    new THREE.Vector3(0, 0.15, 0),
    new THREE.Vector3(0, 0.72, 0),
    new THREE.Vector3(0, 1.0, 0.025),
    new THREE.Vector3(0, 1.24, 0.012),
  ]);
  const scytheShaft = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(scytheShaftCurve, 24, 0.024, 8, false)),
    scytheCharcoalMat
  );
  scytheShaft.castShadow = true;
  scytheGroup.add(scytheShaft);

  const scythePommelCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.025, 0.055, 8)),
    scytheSpineIronMat
  );
  scythePommelCollar.position.set(0, -0.33, 0);
  scytheGroup.add(scythePommelCollar);

  const scythePommelSpike = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.032, 0.11, 6)),
    scytheSpineIronMat
  );
  scythePommelSpike.rotation.x = Math.PI;
  scythePommelSpike.position.set(0, -0.4, 0);
  scytheGroup.add(scythePommelSpike);

  // 握把處纏繞三道斜向交錯的暗金色金屬螺旋護帶
  function createSpiralBandMesh(
    yStart: number,
    yEnd: number,
    turns: number,
    phaseOffset: number,
    radius: number,
    tubeRadius: number,
    zDrift = 0
  ): THREE.Mesh {
    const pts: THREE.Vector3[] = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const y = THREE.MathUtils.lerp(yStart, yEnd, u);
      const ang = phaseOffset + u * Math.PI * 2 * turns;
      const zOff = zDrift * u;
      pts.push(new THREE.Vector3(Math.cos(ang) * radius, y, Math.sin(ang) * radius + zOff));
    }
    const geo = trackGeo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, tubeRadius, 6, false));
    const mesh = new THREE.Mesh(geo, darkGoldMat);
    mesh.castShadow = true;
    return mesh;
  }

  // 中段握把三道斜向交錯暗金螺旋護帶
  scytheGroup.add(createSpiralBandMesh(-0.14, 0.24, 1.15, 0.0, 0.029, 0.008));
  scytheGroup.add(createSpiralBandMesh(-0.1, 0.28, 1.15, Math.PI, 0.029, 0.008));
  scytheGroup.add(createSpiralBandMesh(-0.12, 0.25, -1.05, Math.PI * 0.5, 0.031, 0.0075));
  // 鐮頸處兩道暗金護帶
  scytheGroup.add(createSpiralBandMesh(0.96, 1.14, 1.1, 0.4, 0.029, 0.008, 0.02));

  // 鐮刃銜接套筒與猩紅核心寶石
  const scytheHeadSocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.086, 0.13, 0.11)),
    scytheSpineIronMat
  );
  scytheHeadSocket.position.set(0, 1.24, 0.015);
  scytheHeadSocket.castShadow = true;
  scytheGroup.add(scytheHeadSocket);

  const scytheSocketGem = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.03, 0)),
    scytheGlowMat
  );
  scytheSocketGem.position.set(0, 1.24, 0.075);
  scytheGroup.add(scytheSocketGem);

  // 頂端巨大的彎月死神鐮刃（旋轉 -90 度使彎月向前 +Z 延伸，絕不穿模頭部）
  const scytheHeadBladeGroup = new THREE.Group();
  scytheHeadBladeGroup.position.set(0, 1.24, 0.015);
  scytheHeadBladeGroup.rotation.y = -Math.PI * 0.5 - 0.14;
  scytheGroup.add(scytheHeadBladeGroup);

  // 厚實的暗鐵灰色多面稜角刀背（附帶一處尖銳背刺）
  const scytheSpineShape = new THREE.Shape();
  scytheSpineShape.moveTo(-0.16, 0.14); // 尖銳背刺頂尖
  scytheSpineShape.lineTo(-0.04, 0.08);
  scytheSpineShape.quadraticCurveTo(0.08, 0.21, 0.34, 0.17);
  scytheSpineShape.quadraticCurveTo(0.58, 0.12, 0.72, -0.22); // 主鐮尖
  scytheSpineShape.quadraticCurveTo(0.5, 0.03, 0.24, 0.055);
  scytheSpineShape.quadraticCurveTo(0.04, 0.065, -0.09, -0.055);
  scytheSpineShape.lineTo(-0.11, 0.04);
  scytheSpineShape.closePath();

  const scytheSpineGeo = trackGeo(
    new THREE.ExtrudeGeometry(scytheSpineShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 1,
    })
  );
  scytheSpineGeo.translate(0, 0, -0.011);
  const scytheSpineMesh = new THREE.Mesh(scytheSpineGeo, scytheSpineIronMat);
  scytheSpineMesh.castShadow = true;
  scytheHeadBladeGroup.add(scytheSpineMesh);

  // 內側高亮度猩紅色發光刃口（emissive: 0xf43f5e）
  const scytheEdgeShape = new THREE.Shape();
  scytheEdgeShape.moveTo(-0.02, 0.02);
  scytheEdgeShape.quadraticCurveTo(0.24, 0.09, 0.52, -0.03);
  scytheEdgeShape.quadraticCurveTo(0.65, -0.1, 0.735, -0.245);
  scytheEdgeShape.quadraticCurveTo(0.54, -0.02, 0.26, 0.03);
  scytheEdgeShape.quadraticCurveTo(0.08, 0.045, -0.04, -0.045);
  scytheEdgeShape.closePath();

  const scytheEdgeGeo = trackGeo(
    new THREE.ExtrudeGeometry(scytheEdgeShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 1,
    })
  );
  scytheEdgeGeo.translate(0, 0, -0.005);
  const scytheEdgeMesh = new THREE.Mesh(scytheEdgeGeo, scytheGlowMat);
  scytheHeadBladeGroup.add(scytheEdgeMesh);

  // =========================================================================
  // 7.7 第五武器：星辰獵月弓（bowGroup，綁定左手 leftHand 原點 (0,0,0)）
  // =========================================================================
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0, 0, 0);
  bowGroup.visible = false;
  leftHand.add(bowGroup);

  const bowObsidianMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a2234,
      metalness: 0.78,
      roughness: 0.34,
    })
  );
  const bowCyanGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.55,
      roughness: 0.14,
      metalness: 0.18,
    })
  );
  const bowStringMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 2.3,
      roughness: 0.16,
      metalness: 0.1,
    })
  );
  const bowArrowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 2.75,
      roughness: 0.14,
      metalness: 0.2,
    })
  );

  // 對稱 S 型反曲弓臂（TubeGeometry 沿 CatmullRomCurve3 生成）
  const bowLimbPoints = [
    new THREE.Vector3(0, -0.58, -0.22),
    new THREE.Vector3(0, -0.45, -0.14),
    new THREE.Vector3(0, -0.27, -0.025),
    new THREE.Vector3(0, -0.135, 0.03),
    new THREE.Vector3(0, 0, 0.015),
    new THREE.Vector3(0, 0.135, 0.03),
    new THREE.Vector3(0, 0.27, -0.025),
    new THREE.Vector3(0, 0.45, -0.14),
    new THREE.Vector3(0, 0.58, -0.22),
  ];
  const bowLimbCurve = new THREE.CatmullRomCurve3(bowLimbPoints);
  const bowLimbMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(bowLimbCurve, 40, 0.021, 10, false)),
    bowObsidianMat
  );
  bowLimbMesh.castShadow = true;
  bowGroup.add(bowLimbMesh);

  // 弓臂背面貫穿全弓的細金線（沿弓臂 -Z 脊線延伸）
  const bowBackLineCurve = new THREE.CatmullRomCurve3(
    bowLimbPoints.map((pt) => new THREE.Vector3(0, pt.y, pt.z - 0.018))
  );
  const bowBackGoldLine = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(bowBackLineCurve, 40, 0.005, 8, false)),
    darkGoldMat
  );
  bowGroup.add(bowBackGoldLine);

  // 握把束環與背面小金色交錯符紋
  const bowGripCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.15, 10)),
    hiltLeatherMat
  );
  bowGripCollar.position.set(0, 0, 0.015);
  bowGroup.add(bowGripCollar);

  for (const xAng of [-0.55, 0.55]) {
    const gripSigilBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.006, 0.038, 0.006)),
      darkGoldMat
    );
    gripSigilBar.position.set(0, 0, -0.011);
    gripSigilBar.rotation.z = xAng;
    bowGroup.add(gripSigilBar);
  }

  // 上下護手金飾與雙青藍圓形月光寶石
  const bowGuardShape = new THREE.Shape();
  bowGuardShape.moveTo(0.0, -0.075);
  bowGuardShape.lineTo(0.042, -0.015);
  bowGuardShape.lineTo(0.026, 0.085);
  bowGuardShape.lineTo(-0.012, 0.075);
  bowGuardShape.lineTo(-0.012, -0.065);
  bowGuardShape.closePath();

  const bowGuardGeo = trackGeo(
    new THREE.ExtrudeGeometry(bowGuardShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    })
  );
  bowGuardGeo.translate(0, 0, -0.013);
  bowGuardGeo.rotateY(-Math.PI * 0.5); // 讓形狀的 +X 對準弓的前方 +Z

  const bowGemBezelGeo = trackGeo(new THREE.TorusGeometry(0.023, 0.006, 8, 18));
  const bowMoonGemGeo = trackGeo(new THREE.SphereGeometry(0.02, 14, 12));

  for (const guardSign of [-1, 1]) {
    const riserGuard = new THREE.Mesh(bowGuardGeo, darkGoldMat);
    riserGuard.position.set(0, guardSign * 0.145, 0.025);
    if (guardSign < 0) {
      riserGuard.scale.y = -1;
    }
    riserGuard.castShadow = true;
    bowGroup.add(riserGuard);

    const gemBezel = new THREE.Mesh(bowGemBezelGeo, darkGoldMat);
    gemBezel.position.set(0, guardSign * 0.142, 0.056);
    bowGroup.add(gemBezel);

    const moonGem = new THREE.Mesh(bowMoonGemGeo, bowCyanGemMat);
    moonGem.scale.set(1, 1, 0.65);
    moonGem.position.set(0, guardSign * 0.142, 0.06);
    bowGroup.add(moonGem);

    // 弓梢金色反曲尖端
    const bowTipCap = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.022, 0.09, 8)),
      darkGoldMat
    );
    bowTipCap.position.set(0, guardSign * 0.6, -0.235);
    bowTipCap.rotation.x = guardSign > 0 ? -0.46 : Math.PI + 0.46;
    bowGroup.add(bowTipCap);
  }

  // 緊繃金白色發光弓弦（呈優雅搭箭張力折角）
  const bowStringTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.585, 8)),
    bowStringMat
  );
  bowStringTop.position.set(0, 0.29, -0.242);
  bowStringTop.rotation.x = 0.075;
  bowGroup.add(bowStringTop);

  const bowStringBot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.585, 8)),
    bowStringMat
  );
  bowStringBot.position.set(0, -0.29, -0.242);
  bowStringBot.rotation.x = -0.075;
  bowGroup.add(bowStringBot);

  // 垂直搭在弦上瞄準 +Z 前方的金色能量光箭（含尾羽與菱形箭頭）
  const bowArrowGroup = new THREE.Group();
  bowGroup.add(bowArrowGroup);

  const arrowShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.68, 8)),
    bowArrowMat
  );
  arrowShaft.rotation.x = Math.PI * 0.5;
  arrowShaft.position.set(0, 0, 0.08);
  bowArrowGroup.add(arrowShaft);

  // 菱形發光箭頭
  const arrowDiamondShape = new THREE.Shape();
  arrowDiamondShape.moveTo(0, 0.09);
  arrowDiamondShape.lineTo(0.036, -0.02);
  arrowDiamondShape.lineTo(0, -0.055);
  arrowDiamondShape.lineTo(-0.036, -0.02);
  arrowDiamondShape.closePath();

  const arrowHeadGeo = trackGeo(
    new THREE.ExtrudeGeometry(arrowDiamondShape, {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 1,
    })
  );
  arrowHeadGeo.translate(0, 0, -0.006);
  arrowHeadGeo.rotateX(Math.PI * 0.5);

  const arrowHead = new THREE.Mesh(arrowHeadGeo, bowArrowMat);
  arrowHead.position.set(0, 0, 0.44);
  bowArrowGroup.add(arrowHead);

  // 箭尾羽翼（十字掃掠尾羽）
  const fletchShape = new THREE.Shape();
  fletchShape.moveTo(0, 0);
  fletchShape.lineTo(0.044, -0.026);
  fletchShape.lineTo(0.04, -0.095);
  fletchShape.lineTo(0, -0.068);
  fletchShape.closePath();

  const fletchGeo = trackGeo(
    new THREE.ExtrudeGeometry(fletchShape, {
      depth: 0.005,
      bevelEnabled: false,
    })
  );
  fletchGeo.translate(0, 0, -0.0025);
  fletchGeo.rotateX(Math.PI * 0.5);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(fletchGeo, bowStringMat);
    fin.position.set(0, 0, -0.17);
    fin.rotation.z = (i * Math.PI) / 2;
    bowArrowGroup.add(fin);
  }

  // =========================================================================
  // 7.75 第六武器：緋紅太刀（katanaGroup ＋ 左腰部刀鞘 katanaScabbardGroup）
  // =========================================================================
  const katanaGroup = new THREE.Group();
  katanaGroup.position.set(0, 0, 0);
  katanaGroup.visible = false;
  weaponPivot.add(katanaGroup);

  const katanaBladeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x151a26,
      metalness: 0.96,
      roughness: 0.14,
      emissive: 0x3b0714,
      emissiveIntensity: 0.42,
    })
  );
  const katanaFullerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x090c14,
      metalness: 0.9,
      roughness: 0.34,
    })
  );
  const katanaCrimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 2.55,
      roughness: 0.14,
      metalness: 0.12,
    })
  );
  const katanaHamonAuraMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.55,
      transparent: true,
      opacity: 0.62,
      roughness: 0.2,
      depthWrite: false,
    })
  );
  const katanaGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.9,
      roughness: 0.22,
    })
  );
  const katanaSayaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10131c,
      metalness: 0.52,
      roughness: 0.28,
    })
  );

  // 修長微彎太刀刀身（比單手劍修長、比大劍纖細，具流暢反弧與鋒利大切先）
  const katanaBladeShape = new THREE.Shape();
  katanaBladeShape.moveTo(-0.02, 0);
  katanaBladeShape.lineTo(0.02, 0);
  katanaBladeShape.quadraticCurveTo(0.008, 0.46, -0.024, 0.9);
  katanaBladeShape.quadraticCurveTo(-0.044, 1.15, -0.068, 1.31);
  katanaBladeShape.lineTo(-0.088, 1.375);
  katanaBladeShape.lineTo(-0.114, 1.26);
  katanaBladeShape.quadraticCurveTo(-0.072, 0.88, -0.044, 0.46);
  katanaBladeShape.quadraticCurveTo(-0.03, 0.2, -0.02, 0);
  katanaBladeShape.closePath();

  const katanaBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(katanaBladeShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    })
  );
  katanaBladeGeo.translate(0, 0, -0.004);

  const katanaBladeMesh = new THREE.Mesh(katanaBladeGeo, katanaBladeSteelMat);
  katanaBladeMesh.position.set(0, 0.2, 0);
  katanaBladeMesh.castShadow = true;
  katanaGroup.add(katanaBladeMesh);

  // 刀背血槽（Bo-hi）強化暗金屬層次對比
  const katanaFullerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.005, 0.25, 0),
    new THREE.Vector3(-0.003, 0.58, 0),
    new THREE.Vector3(-0.026, 0.96, 0),
    new THREE.Vector3(-0.06, 1.36, 0),
  ]);
  const katanaFullerMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(katanaFullerCurve, 20, 0.0056, 6, false)),
    katanaFullerMat
  );
  katanaGroup.add(katanaFullerMesh);

  // 沿著刃口延伸的雙層緋紅刃紋微光（核心亮紋＋柔光暈帶）
  const katanaHamonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, 0.22, 0),
    new THREE.Vector3(-0.034, 0.56, 0),
    new THREE.Vector3(-0.058, 0.92, 0),
    new THREE.Vector3(-0.092, 1.28, 0),
    new THREE.Vector3(-0.112, 1.46, 0),
    new THREE.Vector3(-0.088, 1.565, 0),
  ]);
  const katanaHamonGeo = trackGeo(new THREE.TubeGeometry(katanaHamonCurve, 24, 0.0054, 6, false));
  const katanaHamonMesh = new THREE.Mesh(katanaHamonGeo, katanaCrimsonMat);
  katanaGroup.add(katanaHamonMesh);

  const katanaHamonAuraGeo = trackGeo(
    new THREE.TubeGeometry(katanaHamonCurve, 20, 0.011, 6, false)
  );
  const katanaHamonAuraMesh = new THREE.Mesh(katanaHamonAuraGeo, katanaHamonAuraMat);
  katanaGroup.add(katanaHamonAuraMesh);

  // 銅金鎺（刀根吞口）與雙重切羽（Seppa）
  const katanaHabaki = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.048, 0.038, 0.024)),
    katanaGoldMat
  );
  katanaHabaki.position.set(0, 0.206, 0);
  katanaGroup.add(katanaHabaki);

  const katanaSeppaTop = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.006, 16)),
    katanaGoldMat
  );
  katanaSeppaTop.position.set(0, 0.188, 0);
  katanaGroup.add(katanaSeppaTop);

  // 圓形透雕鍔（護手）＋ 金邊裝飾環 ＋ 緋紅四向鏤空點綴
  const katanaTsuba = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.013, 24)),
    darkMetalMat
  );
  katanaTsuba.position.set(0, 0.178, 0);
  katanaTsuba.castShadow = true;
  katanaGroup.add(katanaTsuba);

  const katanaTsubaRim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.086, 0.007, 6, 24)),
    katanaGoldMat
  );
  katanaTsubaRim.rotation.x = Math.PI * 0.5;
  katanaTsubaRim.position.set(0, 0.178, 0);
  katanaGroup.add(katanaTsubaRim);

  const tsubaStudGeo = trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.016, 8));
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const stud = new THREE.Mesh(tsubaStudGeo, katanaCrimsonMat);
    stud.position.set(Math.cos(ang) * 0.052, 0.178, Math.sin(ang) * 0.052);
    katanaGroup.add(stud);
  }

  // 深色纏柄（緣金 Fuchi ＋ 菱格柄卷 Tsuka-ito ＋ 柄頭 Kashira）
  const katanaFuchi = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.023, 0.024, 10)),
    katanaGoldMat
  );
  katanaFuchi.position.set(0, 0.16, 0);
  katanaGroup.add(katanaFuchi);

  const katanaTsuka = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.021, 0.023, 0.34, 10)),
    hiltLeatherMat
  );
  katanaTsuka.position.set(0, -0.01, 0);
  katanaGroup.add(katanaTsuka);

  const tsukaItoGeo = trackGeo(new THREE.TorusGeometry(0.0235, 0.0042, 5, 10));
  for (let i = 0; i < 6; i++) {
    const wrapBand = new THREE.Mesh(tsukaItoGeo, katanaCrimsonMat);
    wrapBand.position.set(0, -0.145 + i * 0.054, 0);
    wrapBand.rotation.x = Math.PI * 0.5 + (i % 2 === 0 ? 0.34 : -0.34);
    katanaGroup.add(wrapBand);
  }

  const katanaKashira = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.025, 0.02, 0.032, 10)),
    katanaGoldMat
  );
  katanaKashira.position.set(0, -0.19, 0);
  katanaGroup.add(katanaKashira);

  const katanaLowerGripAnchor = new THREE.Object3D();
  katanaLowerGripAnchor.position.set(0, -0.105, 0);
  katanaGroup.add(katanaLowerGripAnchor);

  const katanaBaseAnchor = new THREE.Object3D();
  katanaBaseAnchor.position.set(0, 0.2, 0);
  katanaGroup.add(katanaBaseAnchor);

  const katanaTipAnchor = new THREE.Object3D();
  katanaTipAnchor.position.set(-0.088, 1.575, 0);
  katanaGroup.add(katanaTipAnchor);

  // 左腰佩帶刀鞘（僅於裝備緋紅太刀時顯示，微上揚外展貼合左腰帶不穿模、不觸地）
  const katanaScabbardGroup = new THREE.Group();
  katanaScabbardGroup.position.set(0.31, 0.34, 0.01);
  katanaScabbardGroup.rotation.set(0.28, -0.18, 0.12);
  katanaScabbardGroup.visible = false;
  bodyPivot.add(katanaScabbardGroup);

  const sayaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.04, 0.24),
    new THREE.Vector3(0.01, 0.03, -0.16),
    new THREE.Vector3(0.02, 0.05, -0.56),
    new THREE.Vector3(0.03, 0.08, -0.94),
  ]);
  const sayaBody = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(sayaCurve, 20, 0.024, 8, false)),
    katanaSayaMat
  );
  sayaBody.castShadow = true;
  katanaScabbardGroup.add(sayaBody);

  const sayaKoiguchi = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.028, 0.0064, 6, 16)),
    katanaGoldMat
  );
  sayaKoiguchi.position.set(0, 0.04, 0.24);
  sayaKoiguchi.rotation.x = 0.08;
  katanaScabbardGroup.add(sayaKoiguchi);

  const sayaSageoGeo = trackGeo(new THREE.TorusGeometry(0.027, 0.0058, 6, 14));
  for (let i = 0; i < 2; i++) {
    const sageo = new THREE.Mesh(sayaSageoGeo, katanaCrimsonMat);
    sageo.position.set(0.008, 0.032, 0.04 - i * 0.075);
    sageo.rotation.x = 0.06;
    katanaScabbardGroup.add(sageo);
  }

  const sayaKojiri = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.025, 8, 8)),
    katanaGoldMat
  );
  sayaKojiri.position.set(0.03, 0.08, -0.94);
  katanaScabbardGroup.add(sayaKojiri);

  // =========================================================================
  // 7.8 武器漂浮月光符文粒子（大劍 / 雙刀 / 太刀 / 法杖 / 血月巨鐮 / 獵月弓）
  // =========================================================================
  const swordRuneMat = trackMat(
    new THREE.PointsMaterial({
      color: 0x7dd3fc,
      map: sparkleTex,
      size: 0.115,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const twinRuneMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xa5f3fc,
      map: sparkleTex,
      size: 0.095,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  function createRuneMoteField(
    count: number,
    yMin: number,
    yMax: number,
    rMin: number,
    rMax: number,
    mat: THREE.PointsMaterial
  ): { points: THREE.Points; attr: THREE.BufferAttribute; configs: OrbitingRuneConfig[] } {
    const positions = new Float32Array(count * 3);
    const configs: OrbitingRuneConfig[] = [];
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const baseY = THREE.MathUtils.lerp(yMin, yMax, u);
      const radius = THREE.MathUtils.lerp(rMin, rMax, (i % 3) / 2);
      const angle = i * 2.15;
      const speed = (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 3) * 0.35);
      const bobAmp = 0.045 + (i % 2) * 0.02;
      const phase = i * 0.92;
      configs.push({ baseY, radius, angle, speed, bobAmp, phase });
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = baseY;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    const attr = new THREE.BufferAttribute(positions, 3);
    geo.setAttribute('position', attr);
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    return { points, attr, configs };
  }

  const staffRuneMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xc084fc,
      map: sparkleTex,
      size: 0.11,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const scytheRuneMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xfb7185,
      map: sparkleTex,
      size: 0.105,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const bowRuneMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xfef08a,
      map: sparkleTex,
      size: 0.095,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const swordMotes = createRuneMoteField(8, 0.28, 1.48, 0.13, 0.22, swordRuneMat);
  swordGroup.add(swordMotes.points);

  const twinRMotes = createRuneMoteField(4, 0.18, 0.78, 0.085, 0.145, twinRuneMat);
  twinBladeR.add(twinRMotes.points);

  const twinLMotes = createRuneMoteField(4, 0.18, 0.78, 0.085, 0.145, twinRuneMat);
  twinBladeL.add(twinLMotes.points);

  const staffMotes = createRuneMoteField(7, 1.08, 1.6, 0.16, 0.28, staffRuneMat);
  staffGroup.add(staffMotes.points);

  const scytheMotes = createRuneMoteField(8, -0.22, 0.12, 0.18, 0.36, scytheRuneMat);
  scytheMotes.points.position.set(0.32, 0.02, 0);
  scytheHeadBladeGroup.add(scytheMotes.points);

  const bowMotes = createRuneMoteField(6, -0.5, 0.5, 0.12, 0.21, bowRuneMat);
  bowGroup.add(bowMotes.points);

  const katanaMotes = createRuneMoteField(6, 0.24, 1.4, 0.09, 0.17, scytheRuneMat);
  katanaGroup.add(katanaMotes.points);

  function updateMoteField(
    field: { attr: THREE.BufferAttribute; configs: OrbitingRuneConfig[] },
    elapsed: number
  ): void {
    const { attr, configs } = field;
    for (let i = 0; i < configs.length; i++) {
      const c = configs[i];
      const theta = c.angle + elapsed * c.speed;
      const radialPulse = c.radius + Math.sin(elapsed * 2.4 + c.phase) * 0.022;
      const y = c.baseY + Math.sin(elapsed * 2.1 + c.phase) * c.bobAmp;
      attr.setXYZ(i, Math.cos(theta) * radialPulse, y, Math.sin(theta) * radialPulse);
    }
    attr.needsUpdate = true;
  }

  function updateVisuals(elapsed: number): void {
    if (swordGroup.visible) {
      updateMoteField(swordMotes, elapsed);
      swordRuneMat.opacity = 0.72 + Math.sin(elapsed * 4.2) * 0.22;
    } else if (twinBladeR.visible || twinBladeL.visible) {
      updateMoteField(twinRMotes, elapsed);
      updateMoteField(twinLMotes, elapsed + 1.4);
      twinRuneMat.opacity = 0.76 + Math.sin(elapsed * 5.0) * 0.2;
    } else if (staffGroup.visible) {
      staffInnerArmillary.rotation.y = -elapsed * 0.65;
      staffInnerArmillary.rotation.z = Math.sin(elapsed * 0.9) * 0.24;
      staffCrystal.rotation.y = elapsed * 1.35;
      staffCrystal.position.y = staffHeadCenterY + Math.sin(elapsed * 2.8) * 0.02;
      staffCrystalMat.emissiveIntensity = 2.45 + Math.sin(elapsed * 3.4) * 0.4;
      updateMoteField(staffMotes, elapsed);
      staffRuneMat.opacity = 0.74 + Math.sin(elapsed * 4.4) * 0.22;
    } else if (scytheGroup.visible) {
      updateMoteField(scytheMotes, elapsed);
      scytheRuneMat.opacity = 0.76 + Math.sin(elapsed * 4.8) * 0.22;
      scytheGlowMat.emissiveIntensity = 2.5 + Math.sin(elapsed * 3.6) * 0.35;
    } else if (bowGroup.visible) {
      updateMoteField(bowMotes, elapsed);
      bowRuneMat.opacity = 0.78 + Math.sin(elapsed * 4.6) * 0.2;
      bowArrowMat.emissiveIntensity = 2.5 + Math.sin(elapsed * 4.0) * 0.38;
    } else if (katanaGroup.visible) {
      updateMoteField(katanaMotes, elapsed);
      scytheRuneMat.opacity = 0.78 + Math.sin(elapsed * 5.2) * 0.2;
      katanaCrimsonMat.emissiveIntensity = 2.25 + Math.sin(elapsed * 4.2) * 0.35;
    }
    if (astralBodyGroup.visible) {
      const wingFlap = Math.sin(elapsed * 3.4) * 0.14;
      astralWingL.rotation.y = -0.45 + wingFlap;
      astralWingR.rotation.y = Math.PI + 0.45 - wingFlap;
      astralLightWingMat.emissiveIntensity = 1.55 + Math.sin(elapsed * 2.6) * 0.25;
    }
    if (mikoBodyGroup.visible) {
      inariBellGroup.rotation.z = Math.sin(elapsed * 4.6) * 0.11;
      inariBellGroup.rotation.x = Math.cos(elapsed * 3.2) * 0.06;
      const bowSway = Math.sin(elapsed * 2.6) * 0.06;
      inariStreamerL.rotation.z = 0.44 + bowSway;
      inariStreamerR.rotation.z = -0.44 - bowSway;
    }
    moonCoreGlowMat.emissiveIntensity = 2.15 + Math.sin(elapsed * 2.8) * 0.35;
    valkyrieGemMat.emissiveIntensity = 2.15 + Math.sin(elapsed * 2.8) * 0.35;
    cosmeticAttachments.animate(elapsed);
  }

  function setWeaponVisual(weapon: WeaponId): void {
    swordGroup.visible = weapon === 'greatsword';
    twinBladeR.visible = weapon === 'twinblades';
    twinBladeL.visible = weapon === 'twinblades';
    staffGroup.visible = weapon === 'moon_staff';
    scytheGroup.visible = weapon === 'blood_scythe';
    bowGroup.visible = weapon === 'starlight_bow';
    katanaGroup.visible = weapon === 'katana';
    katanaScabbardGroup.visible = weapon === 'katana';
  }

  // =========================================================================
  // 8. 跟隨點光源、接觸陰影、半月形青藍劍氣殘影與重劈衝擊環
  // =========================================================================
  const heroLight = new THREE.PointLight(0x5eead4, 2.4, 10.5, 1.7);
  heroLight.position.set(0, 1.35, 0.35);
  root.add(heroLight);

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getSoftContactShadowTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.62, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.082;
  root.add(contactShadow);

  const slashPivot = new THREE.Group();
  slashPivot.position.set(0, 0.64, 0.24);
  root.add(slashPivot);

  const defaultSlashGeo = trackGeo(createCrescentGeometry(0.95, 2.25, Math.PI * 0.95, 28));
  const defaultSlashCoreGeo = trackGeo(createCrescentGeometry(1.65, 2.22, Math.PI * 0.85, 24));
  // 緋紅太刀專用銳利修長弧形刀光
  const katanaSlashGeo = trackGeo(createCrescentGeometry(1.7, 2.46, Math.PI * 1.12, 30));
  const katanaSlashCoreGeo = trackGeo(createCrescentGeometry(2.08, 2.44, Math.PI * 1.02, 26));

  const slashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashVfx = new THREE.Mesh(defaultSlashGeo, slashMat);
  slashVfx.visible = false;
  slashPivot.add(slashVfx);

  const slashCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashCoreVfx = new THREE.Mesh(defaultSlashCoreGeo, slashCoreMat);
  slashVfx.add(slashCoreVfx);

  const slamRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  const slamRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.45, 0.78, 32)),
    slamRingMat
  );
  slamRing.rotation.x = -Math.PI / 2;
  slamRing.position.y = 0.12;
  slamRing.visible = false;
  scene.add(slamRing);

  // 初始待機姿勢（正前傾 + 右側外張，完全懸空不穿模）
  weaponPivot.rotation.set(0.38, -0.22, 0.52);
  root.position.set(0, 0, 4.5);
  root.rotation.y = Math.PI;
  scene.add(root);

  root.updateMatrixWorld(true);
  lowerGripAnchor.getWorldPosition(_vec3A);
  bodyPivot.worldToLocal(_vec3A);
  leftHand.position.copy(_vec3A);
  _vec3B.copy(leftShoulderLocal).lerp(leftHand.position, 0.45).lerp(leftElbowHint, 0.72);
  alignLimbCylinder(leftUpperArm, leftShoulderLocal, _vec3B);
  alignLimbCylinder(leftForearm, _vec3B, leftHand.position);

  const cosmeticAttachments = createCosmeticAttachmentsController(headSocket, backSocket);

  let currentSkin: SkinId = initialSkin;
  let currentCloak: CloakId = CLOAK_CONFIGS[initialCloak]
    ? initialCloak
    : 'moonlight_short_cape';
  let currentCosmetics: EquippedCosmetics = { ...DEFAULT_EQUIPPED_COSMETICS };

  function applySkin(skinId: SkinId, cloakId: CloakId = currentCloak): void {
    const cfg = SKIN_CONFIGS[skinId] ?? SKIN_CONFIGS.moonlight_knight;
    currentSkin = cfg.id;
    const cloakCfg = CLOAK_CONFIGS[cloakId] ?? CLOAK_CONFIGS.moonlight_short_cape;
    currentCloak = cloakCfg.id;

    furMat.color.setHex(cfg.furColor);
    innerEarMat.color.setHex(cfg.innerEarColor);

    beanEyeMat.color.setHex(cfg.eyeColor);
    beanEyeMat.emissive.setHex(cfg.eyeEmissive);
    beanEyeMat.emissiveIntensity = cfg.eyeEmissive === 0 ? 0.0 : 1.9;

    cloakVelvetMat.color.setHex(cfg.cloakColor);
    darkGoldMat.color.setHex(cfg.trimColor);
    knightSilverMat.color.setHex(cfg.armorColor);
    knightHelmMat.color.setHex(cfg.armorColor).multiplyScalar(0.72);
    astralBlueArmorMat.color.setHex(0x1d4ed8);
    astralGoldMat.color.setHex(0xfacc15);

    // 還原專屬高訂造型原生披肩與光翼配色（再視所選短披風覆寫）
    hunterCrimsonMat.color.setHex(0x7f1d1d);
    hunterCrimsonMat.sheenColor.setHex(0xef4444);
    mikoVermilionMat.color.setHex(0xdc2626);
    mikoVermilionMat.sheenColor.setHex(0xfca5a5);
    astralLightWingMat.color.setHex(0xe0f2fe);
    astralLightWingMat.emissive.setHex(0x38bdf8);

    const isShadow = cfg.id === 'shadow_assassin';
    const isAstral = cfg.id === 'astral_paladin';
    const isHunter = cfg.id === 'crimson_bloodhunter';
    const isMiko = cfg.id === 'inari_miko';
    const useBaseKnightArmor = cfg.id === 'moonlight_knight' || isShadow;

    if (isShadow) {
      furMat.sheenColor.setHex(0x6b21a8);
      furRimColorUniform.value.setRGB(0.68, 0.34, 0.96);
      blushMat.color.setHex(0x881337);
      noseMat.color.setHex(0xbe123c);
    } else if (isAstral) {
      furMat.sheenColor.setHex(0xe0f2fe);
      furRimColorUniform.value.setRGB(0.42, 0.8, 1.0);
      blushMat.color.setHex(0xf89fb7);
      noseMat.color.setHex(0xf472b6);
    } else if (isHunter) {
      furMat.sheenColor.setHex(0x9ca3af);
      furRimColorUniform.value.setRGB(0.75, 0.28, 0.32);
      blushMat.color.setHex(0x9f1239);
      noseMat.color.setHex(0xf472b6);
    } else if (isMiko) {
      furMat.sheenColor.setHex(0xfecdd3);
      furRimColorUniform.value.setRGB(1.0, 0.72, 0.62);
      blushMat.color.setHex(0xfda4af);
      noseMat.color.setHex(0xf472b6);
    } else {
      furMat.sheenColor.setHex(0xcffafe);
      furRimColorUniform.value.setRGB(0.56, 0.86, 1.0);
      blushMat.color.setHex(0xf89fb7);
      noseMat.color.setHex(0xf472b6);
    }

    cloakVelvetMat.sheenColor.setHex(isShadow ? 0xfacc15 : 0xa855f7);
    leatherBeltMat.color.setHex(isShadow ? 0x1c1715 : 0x472a1c);
    moonCoreGlowMat.color.setHex(isShadow ? 0xfca5a5 : 0x7dd3fc);
    moonCoreGlowMat.emissive.setHex(isShadow ? 0xef4444 : 0x0ea5e9);

    // 若裝備非預設的獨立收藏短肩披風，套用對應短披風與飾邊色系（維持零穿模短版尺寸）
    if (!cloakCfg.useSkinColors) {
      cloakVelvetMat.color.setHex(cloakCfg.cloakColor);
      cloakVelvetMat.sheenColor.setHex(cloakCfg.sheenColor);
      darkGoldMat.color.setHex(cloakCfg.trimColor);
      hunterCrimsonMat.color.setHex(cloakCfg.cloakColor);
      hunterCrimsonMat.sheenColor.setHex(cloakCfg.sheenColor);
      mikoVermilionMat.color.setHex(cloakCfg.cloakColor);
      mikoVermilionMat.sheenColor.setHex(cloakCfg.sheenColor);
      astralLightWingMat.color.setHex(cloakCfg.accentColor);
      astralLightWingMat.emissive.setHex(cloakCfg.trailColor);
    }

    // 套用豪華版自訂毛色與戰甲塗裝覆寫
    const furOverride = currentCosmetics.furColor
      ? FUR_COLOR_COSMETIC_MAP[currentCosmetics.furColor]
      : undefined;
    if (furOverride) {
      furMat.color.setHex(furOverride.furColor);
      furMat.sheenColor.setHex(furOverride.sheenColor);
      furRimColorUniform.value.setRGB(
        furOverride.rimRgb[0],
        furOverride.rimRgb[1],
        furOverride.rimRgb[2]
      );
      innerEarMat.color.setHex(furOverride.innerEarColor);
      knightSilverMat.color.setHex(furOverride.armorColor);
      knightHelmMat.color.setHex(furOverride.armorColor).multiplyScalar(0.72);
      darkGoldMat.color.setHex(furOverride.trimColor);
      astralBlueArmorMat.color.setHex(furOverride.armorColor);
      astralGoldMat.color.setHex(furOverride.trimColor);
      if (furOverride.cloakColor !== undefined) {
        cloakVelvetMat.color.setHex(furOverride.cloakColor);
        cloakVelvetMat.sheenColor.setHex(furOverride.sheenColor);
        hunterCrimsonMat.color.setHex(furOverride.cloakColor);
        hunterCrimsonMat.sheenColor.setHex(furOverride.sheenColor);
        mikoVermilionMat.color.setHex(furOverride.cloakColor);
        mikoVermilionMat.sheenColor.setHex(furOverride.sheenColor);
      }
      blushMat.color.setHex(furOverride.blushColor);
      noseMat.color.setHex(furOverride.noseColor);
    }

    // 互斥切換 5 套服裝的頭飾（若裝備自訂商城頭飾，則隱藏原生頭盔以避免重疊）
    const hasCustomHeadgear = Boolean(currentCosmetics.headgear);
    valkyrieCircletGroup.visible = !hasCustomHeadgear && cfg.headgear === 'valkyrie_circlet';
    crusaderHelmGroup.visible = !hasCustomHeadgear && cfg.headgear === 'crusader_helm';
    astralCrownGroup.visible = !hasCustomHeadgear && cfg.headgear === 'astral_crown';
    hunterHatGroup.visible = !hasCustomHeadgear && cfg.headgear === 'hunter_tricorn';
    kitsuneMaskGroup.visible = !hasCustomHeadgear && cfg.headgear === 'kitsune_mask';
    cosmeticAttachments.setHeadgear(currentCosmetics.headgear);

    // 互斥切換 5 套服裝的身甲、披風、耳環與靴子
    const backOverride = currentCosmetics.back
      ? BACK_COSMETIC_MAP[currentCosmetics.back]
      : undefined;
    const hideBaseCapeForBack = Boolean(backOverride?.replacesBaseCape);

    cuirassGroup.visible = useBaseKnightArmor;
    pauldronL.visible = useBaseKnightArmor;
    pauldronR.visible = useBaseKnightArmor;
    beltGroup.visible = useBaseKnightArmor;
    cloakLeatherYoke.visible = useBaseKnightArmor;
    cape.visible = useBaseKnightArmor && !hideBaseCapeForBack;
    earCuffRing.visible = useBaseKnightArmor;

    astralBodyGroup.visible = isAstral;
    astralWingL.visible = isAstral && !hideBaseCapeForBack;
    astralWingR.visible = isAstral && !hideBaseCapeForBack;
    hunterBodyGroup.visible = isHunter;
    mikoBodyGroup.visible = isMiko;
    cosmeticAttachments.setBackAccessory(currentCosmetics.back);

    footLBoots.baseBoot.visible = useBaseKnightArmor;
    footRBoots.baseBoot.visible = useBaseKnightArmor;
    footLBoots.astralBoot.visible = isAstral;
    footRBoots.astralBoot.visible = isAstral;
    footLBoots.hunterBoot.visible = isHunter;
    footRBoots.hunterBoot.visible = isHunter;
    footLBoots.mikoSandal.visible = isMiko;
    footRBoots.mikoSandal.visible = isMiko;
  }

  function applyCloak(cloakId: CloakId): void {
    applySkin(currentSkin, cloakId);
  }

  let weaponRefinementTier = 0;

  function setWeaponRefinementTier(tier: number): void {
    weaponRefinementTier = Number.isFinite(tier) ? Math.max(0, Math.min(3, Math.floor(tier))) : 0;
    heroLight.intensity = 2.4 + weaponRefinementTier * 0.45;
    heroLight.distance = 10.5 + weaponRefinementTier * 1.2;
  }

  function applyCustomCosmetics(loadout: EquippedCosmetics): void {
    currentCosmetics = {
      headgear: loadout.headgear ?? null,
      back: loadout.back ?? null,
      furColor: loadout.furColor ?? null,
      trailStyle: loadout.trailStyle ?? null,
    };
    applySkin(currentSkin, currentCloak);
  }

  applySkin(initialSkin, currentCloak);

  function dispose(): void {
    cosmeticAttachments.dispose();
    scene.remove(root);
    scene.remove(slamRing);
    for (const geo of disposableGeometries) {
      geo.dispose();
    }
    for (const mat of disposableMaterials) {
      mat.dispose();
    }
    for (const tex of disposableTextures) {
      tex.dispose();
    }
  }

  return {
    root,
    bodyPivot,
    headPivot,
    headSocket,
    backSocket,
    earL,
    earR,
    footL,
    footR,
    cape,
    weaponPivot,
    weaponPivotBasePos,
    swordGroup,
    twinBladeR,
    twinBladeL,
    staffGroup,
    scytheGroup,
    bowGroup,
    katanaGroup,
    katanaScabbardGroup,
    rightShoulderLocal,
    rightArmMesh,
    leftHand,
    leftUpperArm,
    leftForearm,
    leftShoulderLocal,
    leftElbowHint,
    lowerGripAnchor,
    bladeBaseAnchor,
    bladeTipAnchor,
    katanaLowerGripAnchor,
    katanaBaseAnchor,
    katanaTipAnchor,
    contactShadow,
    slashPivot,
    slashVfx,
    slashCoreVfx,
    defaultSlashGeo,
    defaultSlashCoreGeo,
    katanaSlashGeo,
    katanaSlashCoreGeo,
    slashMat,
    slashCoreMat,
    slamRing,
    slamRingMat,
    setWeaponVisual,
    applySkin,
    getCurrentSkin: () => currentSkin,
    applyCloak,
    getCurrentCloak: () => currentCloak,
    applyCustomCosmetics,
    getCustomCosmetics: () => ({ ...currentCosmetics }),
    setWeaponRefinementTier,
    updateVisuals,
    dispose,
  };
}
