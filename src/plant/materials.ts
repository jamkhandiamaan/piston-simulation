import * as THREE from 'three';

export interface SharedPlantMaterials {
  aluminium: THREE.MeshStandardMaterial;
  pistonCrown: THREE.MeshStandardMaterial;
  grooveDark: THREE.MeshStandardMaterial;
  steelRing: THREE.MeshStandardMaterial;
  oilRing: THREE.MeshStandardMaterial;
  gudgeonPin: THREE.MeshStandardMaterial;
  circlipSteel: THREE.MeshStandardMaterial;
  frameBlue: THREE.MeshStandardMaterial;
  frameDarkBlue: THREE.MeshStandardMaterial;
  extrusionAlum: THREE.MeshStandardMaterial;
  cabinetGrey: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  chromeRod: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  beltMat: THREE.MeshStandardMaterial;
  beltTexture: THREE.CanvasTexture;
  redPlastic: THREE.MeshStandardMaterial;
  greenPlastic: THREE.MeshStandardMaterial;
  woodBench: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  uniformBlue: THREE.MeshStandardMaterial;
  uniformOrange: THREE.MeshStandardMaterial;
  lightBoxGlass: THREE.MeshPhysicalMaterial;
  scanBeamMat: THREE.MeshBasicMaterial;
  cableBlack: THREE.MeshStandardMaterial;
  airTubeBlue: THREE.MeshStandardMaterial;
  hmiScreenMat: THREE.MeshStandardMaterial;
}

function createBeltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Dark rubber conveyor base
  ctx.fillStyle = '#1f262d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle weave lines
  ctx.fillStyle = '#28313a';
  for (let y = 0; y < canvas.height; y += 8) {
    ctx.fillRect(0, y, canvas.width, 2);
  }

  // Chevron / cleat stripes along X so belt motion is unmistakable
  for (let x = 0; x < canvas.width; x += 64) {
    ctx.fillStyle = '#36424e';
    ctx.fillRect(x, 0, 8, canvas.height);
    ctx.fillStyle = '#4f6070';
    ctx.fillRect(x + 2, 10, 4, canvas.height - 20);
  }

  // Edge guide strips
  ctx.fillStyle = '#161b20';
  ctx.fillRect(0, 0, canvas.width, 8);
  ctx.fillRect(0, canvas.height - 8, canvas.width, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHmiTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d1b2a';
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#1b3a57';
  ctx.fillRect(8, 8, 240, 28);
  ctx.fillStyle = '#67e8f9';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('CODESYS HMI - RTR 160', 16, 27);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 46, 232, 134);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(24, 60, 64, 34);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(98, 60, 64, 34);
  ctx.fillStyle = '#3b82f6';
  ctx.fillRect(172, 60, 60, 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.fillText('START', 38, 81);
  ctx.fillText('STOP', 114, 81);
  ctx.fillText('RESET', 184, 81);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  ctx.fillText('PLC: PRG_PistonAssembly', 24, 118);
  ctx.fillText('SCAN: 10ms | IEC 61131-3', 24, 138);
  ctx.fillStyle = '#fde047';
  ctx.fillText('LINE: PISTON SUB-ASSY', 24, 162);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSharedMaterials(): SharedPlantMaterials {
  const beltTexture = createBeltTexture();
  const hmiTexture = createHmiTexture();

  return {
    aluminium: new THREE.MeshStandardMaterial({
      color: 0xd0d7de,
      metalness: 0.78,
      roughness: 0.28,
    }),
    pistonCrown: new THREE.MeshStandardMaterial({
      color: 0xdbe2e8,
      metalness: 0.82,
      roughness: 0.22,
    }),
    grooveDark: new THREE.MeshStandardMaterial({
      color: 0x39414a,
      metalness: 0.6,
      roughness: 0.55,
    }),
    steelRing: new THREE.MeshStandardMaterial({
      color: 0x2f3640,
      metalness: 0.88,
      roughness: 0.25,
    }),
    oilRing: new THREE.MeshStandardMaterial({
      color: 0x8d6e4e,
      metalness: 0.85,
      roughness: 0.3,
    }),
    gudgeonPin: new THREE.MeshStandardMaterial({
      color: 0x9aa4b0,
      metalness: 0.92,
      roughness: 0.14,
    }),
    circlipSteel: new THREE.MeshStandardMaterial({
      color: 0x222831,
      metalness: 0.9,
      roughness: 0.2,
    }),
    frameBlue: new THREE.MeshStandardMaterial({
      color: 0x1e5aa8,
      metalness: 0.45,
      roughness: 0.42,
    }),
    frameDarkBlue: new THREE.MeshStandardMaterial({
      color: 0x143b70,
      metalness: 0.5,
      roughness: 0.45,
    }),
    extrusionAlum: new THREE.MeshStandardMaterial({
      color: 0xb4bec9,
      metalness: 0.65,
      roughness: 0.35,
    }),
    cabinetGrey: new THREE.MeshStandardMaterial({
      color: 0x6b7785,
      metalness: 0.4,
      roughness: 0.5,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0x2c343d,
      metalness: 0.7,
      roughness: 0.4,
    }),
    chromeRod: new THREE.MeshStandardMaterial({
      color: 0xeaf0f6,
      metalness: 0.95,
      roughness: 0.1,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd4a24c,
      metalness: 0.85,
      roughness: 0.25,
    }),
    beltMat: new THREE.MeshStandardMaterial({
      map: beltTexture,
      roughness: 0.82,
      metalness: 0.08,
    }),
    beltTexture,
    redPlastic: new THREE.MeshStandardMaterial({
      color: 0xc92a2a,
      roughness: 0.55,
      metalness: 0.1,
    }),
    greenPlastic: new THREE.MeshStandardMaterial({
      color: 0x1b8a4b,
      roughness: 0.55,
      metalness: 0.1,
    }),
    woodBench: new THREE.MeshStandardMaterial({
      color: 0xa67c52,
      roughness: 0.78,
      metalness: 0.05,
    }),
    skinMat: new THREE.MeshStandardMaterial({
      color: 0xe6b89c,
      roughness: 0.65,
      metalness: 0.02,
    }),
    uniformBlue: new THREE.MeshStandardMaterial({
      color: 0x274c77,
      roughness: 0.75,
      metalness: 0.05,
    }),
    uniformOrange: new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.75,
      metalness: 0.05,
    }),
    lightBoxGlass: new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.32,
      roughness: 0.15,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
    scanBeamMat: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    }),
    cableBlack: new THREE.MeshStandardMaterial({
      color: 0x1e2228,
      roughness: 0.7,
      metalness: 0.1,
    }),
    airTubeBlue: new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.45,
      metalness: 0.1,
    }),
    hmiScreenMat: new THREE.MeshStandardMaterial({
      map: hmiTexture,
      emissive: 0x1b3a57,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  };
}
