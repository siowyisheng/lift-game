import * as THREE from 'three';

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", system-ui, sans-serif';

/** A flat sign with text, as a mesh `width` units wide. */
export function textPlane(text: string, opts: { width: number; height: number; bg?: string; fg?: string; bold?: boolean }): THREE.Mesh {
  const scale = 128;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(32, Math.round(opts.width * scale));
  canvas.height = Math.max(16, Math.round(opts.height * scale));
  const g = canvas.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    const r = canvas.height * 0.3;
    g.beginPath();
    g.roundRect(0, 0, canvas.width, canvas.height, r);
    g.fill();
  }
  g.fillStyle = opts.fg ?? '#4a3b52';
  let size = canvas.height * 0.62;
  g.font = `${opts.bold === false ? 500 : 800} ${size}px ${FONT}`;
  while (g.measureText(text).width > canvas.width * 0.92 && size > 8) {
    size -= 2;
    g.font = `${opts.bold === false ? 500 : 800} ${size}px ${FONT}`;
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, canvas.width / 2, canvas.height / 2 + size * 0.05);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(opts.width, opts.height), mat);
}

export function disposeTree(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const x of mats) {
      const map = (x as THREE.MeshBasicMaterial).map;
      // Shared toon materials live in a cache; only dispose one-off textured materials.
      if (map) {
        map.dispose();
        x.dispose();
      }
    }
  });
}
