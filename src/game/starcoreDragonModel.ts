import * as THREE from 'three';

export interface StarcoreDragonParts {
  obsidianMat: THREE.MeshStandardMaterial;
  armorCrackedMat: THREE.MeshStandardMaterial;
  starcoreCrystalMat: THREE.MeshStandardMaterial;
  eclipseCrackMat: THREE.MeshStandardMaterial;
  coreLight: THREE.PointLight;
  torsoPivot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot: THREE.Group;
  tailBasePivot: THREE.Group;
  tailMidPivot: THREE.Group;
  tailSeverGroup: THREE.Group;
  tailStumpCap: THREE.Mesh;
  wingPivotL: THREE.Group;
  wingPivotR: THREE.Group;
  armPivotL: THREE.Group;
  armPivotR: THREE.Group;
  legPivots: THREE.Group[];
  chestStarcoreMesh: THREE.Mesh;
  exposedCrackCore: THREE.Mesh;
  starcoreArmorPieces: THREE.Object3D[];
  shieldGroup: THREE.Group;
  shieldShellMat: THREE.MeshBasicMaterial;
  shieldRingMat: THREE.MeshBasicMaterial;
  shieldRingA: THREE.Mesh;
  shieldRingB: THREE.Mesh;
  baseCrackIntensity: number;
  baseCrystalIntensity: number;
  getTailWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getChestWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  setPartBreakVisual: (kind: 'sever' | 'shatter', broken: boolean) => void;
  resetPartBreakVisuals: () => void;
}

export interface StarcoreDragonBuilderContext {
  bodyRig: THREE.Group;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  createHexCrystalGeometry: (radius: number, height: number) => THREE.BufferGeometry;
}

function createObsidianEclipseCrackTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const size = 256;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const aCtx = albedo.getContext('2d')!;

  const emissive = document.createElement('canvas');
  emissive.width = size;
  emissive.height = size;
  const eCtx = emissive.getContext('2d')!;

  aCtx.fillStyle = '#181a24';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // 黑曜岩板甲幾何切面陰影
  aCtx.fillStyle = 'rgba(8, 9, 14, 0.55)';
  aCtx.fillRect(0, 0, size, 48);
  aCtx.fillRect(0, 176, size, 80);

  const fissures: Array<{ pts: Array<[number, number]>; purple: boolean }> = [
    { pts: [[124, 34], [134, 72], [116, 110], [138, 152], [122, 198]], purple: false },
    { pts: [[134, 72], [168, 56], [202, 74], [226, 62]], purple: true },
    { pts: [[116, 110], [82, 92], [54, 112], [28, 100]], purple: false },
    { pts: [[138, 152], [176, 162], [204, 188]], purple: false },
    { pts: [[122, 198], [88, 206], [56, 224]], purple: true },
    { pts: [[212, 112], [234, 138], [218, 168]], purple: true },
    { pts: [[36, 134], [18, 164], [38, 194]], purple: false },
  ];

  const strokeFissure = (
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    color: string,
    width: number
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
  };

  for (const f of fissures) {
    strokeFissure(aCtx, f.pts, f.purple ? '#581c87' : '#881337', 8);
    strokeFissure(aCtx, f.pts, f.purple ? '#a855f7' : '#ff2a3c', 3.4);
    strokeFissure(eCtx, f.pts, f.purple ? '#7e22ce' : '#be123c', 7.5);
    strokeFissure(eCtx, f.pts, f.purple ? '#c084fc' : '#fb7185', 2.8);
  }

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emissive);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createCurvedDragonHornGeometry(side: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(side * 0.14, 0.22, -0.06),
    new THREE.Vector3(side * 0.26, 0.5, -0.24),
    new THREE.Vector3(side * 0.2, 0.78, -0.44),
    new THREE.Vector3(side * 0.12, 0.94, -0.32),
  ]);

  const segments = 12;
  const radialSegs = 6;
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const pt = curve.getPointAt(u);
    const radius = Math.max(0.012, 0.115 * (1 - Math.pow(u, 0.8)));
    const n = frames.normals[i];
    const b = frames.binormals[i];
    for (let j = 0; j < radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      positions.push(
        pt.x + (n.x * cosA + b.x * sinA) * radius,
        pt.y + (n.y * cosA + b.y * sinA) * radius,
        pt.z + (n.z * cosA + b.z * sinA) * radius
      );
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const nextJ = (j + 1) % radialSegs;
      const a = i * radialSegs + j;
      const b = (i + 1) * radialSegs + j;
      const c = (i + 1) * radialSegs + nextJ;
      const d = i * radialSegs + nextJ;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildStarcoreDragonModel(ctx: StarcoreDragonBuilderContext): StarcoreDragonParts {
  const { bodyRig, trackGeo, trackMat, trackTex, createHexCrystalGeometry } = ctx;

  const obsidianMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x181a24,
      metalness: 0.28,
      roughness: 0.72,
      envMapIntensity: 0.72,
      flatShading: true,
    })
  );
  const darkSlateArmorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262938,
      metalness: 0.72,
      roughness: 0.34,
      envMapIntensity: 1.25,
      flatShading: true,
    })
  );
  const crackTex = createObsidianEclipseCrackTextures();
  trackTex(crackTex.map);
  trackTex(crackTex.emissiveMap);
  const armorCrackedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: crackTex.map,
      emissiveMap: crackTex.emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: 2.25,
      metalness: 0.38,
      roughness: 0.58,
      envMapIntensity: 0.85,
    })
  );
  const starcoreCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.85,
      roughness: 0.11,
      metalness: 0.22,
      envMapIntensity: 1.45,
      flatShading: true,
    })
  );
  const eclipseCrackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xd946ef,
      emissiveIntensity: 2.8,
      roughness: 0.15,
      metalness: 0.2,
    })
  );

  // 1) 重裝黑曜岩雙足與龍爪（貼地 y = 0）
  const legPivots: THREE.Group[] = [];
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.48, 7));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.26, 0.48, 7));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.18, 0.58));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.052, 0.22, 5));

  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.48, 0.96, 0);

    const thigh = new THREE.Mesh(thighGeo, obsidianMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    leg.add(thigh);

    const kneeSpire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.13, 0.34, 5)),
      darkSlateArmorMat
    );
    kneeSpire.position.set(0, -0.42, 0.24);
    kneeSpire.rotation.x = 0.65;
    kneeSpire.castShadow = true;
    leg.add(kneeSpire);

    const shin = new THREE.Mesh(shinGeo, darkSlateArmorMat);
    shin.position.y = -0.64;
    shin.castShadow = true;
    leg.add(shin);

    const foot = new THREE.Mesh(footGeo, obsidianMat);
    foot.position.set(0, -0.87, 0.1);
    foot.castShadow = true;
    leg.add(foot);

    for (let c = -1; c <= 1; c++) {
      const claw = new THREE.Mesh(clawGeo, darkSlateArmorMat);
      claw.rotation.x = Math.PI * 0.5;
      claw.position.set(c * 0.12, -0.89, 0.44);
      leg.add(claw);
    }

    bodyRig.add(leg);
    legPivots.push(leg);
  }

  // 2) 黑曜岩重甲龍軀幹 + 發光月蝕裂縫 + 胸口星核晶甲
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.0, 0.04);
  bodyRig.add(torsoPivot);

  const pelvisMesh = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.56, 0)),
    obsidianMat
  );
  pelvisMesh.scale.set(1.06, 0.72, 1.04);
  pelvisMesh.position.y = 0.08;
  pelvisMesh.castShadow = true;
  torsoPivot.add(pelvisMesh);

  const torsoCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.76, 0.54, 0.98, 9)),
    armorCrackedMat
  );
  torsoCore.position.set(0, 0.62, 0.04);
  torsoCore.scale.set(1.16, 1.0, 0.94);
  torsoCore.castShadow = true;
  torsoCore.receiveShadow = true;
  torsoPivot.add(torsoCore);

  // 身軀側面發光緋紅／暗紫裂縫脈絡
  for (const side of [-1, 1]) {
    for (let r = 0; r < 3; r++) {
      const fissureRib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.14, 0.045, 0.46)),
        eclipseCrackMat
      );
      fissureRib.position.set(side * 0.68, 0.36 + r * 0.22, 0.06);
      fissureRib.rotation.set(0.14, side * 0.16, side * 0.28);
      torsoPivot.add(fissureRib);
    }
  }

  // 碎甲後露出的猩紅月蝕裂核（平時被胸口星核晶甲覆蓋）
  const exposedCrackCore = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.28, 0)),
    eclipseCrackMat
  );
  exposedCrackCore.position.set(0, 0.64, 0.6);
  exposedCrackCore.scale.set(1.2, 1.35, 0.65);
  exposedCrackCore.visible = false;
  torsoPivot.add(exposedCrackCore);

  // 可被粉碎破壞的「星核晶甲」組件陣列
  const starcoreArmorPieces: THREE.Object3D[] = [];

  const chestStarcoreMesh = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.36, 0)),
    starcoreCrystalMat
  );
  chestStarcoreMesh.position.set(0, 0.64, 0.68);
  chestStarcoreMesh.scale.set(1.15, 1.32, 0.68);
  chestStarcoreMesh.castShadow = true;
  torsoPivot.add(chestStarcoreMesh);
  starcoreArmorPieces.push(chestStarcoreMesh);

  for (const side of [-1, 1]) {
    const chestShard = new THREE.Mesh(
      trackGeo(createHexCrystalGeometry(0.11, 0.44)),
      starcoreCrystalMat
    );
    chestShard.position.set(side * 0.3, 0.7, 0.62);
    chestShard.rotation.set(0.75, 0, side * -0.48);
    torsoPivot.add(chestShard);
    starcoreArmorPieces.push(chestShard);
  }

  // 背脊黑曜岩棘刺與發光星核背晶
  for (let i = 0; i < 4; i++) {
    const rockFin = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.15 - i * 0.015, 0.48 - i * 0.05, 5)),
      darkSlateArmorMat
    );
    rockFin.position.set(0, 0.92 - i * 0.22, -0.52 - i * 0.04);
    rockFin.rotation.x = -0.82 - i * 0.1;
    rockFin.castShadow = true;
    torsoPivot.add(rockFin);

    const dorsalCrystal = new THREE.Mesh(
      trackGeo(createHexCrystalGeometry(0.11 - i * 0.01, 0.56 - i * 0.06)),
      starcoreCrystalMat
    );
    dorsalCrystal.position.set(0, 0.98 - i * 0.22, -0.44 - i * 0.04);
    dorsalCrystal.rotation.x = -0.78 - i * 0.08;
    torsoPivot.add(dorsalCrystal);
    starcoreArmorPieces.push(dorsalCrystal);
  }

  const coreLight = new THREE.PointLight(0x38bdf8, 2.4, 9.5, 1.7);
  coreLight.position.set(0, 0.72, 0.95);
  torsoPivot.add(coreLight);

  // 3) 龍頸、猙獰黑曜龍頭與頭頂黑曜雙角
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 1.04, 0.18);
  torsoPivot.add(neckPivot);

  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.56, 7)),
    obsidianMat
  );
  neckMesh.position.set(0, 0.22, 0.08);
  neckMesh.rotation.x = 0.28;
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.48, 0.18);
  neckPivot.add(headPivot);

  const skullMesh = new THREE.Mesh(
    trackGeo(new THREE.DodecahedronGeometry(0.36, 0)),
    obsidianMat
  );
  skullMesh.scale.set(1.06, 0.86, 1.24);
  skullMesh.castShadow = true;
  headPivot.add(skullMesh);

  const upperSnout = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.22, 0.58)),
    darkSlateArmorMat
  );
  upperSnout.position.set(0, -0.02, 0.48);
  upperSnout.castShadow = true;
  headPivot.add(upperSnout);

  const snoutCrownCrystal = new THREE.Mesh(
    trackGeo(createHexCrystalGeometry(0.08, 0.34)),
    starcoreCrystalMat
  );
  snoutCrownCrystal.position.set(0, 0.14, 0.46);
  snoutCrownCrystal.rotation.x = 0.55;
  headPivot.add(snoutCrownCrystal);
  starcoreArmorPieces.push(snoutCrownCrystal);

  // 可張合下顎（咆哮／吐息張口）
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.14, 0.12);
  headPivot.add(jawPivot);

  const lowerJaw = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.5)),
    obsidianMat
  );
  lowerJaw.position.set(0, -0.03, 0.32);
  jawPivot.add(lowerJaw);

  const mawCore = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.11, 8, 8)),
    eclipseCrackMat
  );
  mawCore.position.set(0, 0.04, 0.36);
  jawPivot.add(mawCore);

  // 龍眼與頭頂彎曲黑曜雙角
  for (const side of [-1, 1]) {
    const dragonEye = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.055, 0)),
      eclipseCrackMat
    );
    dragonEye.scale.set(1.3, 0.55, 0.8);
    dragonEye.position.set(side * 0.21, 0.07, 0.36);
    dragonEye.rotation.y = side * 0.28;
    headPivot.add(dragonEye);

    const horn = new THREE.Mesh(
      trackGeo(createCurvedDragonHornGeometry(side)),
      darkSlateArmorMat
    );
    horn.position.set(side * 0.22, 0.2, -0.02);
    horn.castShadow = true;
    headPivot.add(horn);
  }

  // 4) 雙肩黑曜晶甲龍翼／肩甲與前爪
  const wingPivotL = new THREE.Group();
  wingPivotL.position.set(0.84, 0.96, -0.1);
  torsoPivot.add(wingPivotL);
  const wingPivotR = new THREE.Group();
  wingPivotR.position.set(-0.84, 0.96, -0.1);
  torsoPivot.add(wingPivotR);

  const shoulderDomeGeo = trackGeo(new THREE.DodecahedronGeometry(0.42, 0));
  const wingSpireGeo = trackGeo(new THREE.ConeGeometry(0.14, 1.15, 5));

  for (const [side, wp] of [[1, wingPivotL], [-1, wingPivotR]] as const) {
    const shoulderPlate = new THREE.Mesh(shoulderDomeGeo, obsidianMat);
    shoulderPlate.scale.set(1.08, 0.78, 1.12);
    shoulderPlate.castShadow = true;
    wp.add(shoulderPlate);

    const wingArm = new THREE.Mesh(wingSpireGeo, darkSlateArmorMat);
    wingArm.position.set(side * 0.52, 0.48, -0.26);
    wingArm.rotation.set(-0.42, 0, side * -0.78);
    wingArm.castShadow = true;
    wp.add(wingArm);

    for (let k = 0; k < 3; k++) {
      const shoulderCrystal = new THREE.Mesh(
        trackGeo(createHexCrystalGeometry(0.1 - k * 0.014, 0.62 - k * 0.12)),
        starcoreCrystalMat
      );
      shoulderCrystal.position.set(side * (0.18 + k * 0.18), 0.26 - k * 0.08, -0.05 - k * 0.14);
      shoulderCrystal.rotation.set(-0.28, 0, side * (-0.42 - k * 0.26));
      wp.add(shoulderCrystal);
      starcoreArmorPieces.push(shoulderCrystal);
    }
  }

  const armUpperGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.16, 0.46, 7));
  const armForeGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.15, 0.48, 7));
  const buildDragonArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.86, 0.84, 0.12);
    torsoPivot.add(arm);

    const upper = new THREE.Mesh(armUpperGeo, obsidianMat);
    upper.position.y = -0.22;
    upper.castShadow = true;
    arm.add(upper);

    const forearm = new THREE.Mesh(armForeGeo, darkSlateArmorMat);
    forearm.position.set(0, -0.56, 0.08);
    forearm.castShadow = true;
    arm.add(forearm);

    const wristCrack = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.17, 0.028, 6, 12)),
      eclipseCrackMat
    );
    wristCrack.rotation.x = Math.PI * 0.5;
    wristCrack.position.set(0, -0.66, 0.08);
    arm.add(wristCrack);

    for (let c = -1; c <= 1; c++) {
      const talon = new THREE.Mesh(clawGeo, darkSlateArmorMat);
      talon.rotation.x = Math.PI * 0.72;
      talon.position.set(c * 0.09, -0.84, 0.24);
      arm.add(talon);
    }

    return arm;
  };
  const armPivotR = buildDragonArm(-1);
  const armPivotL = buildDragonArm(1);

  // 5) 粗壯可擺動的「蝕影龍尾」（包含可斬斷的尾端組件 tailSeverGroup）
  const tailBasePivot = new THREE.Group();
  tailBasePivot.position.set(0, 0.12, -0.46);
  tailBasePivot.rotation.x = -0.18;
  torsoPivot.add(tailBasePivot);

  const tailSeg1 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 0.72, 7)),
    armorCrackedMat
  );
  tailSeg1.rotation.x = Math.PI * 0.5;
  tailSeg1.position.set(0, 0, -0.34);
  tailSeg1.castShadow = true;
  tailBasePivot.add(tailSeg1);

  const tailSpine1 = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.085, 0.28, 4)),
    eclipseCrackMat
  );
  tailSpine1.position.set(0, 0.28, -0.34);
  tailSpine1.rotation.x = -0.45;
  tailBasePivot.add(tailSpine1);

  const tailStumpCap = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.22, 0)),
    eclipseCrackMat
  );
  tailStumpCap.position.set(0, 0, -0.7);
  tailStumpCap.scale.set(1, 0.9, 0.5);
  tailStumpCap.visible = false;
  tailBasePivot.add(tailStumpCap);

  const tailMidPivot = new THREE.Group();
  tailMidPivot.position.set(0, 0, -0.68);
  tailBasePivot.add(tailMidPivot);

  // 此群組會在「部位切斷！」時隱藏／縮斷
  const tailSeverGroup = new THREE.Group();
  tailMidPivot.add(tailSeverGroup);

  const tailSeg2 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.24, 0.78, 7)),
    obsidianMat
  );
  tailSeg2.rotation.x = Math.PI * 0.5;
  tailSeg2.position.set(0, 0, -0.38);
  tailSeg2.castShadow = true;
  tailSeverGroup.add(tailSeg2);

  const tailSeg3 = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.16, 0.72, 7)),
    darkSlateArmorMat
  );
  tailSeg3.rotation.x = Math.PI * 0.5;
  tailSeg3.position.set(0, 0.04, -1.06);
  tailSeg3.castShadow = true;
  tailSeverGroup.add(tailSeg3);

  const tailTipAxe = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
    obsidianMat
  );
  tailTipAxe.scale.set(1.45, 0.55, 1.55);
  tailTipAxe.position.set(0, 0.06, -1.48);
  tailTipAxe.castShadow = true;
  tailSeverGroup.add(tailTipAxe);

  const tailTipCrystal = new THREE.Mesh(
    trackGeo(createHexCrystalGeometry(0.09, 0.48)),
    eclipseCrackMat
  );
  tailTipCrystal.rotation.x = -Math.PI * 0.46;
  tailTipCrystal.position.set(0, 0.1, -1.56);
  tailSeverGroup.add(tailTipCrystal);

  for (let s = 0; s < 3; s++) {
    const spike = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.065, 0.26, 4)),
      eclipseCrackMat
    );
    spike.position.set(0, 0.22 - s * 0.02, -0.32 - s * 0.38);
    spike.rotation.x = -0.5;
    tailSeverGroup.add(spike);
  }

  // 6) 二階段星核月蝕護盾（保留第 3 關共鳴晶石機制）
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 0.55, 0.05);
  shieldGroup.visible = false;
  torsoPivot.add(shieldGroup);

  const shieldShellMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shieldShell = new THREE.Mesh(
    trackGeo(new THREE.IcosahedronGeometry(1.75, 1)),
    shieldShellMat
  );
  shieldShell.renderOrder = 4;
  shieldGroup.add(shieldShell);

  const shieldRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const shieldRingA = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.8, 0.036, 8, 42)),
    shieldRingMat
  );
  shieldRingA.rotation.x = Math.PI * 0.35;
  shieldGroup.add(shieldRingA);

  const shieldRingB = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.8, 0.028, 8, 42)),
    shieldRingMat
  );
  shieldRingB.rotation.y = Math.PI * 0.42;
  shieldGroup.add(shieldRingB);

  function setPartBreakVisual(kind: 'sever' | 'shatter', broken: boolean): void {
    if (kind === 'sever') {
      tailSeverGroup.visible = !broken;
      tailStumpCap.visible = broken;
      tailBasePivot.scale.set(broken ? 0.92 : 1, broken ? 0.92 : 1, broken ? 0.58 : 1);
    } else {
      for (let i = 0; i < starcoreArmorPieces.length; i++) {
        starcoreArmorPieces[i].visible = !broken;
      }
      exposedCrackCore.visible = broken;
    }
  }

  function resetPartBreakVisuals(): void {
    setPartBreakVisual('sever', false);
    setPartBreakVisual('shatter', false);
  }

  return {
    obsidianMat,
    armorCrackedMat,
    starcoreCrystalMat,
    eclipseCrackMat,
    coreLight,
    torsoPivot,
    neckPivot,
    headPivot,
    jawPivot,
    tailBasePivot,
    tailMidPivot,
    tailSeverGroup,
    tailStumpCap,
    wingPivotL,
    wingPivotR,
    armPivotL,
    armPivotR,
    legPivots,
    chestStarcoreMesh,
    exposedCrackCore,
    starcoreArmorPieces,
    shieldGroup,
    shieldShellMat,
    shieldRingMat,
    shieldRingA,
    shieldRingB,
    baseCrackIntensity: 1.85,
    baseCrystalIntensity: 2.35,
    getTailWorldPos: (out: THREE.Vector3) => tailMidPivot.getWorldPosition(out),
    getChestWorldPos: (out: THREE.Vector3) => chestStarcoreMesh.getWorldPosition(out),
    setPartBreakVisual,
    resetPartBreakVisuals,
  };
}
