import * as THREE from 'three';
import type { TextureLibrary } from './textures';
import type { ObstacleBox } from './types';
import {
  BRIDGES,
  DOCKS,
  ISLAND_POLYGONS,
  LAND_Y,
  ROAD_SPLINES,
  TUNNELS,
  WATER_Y,
} from './worldData';

export interface WorldEnvironmentResult {
  waterUniforms: { uTime: { value: number } };
  tunnelLights: THREE.Mesh[];
  lighthouseBeam: THREE.Group;
  godRaysGroup: THREE.Group;
  dustMotes: THREE.Points;
  obstacles: ObstacleBox[];
}

function createExtrudedPolygonGeo(
  polygon: Array<[number, number]>,
  height: number,
  bevelSize = 0.25,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Shape is in XY, we rotateX(-PI/2) afterwards, so map (x, z) -> (x, -z)
  polygon.forEach(([px, pz], idx) => {
    if (idx === 0) shape.moveTo(px, -pz);
    else shape.lineTo(px, -pz);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize * 0.6,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geo.rotateX(-Math.PI / 2);

  // Normalize planar UVs in world meters so tiling textures match everywhere
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, x * 0.045, z * 0.045);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function createRoadRibbonGeometry(
  points: Array<[number, number]>,
  width: number,
  yOffset: number,
  segments = 48,
): { roadGeo: THREE.BufferGeometry; dashGeo: THREE.BufferGeometry } {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, z]) => new THREE.Vector3(x, yOffset, z)),
    false,
    'catmullrom',
    0.45,
  );
  const totalLen = curve.getLength();
  const halfW = width * 0.5;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const dashPositions: number[] = [];
  const dashNormals: number[] = [];
  const dashIndices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const nx = -tan.z;
    const nz = tan.x;

    positions.push(pt.x - nx * halfW, pt.y, pt.z - nz * halfW);
    positions.push(pt.x + nx * halfW, pt.y, pt.z + nz * halfW);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, (t * totalLen) / 14, width / 14, (t * totalLen) / 14);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Dashed center line segments along spline
  const dashStep = 5.5;
  const dashCount = Math.floor(totalLen / dashStep);
  let dVert = 0;
  for (let i = 0; i < dashCount; i++) {
    const t0 = (i * dashStep + 0.8) / totalLen;
    const t1 = Math.min(1, (i * dashStep + 3.2) / totalLen);
    if (t1 <= t0) continue;
    const p0 = curve.getPointAt(t0);
    const p1 = curve.getPointAt(t1);
    const tan = curve.getTangentAt((t0 + t1) * 0.5).normalize();
    const nx = -tan.z * 0.13;
    const nz = tan.x * 0.13;

    dashPositions.push(
      p0.x - nx, p0.y + 0.015, p0.z - nz,
      p0.x + nx, p0.y + 0.015, p0.z + nz,
      p1.x - nx, p1.y + 0.015, p1.z - nz,
      p1.x + nx, p1.y + 0.015, p1.z + nz,
    );
    dashNormals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    dashIndices.push(dVert, dVert + 2, dVert + 1, dVert + 1, dVert + 2, dVert + 3);
    dVert += 4;
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);

  const dashGeo = new THREE.BufferGeometry();
  dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPositions, 3));
  dashGeo.setAttribute('normal', new THREE.Float32BufferAttribute(dashNormals, 3));
  dashGeo.setIndex(dashIndices);

  return { roadGeo, dashGeo };
}

export function buildStockholmTerrain(
  scene: THREE.Scene,
  textures: TextureLibrary,
  isSoftwareGl: boolean,
): WorldEnvironmentResult {
  const obstacles: ObstacleBox[] = [];
  const waterUniforms = { uTime: { value: 0 } };

  // 1. Baltic / Mälaren Water Surface with realistic reflection & subtle wave shimmer
  const waterGeo = new THREE.PlaneGeometry(920, 920, 72, 72);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x16445d,
    roughness: 0.14,
    metalness: 0.42,
    envMapIntensity: 1.35,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying vec3 vWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(transformed, 1.0);
         float wave = sin(wp.x * 0.17 + uTime * 1.35) * 0.055 + cos(wp.z * 0.2 - uTime * 1.05) * 0.045;
         transformed.y += wave;
         vWorldPos = wp.xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying vec3 vWorldPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float ripple = sin(vWorldPos.x * 0.6 + uTime * 1.7) * cos(vWorldPos.z * 0.58 - uTime * 1.35);
         diffuseColor.rgb += vec3(0.025, 0.05, 0.065) * ripple;`,
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_Y;
  waterMesh.receiveShadow = !isSoftwareGl;
  scene.add(waterMesh);

  // 2. Real-Map Polygonal Islands with Beveled Granite Quays + Weathered PBR Surfaces
  const quayMat = new THREE.MeshStandardMaterial({
    map: textures.quayStone,
    bumpMap: textures.quayBump,
    bumpScale: 0.08,
    roughness: 0.88,
    metalness: 0.04,
  });

  const surfaceMaterials: Record<string, THREE.MeshStandardMaterial> = {
    cobble: new THREE.MeshStandardMaterial({
      map: textures.cobble,
      roughnessMap: textures.cobbleRoughness,
      bumpMap: textures.cobbleBump,
      bumpScale: 0.06,
      roughness: 0.95,
      metalness: 0.04,
      envMapIntensity: 0.95,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      map: textures.asphalt,
      roughnessMap: textures.asphaltWetRoughness,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 1.0,
      metalness: 0.08,
      envMapIntensity: 1.25,
    }),
    harbour: new THREE.MeshStandardMaterial({
      map: textures.harbourConcrete,
      roughnessMap: textures.harbourRoughness,
      roughness: 0.96,
      metalness: 0.06,
      envMapIntensity: 0.9,
    }),
    park: new THREE.MeshStandardMaterial({ map: textures.parkGrass, roughness: 0.94, metalness: 0.01 }),
    forest: new THREE.MeshStandardMaterial({ map: textures.parkGrass, roughness: 0.95, metalness: 0.01 }),
    island: new THREE.MeshStandardMaterial({ map: textures.parkGrass, roughness: 0.94, metalness: 0.01 }),
  };

  for (const isl of ISLAND_POLYGONS) {
    const quayH = isl.y + 1.35;
    const quayGeo = createExtrudedPolygonGeo(isl.polygon, quayH, 0.25);
    const quayMesh = new THREE.Mesh(quayGeo, quayMat);
    quayMesh.position.y = -1.42;
    quayMesh.receiveShadow = true;
    scene.add(quayMesh);

    const deckGeo = createExtrudedPolygonGeo(isl.polygon, 0.14, 0.08);
    const deckMesh = new THREE.Mesh(deckGeo, surfaceMaterials[isl.surface]);
    deckMesh.position.y = isl.y - 0.14;
    deckMesh.receiveShadow = true;
    scene.add(deckMesh);
  }

  // 3. Flowing Catmull-Rom Road Splines (Wet Asphalt Reflections & Cobblestone Lanes)
  const wetRoadMat = new THREE.MeshStandardMaterial({
    map: textures.asphalt,
    roughnessMap: textures.asphaltWetRoughness,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.045,
    roughness: 1.0,
    metalness: 0.12,
    envMapIntensity: 1.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const cobbleRoadMat = new THREE.MeshStandardMaterial({
    map: textures.cobble,
    roughnessMap: textures.cobbleRoughness,
    bumpMap: textures.cobbleBump,
    bumpScale: 0.07,
    roughness: 0.9,
    metalness: 0.05,
    envMapIntensity: 1.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0xa4947c,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const laneMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.72,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  for (const r of ROAD_SPLINES) {
    const { roadGeo, dashGeo } = createRoadRibbonGeometry(r.points, r.width, LAND_Y + 0.03, 44);
    const mat = r.surface === 'cobble' ? cobbleRoadMat : r.surface === 'gravel' ? gravelMat : wetRoadMat;
    const roadMesh = new THREE.Mesh(roadGeo, mat);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    if (r.dashed && dashGeo.attributes.position.count > 0) {
      const dashMesh = new THREE.Mesh(dashGeo, laneMat);
      scene.add(dashMesh);
    }
  }

  // Gamla Stan central Stortorget square & Tantolunden Park lawn
  const storaTorget = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 11.8, 0.05, 16),
    cobbleRoadMat,
  );
  storaTorget.position.set(0, LAND_Y + 0.025, 4);
  storaTorget.receiveShadow = true;
  scene.add(storaTorget);

  const tantoPark = new THREE.Mesh(new THREE.BoxGeometry(34, 0.05, 40), surfaceMaterials.park);
  tantoPark.position.set(-94, LAND_Y + 0.025, 36);
  tantoPark.receiveShadow = true;
  scene.add(tantoPark);

  // Tantolunden Park Fountain (composite 4-part + contact shadow)
  const fountainGroup = new THREE.Group();
  const stoneRim = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.5, 0.65, 24),
    new THREE.MeshStandardMaterial({ color: 0x8f969e, roughness: 0.82 }),
  );
  stoneRim.position.y = 0.325;
  const fountainWater = new THREE.Mesh(
    new THREE.CylinderGeometry(3.7, 3.7, 0.55, 24),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.3, envMapIntensity: 1.4 }),
  );
  fountainWater.position.y = 0.36;
  const centerPillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.7, 1.8, 12),
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.75 }),
  );
  centerPillar.position.y = 0.9;
  const topBasin = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 0.6, 0.45, 16),
    new THREE.MeshStandardMaterial({ color: 0x8f969e, roughness: 0.78 }),
  );
  topBasin.position.y = 1.8;
  fountainGroup.add(stoneRim, fountainWater, centerPillar, topBasin);
  fountainGroup.position.set(-92, LAND_Y, 34);
  scene.add(fountainGroup);
  obstacles.push({ id: 'park_fountain', minX: -96.2, maxX: -87.8, minZ: 29.8, maxZ: 38.2 });

  // 4. Bridges (Arched decks + weathered stone/scratched steel railings + lamps)
  const stoneBridgeMat = new THREE.MeshStandardMaterial({
    map: textures.quayStone,
    bumpMap: textures.quayBump,
    bumpScale: 0.05,
    roughness: 0.84,
  });
  const steelBridgeMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.65,
    metalness: 0.72,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  for (const b of BRIDGES) {
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const segments = 12;
    const span = b.axis === 'z' ? d : w;
    const width = b.axis === 'z' ? w : d;
    const mat = b.style === 'stone' ? stoneBridgeMat : steelBridgeMat;

    for (let i = 0; i < segments; i++) {
      const tm = (i + 0.5) / segments;
      const arch = Math.sin(Math.PI * tm) * b.archHeight;
      const segLen = span / segments + 0.16;

      const deckGeo =
        b.axis === 'z'
          ? new THREE.BoxGeometry(width, 0.45, segLen)
          : new THREE.BoxGeometry(segLen, 0.45, width);
      const deck = new THREE.Mesh(deckGeo, wetRoadMat);
      const sx = b.axis === 'z' ? cx : b.minX + tm * span;
      const sz = b.axis === 'z' ? b.minZ + tm * span : cz;
      deck.position.set(sx, b.baseY + arch - 0.22, sz);
      deck.receiveShadow = true;
      deck.castShadow = true;
      scene.add(deck);

      const railGeo =
        b.axis === 'z'
          ? new THREE.BoxGeometry(0.45, 0.95, segLen)
          : new THREE.BoxGeometry(segLen, 0.95, 0.45);
      const railOffset = width / 2 - 0.35;
      const r1 = new THREE.Mesh(railGeo, mat);
      const r2 = new THREE.Mesh(railGeo, mat);
      if (b.axis === 'z') {
        r1.position.set(sx - railOffset, b.baseY + arch + 0.42, sz);
        r2.position.set(sx + railOffset, b.baseY + arch + 0.42, sz);
      } else {
        r1.position.set(sx, b.baseY + arch + 0.42, sz - railOffset);
        r2.position.set(sx, b.baseY + arch + 0.42, sz + railOffset);
      }
      scene.add(r1, r2);
    }

    if (b.style === 'steel') {
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(b.axis === 'z' ? 0 : -span / 2, b.baseY, b.axis === 'z' ? -span / 2 : 0),
        new THREE.Vector3(0, b.baseY + b.archHeight + 4.2, 0),
        new THREE.Vector3(b.axis === 'z' ? 0 : span / 2, b.baseY, b.axis === 'z' ? span / 2 : 0),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 20, 0.28, 8, false);
      const off = width / 2 - 0.45;
      const a1 = new THREE.Mesh(archGeo, steelBridgeMat);
      const a2 = new THREE.Mesh(archGeo, steelBridgeMat);
      if (b.axis === 'z') {
        a1.position.set(cx - off, 0, cz);
        a2.position.set(cx + off, 0, cz);
      } else {
        a1.position.set(cx, 0, cz - off);
        a2.position.set(cx, 0, cz + off);
      }
      scene.add(a1, a2);
    }

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), steelBridgeMat);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), lampGlowMat);
    const ly = b.baseY + b.archHeight;
    if (b.axis === 'z') {
      post.position.set(cx - width / 2 + 0.4, ly + 1.6, cz);
      lantern.position.set(cx - width / 2 + 0.4, ly + 3.2, cz);
    } else {
      post.position.set(cx, ly + 1.6, cz - width / 2 + 0.4);
      lantern.position.set(cx, ly + 3.2, cz - width / 2 + 0.4);
    }
    scene.add(post, lantern);
  }

  // 5. Norra Länken City Tunnel
  const tunnelLights: THREE.Mesh[] = [];
  const concreteMat = new THREE.MeshStandardMaterial({
    map: textures.harbourConcrete,
    roughnessMap: textures.harbourRoughness,
    roughness: 0.92,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
  const hillGrassMat = surfaceMaterials.forest;
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x626970, roughness: 0.94, flatShading: true });
  const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 });

  for (const t of TUNNELS) {
    const len = t.maxX - t.minX;
    const width = t.maxZ - t.minZ;
    const cx = (t.minX + t.maxX) / 2;
    const cz = (t.minZ + t.maxZ) / 2;

    const tRoad = new THREE.Mesh(new THREE.BoxGeometry(len + 4, 0.08, width), wetRoadMat);
    tRoad.position.set(cx, t.roadY + 0.03, cz);
    tRoad.receiveShadow = true;
    scene.add(tRoad);

    const tLine = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.28), yellowLineMat);
    tLine.position.set(cx, t.roadY + 0.08, cz);
    scene.add(tLine);

    const wallH = t.clearanceH;
    const wallGeo = new THREE.BoxGeometry(len, wallH, 1.4);
    const northWall = new THREE.Mesh(wallGeo, concreteMat);
    northWall.position.set(cx, t.roadY + wallH / 2, t.minZ - 0.5);
    const southWall = new THREE.Mesh(wallGeo, concreteMat);
    southWall.position.set(cx, t.roadY + wallH / 2, t.maxZ + 0.5);
    scene.add(northWall, southWall);

    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(len, 1.1, width + 3), darkConcreteMat);
    roofSlab.position.set(cx, t.roadY + wallH + 0.55, cz);
    roofSlab.castShadow = true;
    scene.add(roofSlab);

    for (const px of [t.minX, t.maxX]) {
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, width + 3.6), concreteMat);
      lintel.position.set(px, t.roadY + wallH + 0.4, cz);
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, wallH, 1.6), concreteMat);
      p1.position.set(px, t.roadY + wallH / 2, t.minZ - 0.6);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, wallH, 1.6), concreteMat);
      p2.position.set(px, t.roadY + wallH / 2, t.maxZ + 0.6);
      scene.add(lintel, p1, p2);
    }

    const lightStripMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.0,
    });
    for (let lx = t.minX + 3; lx <= t.maxX - 3; lx += 5) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.7), lightStripMat);
      strip.position.set(lx, t.roadY + wallH - 0.08, cz);
      scene.add(strip);
      tunnelLights.push(strip);
    }

    const hillTop = new THREE.Mesh(new THREE.BoxGeometry(len - 1, 1.6, 26), hillGrassMat);
    hillTop.position.set(cx, t.roadY + wallH + 1.4, cz);
    hillTop.receiveShadow = true;
    hillTop.castShadow = true;
    scene.add(hillTop);

    const bankN = new THREE.Mesh(new THREE.BoxGeometry(len - 1, wallH + 2.2, 7), rockMat);
    bankN.position.set(cx, t.roadY + (wallH + 2.2) / 2, t.minZ - 4.2);
    const bankS = new THREE.Mesh(new THREE.BoxGeometry(len - 1, wallH + 2.2, 7), rockMat);
    bankS.position.set(cx, t.roadY + (wallH + 2.2) / 2, t.maxZ + 4.2);
    scene.add(bankN, bankS);

    obstacles.push(
      { id: `${t.id}_n`, minX: t.minX - 0.5, maxX: t.maxX + 0.5, minZ: t.minZ - 8, maxZ: t.minZ + 0.2 },
      { id: `${t.id}_s`, minX: t.minX - 0.5, maxX: t.maxX + 0.5, minZ: t.maxZ - 0.2, maxZ: t.maxZ + 8 },
    );
  }

  // 6. Boat Piers / Docks
  const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodDeck, roughness: 0.86 });
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.65,
    metalness: 0.6,
  });
  for (const d of DOCKS) {
    const w = d.maxX - d.minX;
    const len = d.maxZ - d.minZ;
    const cx = (d.minX + d.maxX) / 2;
    const cz = (d.minZ + d.maxZ) / 2;

    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, len), woodMat);
    deck.position.set(cx, d.dockY - 0.12, cz);
    deck.receiveShadow = true;
    deck.castShadow = true;
    scene.add(deck);

    for (const sx of [-w / 2 + 0.5, w / 2 - 0.5]) {
      for (const sz of [-len / 2 + 0.5, len / 2 - 0.5]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.9, 8), woodMat);
        piling.position.set(cx + sx, d.dockY - 0.7, cz + sz);
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.45, 8), bollardMat);
        bollard.position.set(cx + sx, d.dockY + 0.22, cz + sz);
        scene.add(piling, bollard);
      }
    }
  }

  // 7. Weathered Harbour Gantry Cranes & Shipping Containers
  const craneRedMat = new THREE.MeshStandardMaterial({
    color: 0xb53028,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.75,
    metalness: 0.48,
  });
  const craneDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughnessMap: textures.metalScratchedRoughness,
    roughness: 0.68,
    metalness: 0.65,
  });
  const craneCabinMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.62, metalness: 0.15 });

  const buildHarbourCrane = (cx: number, cz: number) => {
    const crane = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.9, 15, 0.9);
    for (const lx of [-3, 3]) {
      for (const lz of [-3, 3]) {
        const leg = new THREE.Mesh(legGeo, craneRedMat);
        leg.position.set(lx, 7.5, lz);
        leg.castShadow = true;
        crane.add(leg);
      }
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 7.2), craneDarkMat);
    cross.position.set(0, 15.2, 0);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(22, 1.2, 2.6), craneRedMat);
    boom.position.set(4.5, 16.3, 0);
    boom.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 2.6), craneCabinMat);
    cabin.position.set(6, 14.5, 0);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(1.4, 5.5, 1.4), craneRedMat);
    mast.position.set(-1, 18.5, 0);
    const spreader = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.6, 2.4), craneDarkMat);
    spreader.position.set(10, 9.5, 0);
    const cable1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), craneDarkMat);
    cable1.position.set(8.5, 12.6, 0);
    const cable2 = cable1.clone();
    cable2.position.set(11.5, 12.6, 0);

    // Contact shadow grounding
    const cs = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 9.5),
      new THREE.MeshBasicMaterial({ map: textures.contactShadow, transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.04;

    crane.add(cross, boom, cabin, mast, spreader, cable1, cable2, cs);
    crane.position.set(cx, LAND_Y, cz);
    scene.add(crane);
    obstacles.push({ id: `crane_${cx}_${cz}`, minX: cx - 3.6, maxX: cx + 3.6, minZ: cz - 3.6, maxZ: cz + 3.6 });
  };

  buildHarbourCrane(120, -24);
  buildHarbourCrane(120, -2);
  buildHarbourCrane(120, 20);

  const containerColors = [0x1e40af, 0x991b1b, 0x115e59, 0xb45309, 0x334155];
  const containerStacks: Array<[number, number, number]> = [
    [98, -28, 2],
    [106, -28, 1],
    [98, -18, 2],
    [100, 18, 2],
    [108, 20, 1],
    [96, -54, 2],
    [105, -54, 1],
  ];
  containerStacks.forEach(([x, z, levels], idx) => {
    for (let lv = 0; lv < levels; lv++) {
      const cGroup = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(6.6, 2.7, 2.8),
        new THREE.MeshStandardMaterial({
          color: containerColors[(idx + lv) % containerColors.length],
          roughnessMap: textures.metalScratchedRoughness,
          roughness: 0.82,
          metalness: 0.3,
        }),
      );
      body.position.y = 1.35;
      body.castShadow = true;
      body.receiveShadow = true;
      const ribs = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.25, 2.9), craneDarkMat);
      ribs.position.y = 2.6;
      cGroup.add(body, ribs);
      cGroup.position.set(x, LAND_Y + lv * 2.7, z);
      scene.add(cGroup);
    }
    obstacles.push({ id: `cont_${x}_${z}`, minX: x - 3.5, maxX: x + 3.5, minZ: z - 1.6, maxZ: z + 1.6 });
  });

  // 8. Fyrholmen Coastal Lighthouse
  const lighthouseGroup = new THREE.Group();
  const lhBase = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.8, 2.2, 16),
    new THREE.MeshStandardMaterial({ map: textures.quayStone, roughness: 0.88 }),
  );
  lhBase.position.y = 1.1;
  const lhLower = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.8, 6.5, 16),
    new THREE.MeshStandardMaterial({ color: 0xeceae2, roughness: 0.72 }),
  );
  lhLower.position.y = 5.4;
  const lhStripe = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 2.2, 4.2, 16),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.68 }),
  );
  lhStripe.position.y = 10.6;
  const lhGallery = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.1, 0.8, 16), craneDarkMat);
  lhGallery.position.y = 13.0;
  const lhLantern = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.3, 1.9, 12),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfde047,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    }),
  );
  lhLantern.position.y = 14.3;
  const lhRoof = new THREE.Mesh(
    new THREE.ConeGeometry(1.7, 1.6, 16),
    new THREE.MeshStandardMaterial({ color: 0x2f6b4e, roughness: 0.58, metalness: 0.35 }),
  );
  lhRoof.position.y = 16.0;

  const lighthouseBeam = new THREE.Group();
  lighthouseBeam.position.y = 14.3;
  const beamCone = new THREE.Mesh(
    new THREE.ConeGeometry(3.2, 18, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beamCone.rotation.z = Math.PI / 2;
  beamCone.position.x = 9;
  lighthouseBeam.add(beamCone);

  lighthouseGroup.add(lhBase, lhLower, lhStripe, lhGallery, lhLantern, lhRoof, lighthouseBeam);
  lighthouseGroup.position.set(123, LAND_Y, 98);
  scene.add(lighthouseGroup);
  obstacles.push({ id: 'lighthouse', minX: 119.5, maxX: 126.5, minZ: 94.5, maxZ: 101.5 });

  // 9. Lived-in Nordic Street Props (Postboxes, Streetlamps, Park Benches with Contact Shadows)
  const lampPostGeo = new THREE.CylinderGeometry(0.08, 0.12, 3.8, 7);
  lampPostGeo.translate(0, 1.9, 0);
  const lampPosCoords: Array<[number, number]> = [
    [-8, 6], [8, 6], [-8, -14], [10, -14],
    [14, -58], [-14, -58], [14, -92], [-14, -92],
    [-64, -4], [-64, 14], [-86, 2], [74, -14], [74, 6],
  ];
  const lampPosts = new THREE.InstancedMesh(lampPostGeo, steelBridgeMat, lampPosCoords.length);
  const lampHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 8, 8), lampGlowMat, lampPosCoords.length);
  const dummy = new THREE.Object3D();
  lampPosCoords.forEach(([lx, lz], i) => {
    dummy.position.set(lx, LAND_Y, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lampPosts.setMatrixAt(i, dummy.matrix);
    dummy.position.set(lx, LAND_Y + 3.9, lz);
    dummy.updateMatrix();
    lampHeads.setMatrixAt(i, dummy.matrix);
  });
  lampPosts.instanceMatrix.needsUpdate = true;
  lampHeads.instanceMatrix.needsUpdate = true;
  lampPosts.computeBoundingSphere();
  lampHeads.computeBoundingSphere();
  scene.add(lampPosts, lampHeads);

  // 10. Instanced Nordic Pines, Birch Trees & Granite Boulders
  const treeSpots: Array<{ x: number; z: number; y: number; kind: 'pine' | 'birch' }> = [];
  const addForestCluster = (cx: number, cz: number, rx: number, rz: number, count: number, kind: 'pine' | 'birch', y = LAND_Y) => {
    for (let i = 0; i < count; i++) {
      const angle = i * 2.39996;
      const rad = Math.sqrt((i + 0.5) / count);
      const x = cx + Math.cos(angle) * rx * rad;
      const z = cz + Math.sin(angle) * rz * rad;
      treeSpots.push({ x, z, y, kind });
    }
  };

  addForestCluster(-92, -110, 18, 9, 26, 'pine');
  addForestCluster(-104, -84, 9, 9, 14, 'pine');
  addForestCluster(-76, -110, 7, 10, 10, 'birch');
  addForestCluster(51, -83, 6, 10, 12, 'pine', LAND_Y + 6.8);
  addForestCluster(-96, 48, 14, 7, 14, 'birch');
  addForestCluster(-104, 24, 7, 12, 10, 'birch');
  addForestCluster(108, -102, 14, 10, 16, 'pine');
  addForestCluster(188, -14, 10, 9, 16, 'pine');
  addForestCluster(170, 5, 7, 5, 9, 'pine');
  addForestCluster(102, 100, 9, 9, 12, 'pine');
  addForestCluster(122, 80, 6, 6, 8, 'birch');

  const pines = treeSpots.filter((t) => t.kind === 'pine');
  const birches = treeSpots.filter((t) => t.kind === 'birch');
  const color = new THREE.Color();

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.92 });
  const pineCrownGeo = new THREE.ConeGeometry(1.55, 3.8, 8);
  pineCrownGeo.translate(0, 3.6, 0);
  const pineCrown2Geo = new THREE.ConeGeometry(1.15, 2.8, 8);
  pineCrown2Geo.translate(0, 5.2, 0);
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });

  const pineTrunks = new THREE.InstancedMesh(trunkGeo, pineTrunkMat, pines.length);
  const pineCrowns1 = new THREE.InstancedMesh(pineCrownGeo, pineLeafMat, pines.length);
  const pineCrowns2 = new THREE.InstancedMesh(pineCrown2Geo, pineLeafMat, pines.length);
  pineTrunks.castShadow = true;
  pineCrowns1.castShadow = true;
  pineCrowns2.castShadow = true;

  pines.forEach((p, i) => {
    const s = 0.86 + ((i * 37) % 30) / 100;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, (i * 1.3) % (Math.PI * 2), 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(i, dummy.matrix);
    pineCrowns1.setMatrixAt(i, dummy.matrix);
    pineCrowns2.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.35 + ((i * 7) % 10) * 0.004, 0.42, 0.22 + ((i * 5) % 8) * 0.012);
    pineCrowns1.setColorAt(i, color);
    pineCrowns2.setColorAt(i, color.clone().offsetHSL(0, 0, 0.04));
  });
  pineTrunks.instanceMatrix.needsUpdate = true;
  pineCrowns1.instanceMatrix.needsUpdate = true;
  pineCrowns2.instanceMatrix.needsUpdate = true;
  if (pineCrowns1.instanceColor) pineCrowns1.instanceColor.needsUpdate = true;
  if (pineCrowns2.instanceColor) pineCrowns2.instanceColor.needsUpdate = true;
  pineTrunks.computeBoundingSphere();
  pineCrowns1.computeBoundingSphere();
  pineCrowns2.computeBoundingSphere();
  scene.add(pineTrunks, pineCrowns1, pineCrowns2);

  const birchTrunkMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.88 });
  const birchCrownGeo = new THREE.IcosahedronGeometry(1.7, 1);
  birchCrownGeo.translate(0, 3.8, 0);
  const birchLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const birchTrunks = new THREE.InstancedMesh(trunkGeo, birchTrunkMat, birches.length);
  const birchCrowns = new THREE.InstancedMesh(birchCrownGeo, birchLeafMat, birches.length);
  birchTrunks.castShadow = true;
  birchCrowns.castShadow = true;

  birches.forEach((b, i) => {
    const s = 0.85 + ((i * 29) % 30) / 100;
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, (i * 2.1) % (Math.PI * 2), 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    birchTrunks.setMatrixAt(i, dummy.matrix);
    birchCrowns.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.24 + ((i * 9) % 10) * 0.008, 0.46, 0.34 + ((i * 5) % 8) * 0.015);
    birchCrowns.setColorAt(i, color);
  });
  birchTrunks.instanceMatrix.needsUpdate = true;
  birchCrowns.instanceMatrix.needsUpdate = true;
  if (birchCrowns.instanceColor) birchCrowns.instanceColor.needsUpdate = true;
  birchTrunks.computeBoundingSphere();
  birchCrowns.computeBoundingSphere();
  scene.add(birchTrunks, birchCrowns);

  // Granite Skärgårdsklippor
  const boulderGeo = new THREE.DodecahedronGeometry(1.2, 0);
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
  const boulderCoords: Array<[number, number, number]> = [
    [-110, LAND_Y, -114], [-102, LAND_Y, -78], [-80, LAND_Y, -116],
    [164, LAND_Y, -21], [198, LAND_Y, 6], [195, LAND_Y, -18],
    [95, LAND_Y, 104], [128, LAND_Y, 102], [125, LAND_Y, 76],
    [-108, LAND_Y, 50], [64, LAND_Y, -108], [122, LAND_Y, -106],
    [146, -0.3, -44], [178, -0.3, 36], [76, -0.3, 54], [24, -0.3, 62],
  ];
  const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCoords.length);
  boulderCoords.forEach(([x, y, z], i) => {
    const s = 0.85 + ((i * 19) % 35) / 100;
    dummy.position.set(x, y + 0.3, z);
    dummy.rotation.set(i * 0.4, i * 1.1, 0);
    dummy.scale.set(s * 1.4, s * 0.7, s * 1.2);
    dummy.updateMatrix();
    boulders.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.6, 0.06, 0.4 + (i % 4) * 0.04);
    boulders.setColorAt(i, color);
  });
  boulders.instanceMatrix.needsUpdate = true;
  if (boulders.instanceColor) boulders.instanceColor.needsUpdate = true;
  boulders.computeBoundingSphere();
  scene.add(boulders);

  // 11. Volumetric God Rays (Directional sunlight shafts filtering through tall windows & street canyons)
  const godRaysGroup = new THREE.Group();
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffe7b8) },
      uOpacity: { value: 0.11 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.6);
        float verticalFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float alpha = fresnel * verticalFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const raySpots: Array<[number, number, number, number]> = [
    [0, LAND_Y, 4, 4.2],       // Stortorget Gamla Stan sunlit plaza shaft
    [11, LAND_Y, 12, 2.8],     // Kafé Kanel tall window beam
    [-12, LAND_Y, 12, 2.8],    // Stortorget 4 lobby window shaft
    [0, LAND_Y, -78, 5.5],     // Norrmalm glass towers canyon god ray
    [20, LAND_Y, -62, 3.2],    // Närköp 7-23 boulevard ray
    [-62, LAND_Y, 18, 3.4],    // Södermalm avenue shaft
    [95, LAND_Y, -6, 5.0],     // Frihamnen gantry harbour shaft
    [112, LAND_Y, 91, 3.2],    // Fyrholmen bakery ray
  ];
  const rayGeo = new THREE.ConeGeometry(1, 26, 16, 1, true);
  raySpots.forEach(([rx, ry, rz, rad]) => {
    const shaft = new THREE.Mesh(rayGeo, rayMat);
    shaft.scale.set(rad, 1, rad);
    shaft.position.set(rx + 6, ry + 11.5, rz + 5);
    // Align cone slant along sun direction (-55, -88, -45)
    shaft.rotation.set(-0.36, 0, 0.42);
    godRaysGroup.add(shaft);
  });
  scene.add(godRaysGroup);

  // 12. Subtle Floating Dust Motes in sunlit streets & windows
  const moteCount = 340;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = ((i * 73) % 260) - 110;
    motePos[i * 3 + 1] = LAND_Y + 0.6 + ((i * 37) % 14);
    motePos[i * 3 + 2] = ((i * 113) % 230) - 125;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xfff3d1,
    size: 0.16,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  scene.add(dustMotes);

  return {
    waterUniforms,
    tunnelLights,
    lighthouseBeam,
    godRaysGroup,
    dustMotes,
    obstacles,
  };
}
