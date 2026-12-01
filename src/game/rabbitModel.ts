import * as THREE from 'three';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * 將單位長度（沿 Y 軸）的圓柱網格對齊於兩點之間
 */
export function alignLimbCylinder(
  mesh: THREE.Mesh,
  startPos: THREE.Vector3,
  endPos: THREE.Vector3
): void {
  _vec3C.subVectors(endPos, startPos);
  const len = Math.max(0.02, _vec3C.length());
  mesh.position.copy(startPos).addScaledVector(_vec3C, 0.5);
  mesh.scale.y = len;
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
 * 動態生成細緻絨毛質感貼圖（BumpMap + RoughnessMap，保持線性色彩空間）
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
  rCtx.fillStyle = '#e2e2e2';
  rCtx.fillRect(0, 0, size, size);

  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);

  // 細微顆粒噪點打底
  for (let i = 0; i < bImg.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 44;
    const bv = Math.max(0, Math.min(255, 128 + n));
    bImg.data[i] = bv;
    bImg.data[i + 1] = bv;
    bImg.data[i + 2] = bv;

    const rv = Math.max(185, Math.min(255, 224 + (Math.random() - 0.5) * 34));
    rImg.data[i] = rv;
    rImg.data[i + 1] = rv;
    rImg.data[i + 2] = rv;
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // 疊加柔和短絨毛筆觸纖維
  bCtx.lineCap = 'round';
  rCtx.lineCap = 'round';
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 3 + Math.random() * 6;
    const ang = (Math.random() - 0.5) * 0.75 + Math.PI * 0.5;
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    const bright = Math.random() > 0.5 ? 'rgba(215,215,215,0.22)' : 'rgba(65,65,65,0.18)';

    bCtx.strokeStyle = bright;
    bCtx.lineWidth = 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + dx, y + dy);
    bCtx.stroke();

    rCtx.strokeStyle = 'rgba(248,248,248,0.2)';
    rCtx.lineWidth = 1.2;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + dx, y + dy);
    rCtx.stroke();
  }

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
 * 建立帶弧度與下擺展開的多段曲面天鵝絨披風幾何體（樞紐位於頂端領口中心）
 */
function createCurvedCapeGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number
): THREE.BufferGeometry {
  const segW = 12;
  const segH = 10;
  const geo = new THREE.PlaneGeometry(1, height, segW, segH);
  geo.translate(0, -height * 0.5, 0);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i); // -0.5 .. +0.5
    const y = pos.getY(i); // 0 .. -height
    const v = Math.min(1, Math.max(0, -y / height));
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const flare = Math.sin(nx * Math.PI * 1.15);
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.018 * v;
    const archZ = -(1 - Math.abs(flare) * 0.25) * 0.04 - v * v * 0.14 + wave;

    pos.setX(i, nx * width);
    pos.setZ(i, archZ);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立貼合披風底緣的暗金色弧形滾邊
 */
function createCapeTrimGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number
): THREE.BufferGeometry {
  const segW = 12;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= segW; i++) {
    const nx = -0.5 + i / segW;
    const v = 0.96;
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const flare = Math.sin(nx * Math.PI * 1.15);
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.018 * v;
    const archZ = -(1 - Math.abs(flare) * 0.25) * 0.04 - v * v * 0.14 + wave;
    points.push(new THREE.Vector3(nx * width, -height * v, archZ - 0.008));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 20, 0.014, 8, false);
}

/**
 * 建立立體月牙形飾品幾何體（用於月光胸針與耳朵月牙耳環）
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

export type WeaponType = 'greatsword' | 'twinblades';

export interface RabbitModelRefs {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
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
  dispose: () => void;
}

/**
 * 純程式碼建構《月蝕之刃：絨毛騎士》盲盒公仔級 3D 兔子角色、黑暗符文大劍與月光雙刀
 */
export function buildRabbitModel(scene: THREE.Scene): RabbitModelRefs {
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
  // 0. 程序化絨毛紋理與盲盒級 PBR 材質群
  // =========================================================================
  const furTextures = createFurTextures();
  trackTex(furTextures.bumpMap);
  trackTex(furTextures.roughnessMap);

  const furMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf6f7fb,
      roughness: 0.92,
      metalness: 0.0,
      bumpMap: furTextures.bumpMap,
      bumpScale: 0.016,
      roughnessMap: furTextures.roughnessMap,
      sheen: 0.72,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xdbeafe),
    })
  );

  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2a4ba,
      roughness: 0.76,
      metalness: 0.02,
      bumpMap: furTextures.bumpMap,
      bumpScale: 0.008,
    })
  );

  const cloakVelvetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3b1236,
      roughness: 0.84,
      metalness: 0.06,
      sheen: 0.9,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0x9333ea),
      side: THREE.DoubleSide,
    })
  );

  const darkGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc99a3b,
      metalness: 0.88,
      roughness: 0.26,
    })
  );

  const broochGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.3,
      roughness: 0.16,
      metalness: 0.25,
    })
  );

  const eyeIrisMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a1020,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    })
  );

  const eyeCatchlightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
    })
  );

  const eyeMoonRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    })
  );

  const blushMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb8da7,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.42,
      metalness: 0.04,
    })
  );

  const mouthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c2b41,
      roughness: 0.55,
      metalness: 0.05,
    })
  );

  // =========================================================================
  // 1. Q 版圓潤軀幹、蓬鬆絨毛圍脖（Fluffy Ruff）、曲面天鵝絨披風與月光胸針
  // =========================================================================
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.36, 24, 18)), furMat);
  torso.scale.set(0.98, 1.06, 0.9);
  torso.position.y = 0.49;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // 12 顆大小交錯的蓬鬆白毛球圍脖，完美遮蓋頭與身體的接縫
  const ruffGroup = new THREE.Group();
  ruffGroup.position.set(0, 0.78, 0.03);
  bodyPivot.add(ruffGroup);

  const ruffGeo = trackGeo(new THREE.SphereGeometry(0.105, 14, 12));
  const ruffCount = 12;
  for (let i = 0; i < ruffCount; i++) {
    const ang = (i / ruffCount) * Math.PI * 2;
    const isMajor = i % 2 === 0;
    const rad = isMajor ? 0.255 : 0.24;
    const puff = new THREE.Mesh(ruffGeo, furMat);
    const s = isMajor ? 1.08 : 0.88;
    puff.scale.set(s * 1.05, s * 0.88, s);
    puff.position.set(Math.sin(ang) * rad, isMajor ? 0.01 : -0.012, Math.cos(ang) * rad);
    puff.castShadow = true;
    puff.receiveShadow = true;
    ruffGroup.add(puff);
  }

  // 深紫紅天鵝絨立領與胸前月光胸針
  const collar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.28, 0.39, 0.16, 18, 1, true)),
    cloakVelvetMat
  );
  collar.position.set(0, 0.71, -0.01);
  collar.castShadow = true;
  bodyPivot.add(collar);

  const broochGroup = new THREE.Group();
  broochGroup.position.set(0, 0.71, 0.335);
  bodyPivot.add(broochGroup);

  const broochBezel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.052, 0.011, 8, 18)),
    darkGoldMat
  );
  broochGroup.add(broochBezel);

  const broochGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.038, 0)), broochGlowMat);
  broochGem.scale.set(0.85, 1.1, 0.55);
  broochGroup.add(broochGem);

  const broochMoon = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.044, 0.012)),
    darkGoldMat
  );
  broochMoon.position.set(-0.005, 0, 0.012);
  broochGroup.add(broochMoon);

  // 多層次曲面深紫紅天鵝絨披風 + 暗金色符文滾邊（保持 cape 為 THREE.Mesh 以相容 player.ts）
  const cape = new THREE.Mesh(
    trackGeo(createCurvedCapeGeometry(0.42, 0.68, 0.54)),
    cloakVelvetMat
  );
  cape.position.set(0, 0.73, -0.26);
  cape.rotation.x = 0.24;
  cape.castShadow = true;
  bodyPivot.add(cape);

  const capeTrim = new THREE.Mesh(
    trackGeo(createCapeTrimGeometry(0.42, 0.68, 0.54)),
    darkGoldMat
  );
  cape.add(capeTrim);

  const capeRuneSigil = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.065, 0.01)),
    darkGoldMat
  );
  capeRuneSigil.position.set(0, -0.34, -0.145);
  capeRuneSigil.rotation.y = Math.PI;
  cape.add(capeRuneSigil);

  // 2. 蓬鬆小圓尾
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.145, 16, 12)), furMat);
  tail.position.set(0, 0.34, -0.37);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 3. 可愛圓潤雙腳（面向 +Z 時，左腳為 +X、右腳為 -X）
  const footGeo = trackGeo(new THREE.SphereGeometry(0.118, 14, 10));
  const footPadGeo = trackGeo(new THREE.SphereGeometry(0.045, 10, 8));

  const footL = new THREE.Mesh(footGeo, furMat);
  footL.scale.set(0.9, 0.62, 1.32);
  footL.position.set(0.2, 0.07, 0.1);
  footL.castShadow = true;
  const footLPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footLPad.scale.set(1, 0.45, 0.9);
  footLPad.position.set(0, -0.02, 0.06);
  footL.add(footLPad);
  bodyPivot.add(footL);

  const footR = new THREE.Mesh(footGeo, furMat);
  footR.scale.set(0.9, 0.62, 1.32);
  footR.position.set(-0.2, 0.07, 0.1);
  footR.castShadow = true;
  const footRPad = new THREE.Mesh(footPadGeo, innerEarMat);
  footRPad.scale.set(1, 0.45, 0.9);
  footRPad.position.set(0, -0.02, 0.06);
  footR.add(footRPad);
  bodyPivot.add(footR);

  // =========================================================================
  // 4. Q 版盲盒公仔頭部（1:1.2 頭身比、軟萌梨形臉頰、呆毛、水汪汪大眼、腮紅、ω 兔嘴）
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.03, 0.05);
  bodyPivot.add(headPivot);

  // 頭部主體（上窄下寬基礎頭殼）
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.35, 24, 20)), furMat);
  head.scale.set(1.03, 0.94, 0.96);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // 兩側微鼓軟萌臉頰球體（塑造可愛梨形臉輪廓）
  const cheekGeo = trackGeo(new THREE.SphereGeometry(0.185, 18, 14));
  const cheekL = new THREE.Mesh(cheekGeo, furMat);
  cheekL.scale.set(1.12, 0.86, 0.94);
  cheekL.position.set(0.185, -0.095, 0.145);
  cheekL.castShadow = true;
  headPivot.add(cheekL);

  const cheekR = new THREE.Mesh(cheekGeo, furMat);
  cheekR.scale.set(1.12, 0.86, 0.94);
  cheekR.position.set(-0.185, -0.095, 0.145);
  cheekR.castShadow = true;
  headPivot.add(cheekR);

  // 圓潤吻部（低位置貼合臉頰）
  const muzzle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 14, 12)), furMat);
  muzzle.scale.set(1.26, 0.82, 0.78);
  muzzle.position.set(0, -0.095, 0.275);
  headPivot.add(muzzle);

  // 頭頂呆毛（兩耳之間的俏皮絨毛簇）
  const tuftGroup = new THREE.Group();
  tuftGroup.position.set(0, 0.315, 0.05);
  headPivot.add(tuftGroup);

  const mainTuft = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.048, 0.145, 10)), furMat);
  mainTuft.position.set(0, 0.06, 0.01);
  mainTuft.rotation.set(0.28, 0, -0.18);
  mainTuft.castShadow = true;
  tuftGroup.add(mainTuft);

  const sideTuft = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.036, 0.105, 10)), furMat);
  sideTuft.position.set(-0.028, 0.042, -0.01);
  sideTuft.rotation.set(0.18, 0, 0.34);
  sideTuft.castShadow = true;
  tuftGroup.add(sideTuft);

  // 粉嫩小巧兔鼻
  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.034, 12, 10)), noseMat);
  nose.scale.set(1.2, 0.82, 0.85);
  nose.position.set(0, -0.058, 0.358);
  headPivot.add(nose);

  // 立體「ω」形微笑兔嘴（兩側細圓環向下彎曲接合於鼻下）
  const smileArcGeo = trackGeo(new THREE.TorusGeometry(0.025, 0.0075, 8, 16, Math.PI * 1.05));
  const smileL = new THREE.Mesh(smileArcGeo, mouthMat);
  smileL.position.set(0.024, -0.095, 0.344);
  smileL.rotation.set(-0.18, 0.12, Math.PI * 0.98);
  headPivot.add(smileL);

  const smileR = new THREE.Mesh(smileArcGeo, mouthMat);
  smileR.position.set(-0.024, -0.095, 0.344);
  smileR.rotation.set(-0.18, -0.12, Math.PI * 0.98);
  headPivot.add(smileR);

  // 水汪汪高光複合大眼（低眼位、深色亮面大瞳孔 + 右上高光點 + 下半圈青藍月光光暈）
  const irisGeo = trackGeo(new THREE.SphereGeometry(0.064, 16, 14));
  const mainHighlightGeo = trackGeo(new THREE.SphereGeometry(0.017, 10, 8));
  const subHighlightGeo = trackGeo(new THREE.SphereGeometry(0.0085, 8, 8));
  const eyeRimGeo = trackGeo(new THREE.TorusGeometry(0.048, 0.0075, 8, 18, Math.PI * 0.85));

  function makeWateryEye(side: number): THREE.Group {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.145, -0.036, 0.305);
    eyeGrp.rotation.set(0.06, side * 0.24, 0);

    const iris = new THREE.Mesh(irisGeo, eyeIrisMat);
    iris.scale.set(0.92, 1.14, 0.56);
    eyeGrp.add(iris);

    // 右上方純白高光點（左右眼保持同側上光源方向，公仔眼神更自然）
    const hiMain = new THREE.Mesh(mainHighlightGeo, eyeCatchlightMat);
    hiMain.position.set(-0.018, 0.03, 0.032);
    eyeGrp.add(hiMain);

    const hiSub = new THREE.Mesh(subHighlightGeo, eyeCatchlightMat);
    hiSub.position.set(0.018, -0.026, 0.03);
    eyeGrp.add(hiSub);

    // 下半圈微弱青藍月光虹膜光暈
    const moonRim = new THREE.Mesh(eyeRimGeo, eyeMoonRimMat);
    moonRim.position.set(0, -0.008, 0.018);
    moonRim.rotation.z = Math.PI * 1.075;
    eyeGrp.add(moonRim);

    headPivot.add(eyeGrp);
    return eyeGrp;
  }

  makeWateryEye(1);
  makeWateryEye(-1);

  // 眼下兩片橢圓形粉嫩腮紅（Blush）
  const blushGeo = trackGeo(new THREE.SphereGeometry(0.05, 14, 10));
  const blushL = new THREE.Mesh(blushGeo, blushMat);
  blushL.scale.set(1.36, 0.66, 0.26);
  blushL.position.set(0.215, -0.105, 0.292);
  blushL.rotation.set(0.08, 0.44, -0.08);
  headPivot.add(blushL);

  const blushR = new THREE.Mesh(blushGeo, blushMat);
  blushR.scale.set(1.36, 0.66, 0.26);
  blushR.position.set(-0.215, -0.105, 0.292);
  blushR.rotation.set(0.08, -0.44, 0.08);
  headPivot.add(blushR);

  // =========================================================================
  // 5. 兩隻生動長耳朵（左耳直立、右耳微前傾折耳 + 暗金色月牙耳環，保留 earL/earR 樞紐）
  // =========================================================================
  const earStraightGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.086, 0.52, 14));
  const earInnerStraightGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.05, 0.4, 10));
  const earTipGeo = trackGeo(new THREE.SphereGeometry(0.056, 12, 10));

  const earLowerGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.086, 0.3, 14));
  const earLowerInnerGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.05, 0.24, 10));
  const earFoldGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.068, 0.25, 14));
  const earFoldInnerGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.038, 0.19, 10));
  const earJointGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));

  // 左耳：直立靈動
  const earL = new THREE.Group();
  earL.position.set(0.155, 0.26, -0.02);
  const earLOuter = new THREE.Mesh(earStraightGeo, furMat);
  earLOuter.position.y = 0.26;
  earLOuter.scale.set(1, 1, 0.68);
  earLOuter.castShadow = true;
  earL.add(earLOuter);

  const earLTip = new THREE.Mesh(earTipGeo, furMat);
  earLTip.position.y = 0.52;
  earLTip.scale.set(1, 1.05, 0.68);
  earL.add(earLTip);

  const earLInner = new THREE.Mesh(earInnerStraightGeo, innerEarMat);
  earLInner.position.set(0, 0.25, 0.026);
  earLInner.scale.set(1, 1, 0.45);
  earL.add(earLInner);

  earL.rotation.z = -0.14;
  earL.rotation.x = -0.08;
  headPivot.add(earL);

  // 右耳：微微前傾折耳 + 暗金色月牙耳環（Ear Cuff）
  const earR = new THREE.Group();
  earR.position.set(-0.155, 0.26, -0.02);

  const earRLower = new THREE.Mesh(earLowerGeo, furMat);
  earRLower.position.y = 0.15;
  earRLower.scale.set(1, 1, 0.68);
  earRLower.castShadow = true;
  earR.add(earRLower);

  const earRLowerInner = new THREE.Mesh(earLowerInnerGeo, innerEarMat);
  earRLowerInner.position.set(0, 0.15, 0.026);
  earRLowerInner.scale.set(1, 1, 0.45);
  earR.add(earRLowerInner);

  // 折耳上段彎曲關節
  const earRFoldPivot = new THREE.Group();
  earRFoldPivot.position.set(0, 0.3, 0);
  earRFoldPivot.rotation.set(0.46, 0, -0.12);
  earR.add(earRFoldPivot);

  const earRJoint = new THREE.Mesh(earJointGeo, furMat);
  earRJoint.scale.set(1, 0.9, 0.68);
  earRFoldPivot.add(earRJoint);

  const earRUpper = new THREE.Mesh(earFoldGeo, furMat);
  earRUpper.position.y = 0.125;
  earRUpper.scale.set(1, 1, 0.68);
  earRUpper.castShadow = true;
  earRFoldPivot.add(earRUpper);

  const earRUpperInner = new THREE.Mesh(earFoldInnerGeo, innerEarMat);
  earRUpperInner.position.set(0, 0.115, 0.024);
  earRUpperInner.scale.set(1, 1, 0.45);
  earRFoldPivot.add(earRUpperInner);

  const earRTip = new THREE.Mesh(earTipGeo, furMat);
  earRTip.position.y = 0.25;
  earRTip.scale.set(0.86, 0.95, 0.62);
  earRFoldPivot.add(earRTip);

  // 暗金色月牙耳環（套在右耳中段外側）
  const earCuffGroup = new THREE.Group();
  earCuffGroup.position.set(0, 0.22, 0);
  earR.add(earCuffGroup);

  const earCuffRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.073, 0.011, 8, 20)),
    darkGoldMat
  );
  earCuffRing.rotation.x = Math.PI * 0.5;
  earCuffRing.scale.set(1.06, 0.78, 1);
  earCuffGroup.add(earCuffRing);

  const earMoonCharm = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.042, 0.01)),
    darkGoldMat
  );
  earMoonCharm.position.set(-0.088, -0.028, 0.01);
  earMoonCharm.rotation.set(0, -0.35, 0.18);
  earCuffGroup.add(earMoonCharm);

  const earGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.015, 0)), broochGlowMat);
  earGem.position.set(-0.086, -0.026, 0.022);
  earCuffGroup.add(earGem);

  earR.rotation.z = 0.14;
  earR.rotation.x = -0.08;
  headPivot.add(earR);

  // =========================================================================
  // 6. 真實握劍結構：右前方 weaponPivot + (0,0,0) 共置 rightHand 與 swordGroup
  // =========================================================================
  const weaponPivotBasePos = new THREE.Vector3(-0.34, 0.68, 0.40);
  const weaponPivot = new THREE.Group();
  weaponPivot.position.copy(weaponPivotBasePos);
  weaponPivot.rotation.order = 'YXZ';
  bodyPivot.add(weaponPivot);

  // 右手白色圓球：局部座標 (0, 0, 0) 精準位於 weaponPivot 原點
  const rightHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 14, 12)), furMat);
  rightHand.position.set(0, 0, 0);
  rightHand.castShadow = true;
  weaponPivot.add(rightHand);

  // 右手臂（連接身體右肩至 weaponPivot 內的右手中心）
  const armUnitGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.068, 1, 10));
  const rightShoulderLocal = new THREE.Vector3(-0.3, 0.68, 0.1);
  const rightArmMesh = new THREE.Mesh(armUnitGeo, furMat);
  rightArmMesh.castShadow = true;
  alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);
  bodyPivot.add(rightArmMesh);

  // 黑暗符文大劍：與 rightHand 共同放入 weaponPivot 且局部座標為 (0, 0, 0)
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

  // 劍柄尾端（Pommel）：僅往下延伸至 y = -0.25，不刺穿身體
  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.046, 0)), darkMetalMat);
  pommel.scale.set(1.05, 1.0, 0.9);
  pommel.position.set(0, -0.204, 0);
  swordGroup.add(pommel);

  // 劍柄（Hilt）：涵蓋 y = -0.17 至 +0.16，中心精準通過 (0, 0, 0)
  const hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.035, 0.33, 10)),
    hiltLeatherMat
  );
  hilt.position.set(0, -0.005, 0);
  swordGroup.add(hilt);

  // 供左手共握的劍柄下方世界座標錨點 (y = -0.1)
  const lowerGripAnchor = new THREE.Object3D();
  lowerGripAnchor.position.set(0, -0.1, 0);
  swordGroup.add(lowerGripAnchor);

  // 劍鍔／護手（Guard）：位於 y = +0.18
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 0.09)), darkMetalMat);
  guard.position.set(0, 0.18, 0);
  guard.castShadow = true;
  swordGroup.add(guard);

  // 一體成形大劍劍刃與劍尖（從 y = +0.2 連續延伸至 y = +1.6，絕無分離零件）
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

  // 劍脊青藍發光符文槽（完全嵌於 y = +0.28 ~ +1.24 劍身內）
  const runeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.96, 0.048)), bladeRuneMat);
  runeStrip.position.set(0, 0.76, 0);
  swordGroup.add(runeStrip);

  // 劍刃世界判定點（根部 y = +0.2 與劍尖 y = +1.6）
  const bladeBaseAnchor = new THREE.Object3D();
  bladeBaseAnchor.position.set(0, 0.2, 0);
  swordGroup.add(bladeBaseAnchor);

  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0, 1.6, 0);
  swordGroup.add(bladeTipAnchor);

  // =========================================================================
  // 7. 左手白色圓球與雙節手臂（精準貼合 swordGroup y = -0.1 形成雙手握持）
  // =========================================================================
  const leftHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.086, 14, 12)), furMat);
  leftHand.position.set(-0.32, 0.67, 0.41);
  leftHand.castShadow = true;
  bodyPivot.add(leftHand);

  const leftUpperArm = new THREE.Mesh(armUnitGeo, furMat);
  leftUpperArm.castShadow = true;
  bodyPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(armUnitGeo, furMat);
  leftForearm.castShadow = true;
  bodyPivot.add(leftForearm);

  const leftShoulderLocal = new THREE.Vector3(0.3, 0.68, 0.14);
  const leftElbowHint = new THREE.Vector3(0.34, 0.56, 0.42);

  // =========================================================================
  // 7.5 第二武器：月光雙刀（Twinblades）— 長度約 0.85，預設隱藏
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

  // 深色金屬翼狀護手幾何體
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

  // 短刃深色金屬刀脊（帶弧度尖銳菱形輪廓，總長至 y = +0.85）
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

  // 青藍色發光刃緣（包覆外側弧度至菱形刀尖 y = +0.85）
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

  // 右手短刃綁定在 weaponPivot (0,0,0)；左手短刃綁定在 leftHand (0,0,0)
  const twinBladeR = createTwinBlade(false);
  weaponPivot.add(twinBladeR);

  const twinBladeL = createTwinBlade(true);
  leftHand.add(twinBladeL);

  function setWeaponVisual(weapon: WeaponType): void {
    const isTwin = weapon === 'twinblades';
    swordGroup.visible = !isTwin;
    twinBladeR.visible = isTwin;
    twinBladeL.visible = isTwin;
  }

  // =========================================================================
  // 8. 跟隨點光源、接觸陰影、半月形青藍劍氣殘影與重劈衝擊環
  // =========================================================================
  const heroLight = new THREE.PointLight(0x5eead4, 2.5, 10.5, 1.7);
  heroLight.position.set(0, 1.4, 0.35);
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
    trackGeo(new THREE.CircleGeometry(0.48, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const slashPivot = new THREE.Group();
  slashPivot.position.set(0, 0.72, 0.24);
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
    dispose,
  };
}
