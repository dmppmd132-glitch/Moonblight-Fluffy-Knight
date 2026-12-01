import * as THREE from 'three';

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
    // 中央向後凸出包覆上背，避免穿入軀幹與尾巴
    const wrapArc = -Math.cos(nx * Math.PI) * 0.052;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.011 * v;
    const archZ = wrapArc - 0.022 - v * 0.1 - v * v * 0.065 + wave;

    pos.setX(i, nx * width);
    pos.setZ(i, archZ);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立貼合短披風底緣的暗金色圓滑滾邊
 */
function createCapeTrimGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number
): THREE.BufferGeometry {
  const segW = 14;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segW; i++) {
    const nx = -0.5 + i / segW;
    const v = 0.97;
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const wrapArc = -Math.cos(nx * Math.PI) * 0.052;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.011 * v;
    const archZ = wrapArc - 0.022 - v * 0.1 - v * v * 0.065 + wave;
    points.push(new THREE.Vector3(nx * width, -height * v, archZ - 0.006));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 24, 0.012, 8, false);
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
 * 建立腰間迷你金屬護裙甲片（Tasset）幾何體
 */
function createTassetPlateGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.072, 0.01);
  shape.lineTo(0.072, 0.01);
  shape.lineTo(0.095, -0.11);
  shape.lineTo(0.0, -0.145);
  shape.lineTo(-0.095, -0.11);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.009);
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

export type WeaponType = 'greatsword' | 'twinblades';

export type SkinId = 'moonlight_knight' | 'shadow_assassin';

export interface SkinConfig {
  id: SkinId;
  name: string;
  furColor: number;
  innerEarColor: number;
  eyeColor: number;
  eyeEmissive: number;
  cloakColor: number;
  trimColor: number;
  armorColor: number;
  headgear: 'valkyrie_circlet' | 'crusader_helm';
}

export const SKIN_CONFIGS: Record<SkinId, SkinConfig> = {
  moonlight_knight: {
    id: 'moonlight_knight',
    name: '月光騎士',
    furColor: 0xe8eaf0,
    innerEarColor: 0xf4aec2,
    eyeColor: 0x090b10,
    eyeEmissive: 0x000000,
    cloakColor: 0x451238,
    trimColor: 0xcf9e3e,
    armorColor: 0x566070,
    headgear: 'valkyrie_circlet',
  },
  shadow_assassin: {
    id: 'shadow_assassin',
    name: '暗影黑兔',
    furColor: 0x1c1e26,
    innerEarColor: 0x4c1d24,
    eyeColor: 0xef4444,
    eyeEmissive: 0xdc2626,
    cloakColor: 0x0f1117,
    trimColor: 0xfacc15,
    armorColor: 0x262936,
    headgear: 'crusader_helm',
  },
};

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
  contactShadow: THREE.Mesh;
  slashPivot: THREE.Group;
  slashVfx: THREE.Mesh;
  slashMat: THREE.MeshBasicMaterial;
  slashCoreMat: THREE.MeshBasicMaterial;
  slamRing: THREE.Mesh;
  slamRingMat: THREE.MeshBasicMaterial;
  setWeaponVisual: (weapon: WeaponType) => void;
  applySkin: (skinId: SkinId) => void;
  getCurrentSkin: () => SkinId;
  updateVisuals: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * 純程式碼建構《月蝕之刃：絨毛騎士》黑暗奇幻 Q 版戰損騎士兔子角色、黑暗符文大劍、月光雙刀與可切換造型系統
 */
export function buildRabbitModel(
  scene: THREE.Scene,
  initialSkin: SkinId = 'moonlight_knight'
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
      roughness: 0.9,
      metalness: 0.0,
      bumpMap: furTextures.bumpMap,
      bumpScale: 0.0085,
      roughnessMap: furTextures.roughnessMap,
      sheen: 0.72,
      sheenRoughness: 0.84,
      sheenColor: new THREE.Color(0xcffafe),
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
      roughness: 0.85,
      metalness: 0.0,
    })
  );

  // 戰損迷你騎士半盔材質（霧面鍛造鐵灰：金屬度 0.88、粗糙度 0.42）
  const knightHelmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424e,
      metalness: 0.88,
      roughness: 0.42,
      bumpMap: metalBumpTex,
      bumpScale: 0.009,
      side: THREE.DoubleSide,
    })
  );

  // 暗銀色騎士胸甲、護頸甲與腰間護裙材質
  const knightSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x566070,
      metalness: 0.86,
      roughness: 0.32,
      bumpMap: metalBumpTex,
      bumpScale: 0.006,
      side: THREE.DoubleSide,
    })
  );

  const cloakVelvetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x451238,
      roughness: 0.82,
      metalness: 0.05,
      sheen: 0.9,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xa855f7),
      side: THREE.DoubleSide,
    })
  );

  const darkGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcf9e3e,
      metalness: 0.88,
      roughness: 0.24,
    })
  );

  // 款式 A：女武神白銀頭冠與珍珠白羽翼材質
  const valkyrieSilverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9e2ec,
      metalness: 0.88,
      roughness: 0.2,
      side: THREE.DoubleSide,
    })
  );

  const valkyrieWingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fb,
      roughness: 0.38,
      metalness: 0.14,
      clearcoat: 0.36,
      clearcoatRoughness: 0.28,
      sheen: 0.55,
      sheenColor: new THREE.Color(0xe0f2fe),
    })
  );

  const valkyrieGemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.35,
      roughness: 0.14,
      metalness: 0.16,
    })
  );

  // 款式 B：暗金十字 Low-Poly 稜角鍛鐵與古暗金材質
  const crusaderIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x323947,
      metalness: 0.72,
      roughness: 0.42,
      flatShading: true,
      side: THREE.DoubleSide,
    })
  );

  const crusaderGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc89b3c,
      metalness: 0.85,
      roughness: 0.26,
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

  // 兩側迷你圓弧肩甲（Pauldrons），強化小騎士輪廓又不阻擋手臂與頭部
  const pauldronGeo = trackGeo(
    new THREE.SphereGeometry(0.092, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)
  );
  const pauldronTrimGeo = trackGeo(new THREE.TorusGeometry(0.089, 0.009, 8, 20));

  const pauldronL = new THREE.Group();
  pauldronL.position.set(0.25, 0.55, 0.06);
  pauldronL.rotation.set(0.08, 0, -0.58);
  const pauldronLPlate = new THREE.Mesh(pauldronGeo, knightSilverMat);
  pauldronLPlate.scale.set(1.05, 0.85, 1.12);
  pauldronLPlate.castShadow = true;
  pauldronL.add(pauldronLPlate);
  const pauldronLTrim = new THREE.Mesh(pauldronTrimGeo, darkGoldMat);
  pauldronLTrim.rotation.x = Math.PI * 0.5;
  pauldronLTrim.scale.set(1.05, 1.12, 1);
  pauldronL.add(pauldronLTrim);
  bodyPivot.add(pauldronL);

  const pauldronR = new THREE.Group();
  pauldronR.position.set(-0.25, 0.55, 0.06);
  pauldronR.rotation.set(0.08, 0, 0.58);
  const pauldronRPlate = new THREE.Mesh(pauldronGeo, knightSilverMat);
  pauldronRPlate.scale.set(1.05, 0.85, 1.12);
  pauldronRPlate.castShadow = true;
  pauldronR.add(pauldronRPlate);
  const pauldronRTrim = new THREE.Mesh(pauldronTrimGeo, darkGoldMat);
  pauldronRTrim.rotation.x = Math.PI * 0.5;
  pauldronRTrim.scale.set(1.05, 1.12, 1);
  pauldronR.add(pauldronRTrim);
  bodyPivot.add(pauldronR);

  // 圓肚子中間的深棕色皮革騎士腰帶 + 金色小方扣 + 兩片微外張的迷你金屬護裙（Tassets）
  const beltGroup = new THREE.Group();
  beltGroup.position.set(0, 0.335, 0);
  bodyPivot.add(beltGroup);

  const beltStrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.28, 0.025, 12, 36)),
    leatherBeltMat
  );
  beltStrap.rotation.x = Math.PI * 0.5;
  beltStrap.scale.set(1.06, 0.92, 1.32);
  beltStrap.castShadow = true;
  beltGroup.add(beltStrap);

  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(0, 0, 0.274);
  beltGroup.add(buckleGroup);

  const buckleBarGeoV = trackGeo(new THREE.BoxGeometry(0.016, 0.072, 0.022));
  const buckleBarGeoH = trackGeo(new THREE.BoxGeometry(0.082, 0.016, 0.022));
  const buckleBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.048, 0.012)),
    leatherBeltMat
  );
  buckleGroup.add(buckleBack);

  const buckleTop = new THREE.Mesh(buckleBarGeoH, darkGoldMat);
  buckleTop.position.y = 0.028;
  buckleGroup.add(buckleTop);

  const buckleBottom = new THREE.Mesh(buckleBarGeoH, darkGoldMat);
  buckleBottom.position.y = -0.028;
  buckleGroup.add(buckleBottom);

  const buckleLeft = new THREE.Mesh(buckleBarGeoV, darkGoldMat);
  buckleLeft.position.x = -0.033;
  buckleGroup.add(buckleLeft);

  const buckleRight = new THREE.Mesh(buckleBarGeoV, darkGoldMat);
  buckleRight.position.x = 0.033;
  buckleGroup.add(buckleRight);

  const bucklePin = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.034, 0.01, 0.024)),
    darkGoldMat
  );
  bucklePin.position.set(0.012, 0, 0.002);
  buckleGroup.add(bucklePin);

  // 腰帶兩側微向外張的迷你金屬護裙（Tassets）
  const tassetPlateGeo = trackGeo(createTassetPlateGeometry());
  const tassetTrimGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.014, 0.024));
  const tassetRivetGeo = trackGeo(new THREE.SphereGeometry(0.01, 8, 8));

  function makeHipTasset(side: number): THREE.Group {
    const tasset = new THREE.Group();
    tasset.position.set(side * 0.282, -0.015, 0.03);
    tasset.rotation.set(0.08, side * Math.PI * 0.44, side * 0.36);

    const plate = new THREE.Mesh(tassetPlateGeo, knightSilverMat);
    plate.castShadow = true;
    tasset.add(plate);

    const upperTrim = new THREE.Mesh(tassetTrimGeo, darkGoldMat);
    upperTrim.position.set(0, 0.006, 0.002);
    tasset.add(upperTrim);

    const centerRivet = new THREE.Mesh(tassetRivetGeo, darkGoldMat);
    centerRivet.position.set(0, -0.068, 0.014);
    tasset.add(centerRivet);

    beltGroup.add(tasset);
    return tasset;
  }

  makeHipTasset(1);
  makeHipTasset(-1);

  // 預留上背部配件插槽（backSocket）：掛載短版騎士肩披風與肩部領帶
  const backSocket = new THREE.Group();
  bodyPivot.add(backSocket);

  const cloakShoulderWrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.222, 0.024, 12, 28)),
    cloakVelvetMat
  );
  cloakShoulderWrap.rotation.x = Math.PI * 0.52;
  cloakShoulderWrap.position.set(0, 0.57, -0.015);
  cloakShoulderWrap.scale.set(1.02, 0.94, 0.8);
  cloakShoulderWrap.castShadow = true;
  backSocket.add(cloakShoulderWrap);

  const cape = new THREE.Mesh(
    trackGeo(createCurvedCapeGeometry(0.35, 0.52, 0.22)),
    cloakVelvetMat
  );
  cape.position.set(0, 0.585, -0.205);
  cape.rotation.x = 0.32;
  cape.castShadow = true;
  backSocket.add(cape);

  const capeTrim = new THREE.Mesh(
    trackGeo(createCapeTrimGeometry(0.35, 0.52, 0.22)),
    darkGoldMat
  );
  cape.add(capeTrim);

  const capeRuneSigil = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.045, 0.008)),
    darkGoldMat
  );
  capeRuneSigil.position.set(0, -0.135, -0.148);
  capeRuneSigil.rotation.y = Math.PI;
  cape.add(capeRuneSigil);

  // 2. 圓滾滾小尾巴
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 16, 14)), furMat);
  tail.position.set(0, 0.24, -0.28);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 3. 圓潤短萌雙腳 + 小鐵靴護趾
  const footGeo = trackGeo(new THREE.SphereGeometry(0.105, 16, 12));
  const footPadGeo = trackGeo(new THREE.SphereGeometry(0.04, 10, 8));

  const footL = new THREE.Mesh(footGeo, furMat);
  footL.scale.set(0.92, 0.62, 1.32);
  footL.position.set(0.165, 0.062, 0.085);
  footL.castShadow = true;
  const footLPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footLPad.scale.set(1, 0.42, 0.9);
  footLPad.position.set(0, -0.022, 0.055);
  footL.add(footLPad);
  bodyPivot.add(footL);

  const footR = new THREE.Mesh(footGeo, furMat);
  footR.scale.set(0.92, 0.62, 1.32);
  footR.position.set(-0.165, 0.062, 0.085);
  footR.castShadow = true;
  const footRPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footRPad.scale.set(1, 0.42, 0.9);
  footRPad.position.set(0, -0.022, 0.055);
  footR.add(footRPad);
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

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      metalness: 0.9,
      roughness: 0.26,
    })
  );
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
      roughness: 0.2,
    })
  );
  const bladeRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.35,
      roughness: 0.2,
      metalness: 0.1,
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
  // 7.8 武器漂浮月光符文粒子（大劍 8 顆 / 雙刀左右共 8 顆青藍色發光光點）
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

  const swordMotes = createRuneMoteField(8, 0.28, 1.48, 0.13, 0.22, swordRuneMat);
  swordGroup.add(swordMotes.points);

  const twinRMotes = createRuneMoteField(4, 0.18, 0.78, 0.085, 0.145, twinRuneMat);
  twinBladeR.add(twinRMotes.points);

  const twinLMotes = createRuneMoteField(4, 0.18, 0.78, 0.085, 0.145, twinRuneMat);
  twinBladeL.add(twinLMotes.points);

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
    } else {
      updateMoteField(twinRMotes, elapsed);
      updateMoteField(twinLMotes, elapsed + 1.4);
      twinRuneMat.opacity = 0.76 + Math.sin(elapsed * 5.0) * 0.2;
    }
    moonCoreGlowMat.emissiveIntensity = 2.15 + Math.sin(elapsed * 2.8) * 0.35;
    valkyrieGemMat.emissiveIntensity = 2.15 + Math.sin(elapsed * 2.8) * 0.35;
  }

  function setWeaponVisual(weapon: WeaponType): void {
    const isTwin = weapon === 'twinblades';
    swordGroup.visible = !isTwin;
    twinBladeR.visible = isTwin;
    twinBladeL.visible = isTwin;
  }

  // =========================================================================
  // 8. 跟隨點光源、接觸陰影、半月形青藍劍氣殘影與重劈衝擊環
  // =========================================================================
  const heroLight = new THREE.PointLight(0x5eead4, 2.4, 10.5, 1.7);
  heroLight.position.set(0, 1.35, 0.35);
  root.add(heroLight);

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x020409,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.46, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const slashPivot = new THREE.Group();
  slashPivot.position.set(0, 0.64, 0.24);
  root.add(slashPivot);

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
  const slashVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(0.95, 2.25, Math.PI * 0.95, 28)),
    slashMat
  );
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
  const slashCoreVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(1.65, 2.22, Math.PI * 0.85, 24)),
    slashCoreMat
  );
  slashVfx.add(slashCoreVfx);

  const slamRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slamRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.45, 0.78, 32)),
    slamRingMat
  );
  slamRing.rotation.x = -Math.PI / 2;
  slamRing.position.y = 0.04;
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

  let currentSkin: SkinId = initialSkin;

  function applySkin(skinId: SkinId): void {
    const cfg = SKIN_CONFIGS[skinId];
    currentSkin = cfg.id;

    furMat.color.setHex(cfg.furColor);
    innerEarMat.color.setHex(cfg.innerEarColor);

    beanEyeMat.color.setHex(cfg.eyeColor);
    beanEyeMat.emissive.setHex(cfg.eyeEmissive);
    beanEyeMat.emissiveIntensity = cfg.eyeEmissive === 0 ? 0.0 : 1.9;

    cloakVelvetMat.color.setHex(cfg.cloakColor);
    darkGoldMat.color.setHex(cfg.trimColor);
    knightSilverMat.color.setHex(cfg.armorColor);
    knightHelmMat.color.setHex(cfg.armorColor).multiplyScalar(0.72);

    const isShadow = cfg.id === 'shadow_assassin';
    furMat.sheenColor.setHex(isShadow ? 0x6b21a8 : 0xcffafe);
    furRimColorUniform.value.setRGB(
      isShadow ? 0.68 : 0.56,
      isShadow ? 0.34 : 0.86,
      isShadow ? 0.96 : 1.0
    );
    cloakVelvetMat.sheenColor.setHex(isShadow ? 0xfacc15 : 0xa855f7);
    blushMat.color.setHex(isShadow ? 0x881337 : 0xf89fb7);
    noseMat.color.setHex(isShadow ? 0xbe123c : 0xf472b6);
    leatherBeltMat.color.setHex(isShadow ? 0x1c1715 : 0x472a1c);
    moonCoreGlowMat.color.setHex(isShadow ? 0xfca5a5 : 0x7dd3fc);
    moonCoreGlowMat.emissive.setHex(isShadow ? 0xef4444 : 0x0ea5e9);

    const useValkyrie = cfg.headgear === 'valkyrie_circlet';
    valkyrieCircletGroup.visible = useValkyrie;
    crusaderHelmGroup.visible = !useValkyrie;
  }

  applySkin(initialSkin);

  function dispose(): void {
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
    contactShadow,
    slashPivot,
    slashVfx,
    slashMat,
    slashCoreMat,
    slamRing,
    slamRingMat,
    setWeaponVisual,
    applySkin,
    getCurrentSkin: () => currentSkin,
    updateVisuals,
    dispose,
  };
}
