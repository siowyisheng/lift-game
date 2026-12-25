import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** A three-step ramp for soft cel shading. */
function gradientMap(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

const cache = new Map<string, THREE.Material>();

export function toon(color: number, opts: { transparent?: boolean; opacity?: number; emissive?: number } = {}): THREE.MeshToonMaterial {
  const key = `${color}|${opts.opacity ?? 1}|${opts.emissive ?? 0}`;
  const hit = cache.get(key);
  if (hit) return hit as THREE.MeshToonMaterial;
  const m = new THREE.MeshToonMaterial({
    color,
    gradientMap: gradientMap(),
    transparent: opts.transparent ?? (opts.opacity ?? 1) < 1,
    opacity: opts.opacity ?? 1,
    emissive: opts.emissive ?? 0x000000,
  });
  cache.set(key, m);
  return m;
}

export const LINE = new THREE.LineBasicMaterial({ color: 0x4a3b52, transparent: true, opacity: 0.55 });

/** A box with crisp dark outlines, for readability. */
export function outlinedBox(w: number, h: number, d: number, material: THREE.Material, outline = true): THREE.Object3D {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, material);
  if (!outline) return mesh;
  const group = new THREE.Group();
  group.add(mesh);
  group.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), LINE));
  return group;
}

export function lighten(color: number, t: number): number {
  return new THREE.Color(color).lerp(new THREE.Color(0xffffff), t).getHex();
}

export function darken(color: number, t: number): number {
  return new THREE.Color(color).lerp(new THREE.Color(0x2b2433), t).getHex();
}
