// Helpers for building lots of scenery cheaply.
//
// A *prefab* is a list of parts (geometry + material + local transform). prefab()
// merges all parts that share a material into one geometry, and instancedPrefab()
// draws every copy of it with one InstancedMesh per material, so a forest of
// hundreds of trees costs only a few draw calls.

import * as THREE from 'three';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Matrix from position, rotation [pitch x, yaw y, roll z] (yaw applied first) and scale. */
export function compose(p, r = [0, 0, 0], s = 1) {
  _e.set(r[0], r[1], r[2], 'YXZ');
  _q.setFromEuler(_e);
  if (typeof s === 'number') _s.set(s, s, s);
  else _s.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_v.set(p[0], p[1], p[2]), _q, _s);
}

export const part = (geometry, material, p = [0, 0, 0], r = [0, 0, 0], s = 1, opts = {}) => ({
  geometry, material, matrix: compose(p, r, s), ...opts,
});

/** Merges geometries (each with its matrix) into one non-indexed geometry. */
export function mergeTransformed(list) {
  let count = 0;
  const prepared = list.map(({ geometry, matrix }) => {
    const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone());
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(matrix);
    count += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let hasUv = false;
  let off = 0;
  for (const g of prepared) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    if (g.attributes.uv) {
      uv.set(g.attributes.uv.array, off * 2);
      hasUv = true;
    }
    off += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (hasUv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

/** Groups parts by material and merges each group. */
export function prefab(parts) {
  const groups = new Map();
  for (const p of parts) {
    const key = `${p.material.uuid}|${p.colorize ? 1 : 0}|${p.castShadow === false ? 0 : 1}`;
    if (!groups.has(key)) groups.set(key, { material: p.material, colorize: !!p.colorize, castShadow: p.castShadow ?? true, list: [] });
    groups.get(key).list.push(p);
  }
  return [...groups.values()].map((gr) => ({
    material: gr.material,
    colorize: gr.colorize,
    castShadow: gr.castShadow,
    geometry: mergeTransformed(gr.list),
  }));
}

/**
 * Draws a prefab at every transform. `colors` (one THREE.Color per instance) tints the
 * parts marked colorize. Instances close to the road (`near[i]` true) cast shadows,
 * the rest do not, which keeps the shadow pass cheap.
 */
export function instancedPrefab(pf, transforms, { colors = null, near = null, shadows = true } = {}) {
  const g = new THREE.Group();
  if (!transforms.length) return g;
  const sets = near && shadows
    ? [transforms.map((t, i) => (near[i] ? i : -1)).filter((i) => i >= 0), transforms.map((t, i) => (near[i] ? -1 : i)).filter((i) => i >= 0)]
    : [transforms.map((t, i) => i)];
  sets.forEach((ids, setIndex) => {
    if (!ids.length) return;
    for (const pt of pf) {
      const im = new THREE.InstancedMesh(pt.geometry, pt.material, ids.length);
      ids.forEach((id, k) => {
        im.setMatrixAt(k, transforms[id]);
        if (pt.colorize && colors) im.setColorAt(k, colors[id]);
      });
      im.castShadow = shadows && pt.castShadow && (sets.length === 1 || setIndex === 0);
      im.receiveShadow = false;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      g.add(im);
    }
  });
  return g;
}

/**
 * Instanced prefab whose transforms change every frame (birds, penguins, UFOs …).
 * update(i, matrix) must write the i-th transform. Returns { group, update(t) }.
 */
export function animatedPrefab(pf, count, write) {
  const g = new THREE.Group();
  const meshes = pf.map((pt) => {
    const im = new THREE.InstancedMesh(pt.geometry, pt.material, count);
    im.castShadow = false;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    g.add(im);
    return { im, pt };
  });
  const m = new THREE.Matrix4();
  return {
    group: g,
    meshes,
    update(t) {
      for (let i = 0; i < count; i++) {
        write(i, t, m);
        for (const { im } of meshes) im.setMatrixAt(i, m);
      }
      for (const { im } of meshes) im.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Collects one-off meshes and merges them per material (unique props, buildings …). */
export class StaticBatch {
  constructor() {
    this.parts = [];
  }

  add(geometry, material, matrix, opts = {}) {
    this.parts.push({ geometry, material, matrix, ...opts });
  }

  /** Adds every mesh in an Object3D tree (positions relative to the world). */
  addObject(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (o.isMesh) this.add(o.geometry, o.material, o.matrixWorld.clone(), { castShadow: o.castShadow });
    });
  }

  build({ shadows = true } = {}) {
    const g = new THREE.Group();
    for (const pt of prefab(this.parts)) {
      const m = new THREE.Mesh(pt.geometry, pt.material);
      m.castShadow = shadows && pt.castShadow;
      m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }
}

export { _m as scratchMatrix };
