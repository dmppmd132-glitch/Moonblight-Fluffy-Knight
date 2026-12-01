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
    // 讓兩端圓弧球心精準落在關節起終點，形成無接縫的圓潤關節過渡
    const jointOverlap = (mesh.userData.capsuleJointOverlap as number | undefined) ?? 0.09;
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
    const n = (Math.random() - 0.5) * 22;
    const bv = Math.max(0, Math.min(255, 128 + n));
    bImg.data[i] = bv;
    bImg.data[i + 1] = bv;
    bImg.data[i + 2] = bv;

    const rv = Math.max(198, Math.min(248, 224 + (Math.random() - 0.5) * 22));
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
 * 建立帶弧度與下擺展開的深紫紅天鵝絨小斗篷幾何體（樞紐位於領口上緣）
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
    const nx = pos.getX(i); // -0.5 .. +0.5
    const y = pos.getY(i); // 0 .. -height
    const v = Math.min(1, Math.max(0, -y / height));
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.86));
    const wrapArc = Math.cos(nx * Math.PI) * 0.045;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.012 * v;
    const archZ = wrapArc - 0.045 - v * v * 0.11 + wave;

    pos.setX(i, nx * width);
    pos.setZ(i, archZ);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立貼合斗篷底緣的暗金色圓滑滾邊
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
    const width = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.86));
    const wrapArc = Math.cos(nx * Math.PI) * 0.045;
    const wave = Math.cos(nx * Math.PI * 3.0) * 0.012 * v;
    const archZ = wrapArc - 0.045 - v * v * 0.11 + wave;
    points.push(new THREE.Vector3(nx * width, -height * v, archZ - 0.006));
  }
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(curve, 24, 0.013, 8, false);
}

/**
 * 建立立體月牙形飾品幾何體（用於胸前月光胸針與斗篷徽記）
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
 * 純程式碼建構《月蝕之刃：絨毛騎士》Q 版療癒公仔風格 3D 兔子角色、黑暗符文大劍與月光雙刀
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
  // 0. 柔和絨毛 PBR 材質群（無接縫霧面質感）
  // =========================================================================
  const furTextures = createFurTextures();
  trackTex(furTextures.bumpMap);
  trackTex(furTextures.roughnessMap);

  const furMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7f7fb,
      roughness: 0.9,
      metalness: 0.0,
      bumpMap: furTextures.bumpMap,
      bumpScale: 0.008,
      roughnessMap: furTextures.roughnessMap,
      sheen: 0.65,
      sheenRoughness: 0.86,
      sheenColor: new THREE.Color(0xe0f2fe),
    })
  );

  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8b4c8,
      roughness: 0.84,
      metalness: 0.0,
    })
  );

  const cloakVelvetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x451238,
      roughness: 0.82,
      metalness: 0.05,
      sheen: 0.88,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xa855f7),
      side: THREE.DoubleSide,
    })
  );

  const darkGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a342,
      metalness: 0.88,
      roughness: 0.24,
    })
  );

  const leatherBeltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a2c1d,
      roughness: 0.72,
      metalness: 0.06,
    })
  );

  const broochGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.2,
    })
  );

  // 療癒系「豆豆眼」純黑高光澤材質
  const beanEyeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x090b10,
      roughness: 0.1,
      metalness: 0.04,
      clearcoat: 0.85,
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
      color: 0xfca5bc,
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
  // 1. 黃金 Q 版小身體（大頭小身體三頭身比例）、深棕皮革騎士腰帶與金邊小斗篷
  // =========================================================================
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 28, 22)), furMat);
  torso.scale.set(1.06, 0.94, 0.92);
  torso.position.y = 0.38;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // 圓肚子中間的深棕色皮革騎士腰帶 + 金色小方扣
  const beltGroup = new THREE.Group();
  beltGroup.position.set(0, 0.34, 0);
  bodyPivot.add(beltGroup);

  const beltStrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.278, 0.026, 12, 36)),
    leatherBeltMat
  );
  beltStrap.rotation.x = Math.PI * 0.5;
  beltStrap.scale.set(1.06, 0.92, 1.32);
  beltStrap.castShadow = true;
  beltGroup.add(beltStrap);

  // 金色小方扣（正面中央微貼合腰帶弧度）
  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(0, 0, 0.272);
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

  // 貼合肩背的輕柔天鵝絨領結帶 + 胸前月光小胸針（不壓迫下巴、無雙下巴感）
  const cloakShoulderWrap = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.225, 0.028, 12, 28)),
    cloakVelvetMat
  );
  cloakShoulderWrap.rotation.x = Math.PI * 0.52;
  cloakShoulderWrap.position.set(0, 0.565, -0.01);
  cloakShoulderWrap.scale.set(1.02, 0.94, 0.82);
  cloakShoulderWrap.castShadow = true;
  bodyPivot.add(cloakShoulderWrap);

  const broochGroup = new THREE.Group();
  broochGroup.position.set(0, 0.538, 0.215);
  broochGroup.rotation.x = -0.4;
  bodyPivot.add(broochGroup);

  const broochBezel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.038, 0.0085, 8, 18)),
    darkGoldMat
  );
  broochGroup.add(broochBezel);

  const broochGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), broochGlowMat);
  broochGem.scale.set(0.85, 1.05, 0.55);
  broochGroup.add(broochGem);

  // 深紫紅金邊小斗篷（保持 cape 為 THREE.Mesh 以相容 player.ts）
  const cape = new THREE.Mesh(
    trackGeo(createCurvedCapeGeometry(0.36, 0.56, 0.42)),
    cloakVelvetMat
  );
  cape.position.set(0, 0.585, -0.2);
  cape.rotation.x = 0.26;
  cape.castShadow = true;
  bodyPivot.add(cape);

  const capeTrim = new THREE.Mesh(
    trackGeo(createCapeTrimGeometry(0.36, 0.56, 0.42)),
    darkGoldMat
  );
  cape.add(capeTrim);

  const capeRuneSigil = new THREE.Mesh(
    trackGeo(createMoonCharmGeometry(0.05, 0.008)),
    darkGoldMat
  );
  capeRuneSigil.position.set(0, -0.26, -0.105);
  capeRuneSigil.rotation.y = Math.PI;
  cape.add(capeRuneSigil);

  // 2. 圓滾滾小尾巴
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 16, 14)), furMat);
  tail.position.set(0, 0.25, -0.28);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 3. 圓潤短萌雙腳（面向 +Z 時，左腳為 +X、右腳為 -X）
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
  // 4. 乾淨軟萌麻糬大頭 + 療癒豆豆眼 + 淡粉腮紅 + CapsuleGeometry 柔順長耳
  // =========================================================================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.91, 0.04);
  bodyPivot.add(headPivot);

  // 單一顆微微橫向壓扁的平滑麻糬橢圓球體（無臉頰球、無下巴贅物）
  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.37, 32, 24)), furMat);
  head.scale.set(1.16, 0.92, 1.02);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // 小巧粉嫩兔鼻（貼合麻糬臉中下方）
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

    // 每隻眼睛僅在左上方鑲嵌一顆極小的純白圓形高光點（+X 對應正面視角左方）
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
  // 5. 平滑膠囊體長耳朵（CapsuleGeometry 無圓柱接縫 + 柔和淡粉色內耳 + 保留 earL/earR）
  // =========================================================================
  const earOuterGeo = trackGeo(new THREE.CapsuleGeometry(0.072, 0.36, 12, 20));
  const earInnerGeo = trackGeo(new THREE.CapsuleGeometry(0.042, 0.28, 10, 16));

  // 左耳：圓滑膠囊長耳
  const earL = new THREE.Group();
  earL.position.set(0.165, 0.25, -0.02);

  const earLOuter = new THREE.Mesh(earOuterGeo, furMat);
  earLOuter.position.y = 0.23;
  earLOuter.scale.set(1.0, 1.0, 0.62);
  earLOuter.castShadow = true;
  earL.add(earLOuter);

  const earLInner = new THREE.Mesh(earInnerGeo, innerEarMat);
  earLInner.position.set(0, 0.225, 0.026);
  earLInner.scale.set(1.0, 1.0, 0.42);
  earL.add(earLInner);

  earL.rotation.z = -0.14;
  earL.rotation.x = -0.08;
  headPivot.add(earL);

  // 右耳：同樣平滑圓潤的膠囊體長耳 + 簡約暗金耳環點綴騎士反差感
  const earR = new THREE.Group();
  earR.position.set(-0.165, 0.25, -0.02);

  const earROuter = new THREE.Mesh(earOuterGeo, furMat);
  earROuter.position.y = 0.23;
  earROuter.scale.set(1.0, 1.0, 0.62);
  earROuter.castShadow = true;
  earR.add(earROuter);

  const earRInner = new THREE.Mesh(earInnerGeo, innerEarMat);
  earRInner.position.set(0, 0.225, 0.026);
  earRInner.scale.set(1.0, 1.0, 0.42);
  earR.add(earRInner);

  const earCuffRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.073, 0.009, 8, 22)),
    darkGoldMat
  );
  earCuffRing.position.set(0, 0.23, 0);
  earCuffRing.rotation.x = Math.PI * 0.5;
  earCuffRing.scale.set(1.04, 0.68, 1);
  earR.add(earCuffRing);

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

  // 右手圓潤白球：局部座標 (0, 0, 0) 精準位於 weaponPivot 原點
  const rightHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.084, 16, 14)), furMat);
  rightHand.position.set(0, 0, 0);
  rightHand.castShadow = true;
  weaponPivot.add(rightHand);

  // 兩端圓弧的膠囊體手臂幾何體（消除平切水管感，基準全長 = 0.28 + 2 * 0.058 = 0.396）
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

  // 劍柄尾端（Pommel）
  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.046, 0)), darkMetalMat);
  pommel.scale.set(1.05, 1.0, 0.9);
  pommel.position.set(0, -0.204, 0);
  swordGroup.add(pommel);

  // 劍柄（Hilt）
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

  // 劍鍔／護手（Guard）
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 0.09)), darkMetalMat);
  guard.position.set(0, 0.18, 0);
  guard.castShadow = true;
  swordGroup.add(guard);

  // 一體成形大劍劍刃與劍尖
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

  // 劍脊青藍發光符文槽
  const runeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.96, 0.048)), bladeRuneMat);
  runeStrip.position.set(0, 0.76, 0);
  swordGroup.add(runeStrip);

  // 劍刃世界判定點
  const bladeBaseAnchor = new THREE.Object3D();
  bladeBaseAnchor.position.set(0, 0.2, 0);
  swordGroup.add(bladeBaseAnchor);

  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0, 1.6, 0);
  swordGroup.add(bladeTipAnchor);

  // =========================================================================
  // 7. 左手白色圓球與膠囊體雙節手臂（精準貼合 swordGroup y = -0.1 形成雙手握持）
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
