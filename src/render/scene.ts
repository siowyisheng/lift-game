import * as THREE from 'three';
import { FLIGHT_MODELS, type FlightKind, LIFT_MODELS, type LiftModelId } from '../sim/models';
import type { Simulation } from '../sim/sim';
import { BuildingView } from './buildingView';
import { disposeTree } from './labels';
import { PeopleView } from './peopleView';
import { skyColors } from './sky';
import { toon } from './toon';
import { TransportView } from './transportView';
import { CAR_W, DEPTH, FLOOR_H, SLAB, floorY } from './world';

export type Ghost =
  | { kind: 'lift'; model: LiftModelId; x: number; bottom: number; top: number; ok: boolean }
  | { kind: 'flights'; flight: FlightKind; pieces: { floor: number; x: number; flip: boolean; ok: boolean }[]; dir: 1 | -1 | 0 }
  | null;

export interface SceneState {
  selectedId: number | null;
  hoverLamp: { liftId: number; floor: number } | null;
  ghost: Ghost;
}

const FOV = 24;
/** Plane used for picking: the front of the Building, where people and Stop Rails are. */
const PICK_Z = DEPTH / 2 - 0.1;

/**
 * The 3D view: a perspective camera locked side-on (see
 * docs/adr/0004-three-js-locked-side-view.md), with pan and zoom only.
 */
export class Scene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  readonly scene = new THREE.Scene();
  readonly building = new BuildingView();
  readonly transports = new TransportView();
  readonly people = new PeopleView();
  private ghostGroup = new THREE.Group();
  private ghostKey = '';
  private sky: THREE.Mesh;
  private skyKey = -1;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private center = new THREE.Vector2(0, 0);
  private distance = 40;
  private bounds = { minX: 0, maxX: 20, minY: 0, maxY: 20 };
  readonly el: HTMLElement;
  /** Bumped whenever the camera moves, so screen-space overlays know to re-place. */
  cameraVersion = 0;

  constructor(container: HTMLElement) {
    this.el = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.append(this.renderer.domElement);
    this.hemi = new THREE.HemisphereLight(0xfff4e8, 0x9a8a7a, 1.4);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.6);
    this.sun.position.set(-20, 40, 50);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.scene.add(this.building.group, this.transports.group, this.people.group, this.ghostGroup);
    const skyGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3));
    this.sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, depthWrite: false }));
    this.sky.renderOrder = -1;
    this.camera.add(this.sky);
    this.scene.add(this.camera);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  load(sim: Simulation): void {
    this.transports.clear();
    this.building.load(sim);
    this.building.update(sim);
    const b = sim.building;
    this.bounds = { minX: -4, maxX: b.width + 4, minY: floorY(b.lowest) - 1, maxY: floorY(b.highest + 1) + 1.5 };
    this.setGhost(null);
    this.skyKey = -1;
    this.fit();
  }

  /** Frame the whole Building. */
  fit(): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // Leave room for the HUD and toolbar.
    const needH = (maxY - minY) * 1.25 + 4;
    const needW = ((maxX - minX) * 1.15 + 6) * (h / w);
    this.distance = Math.min(260, Math.max(needH, needW) / (2 * t));
    this.center.set((minX + maxX) / 2, (minY + maxY) / 2 + 0.6);
    if (maxY - minY > 60) {
      // Very tall: start at street level rather than tiny.
      this.distance = 30 / (2 * t) * 1.6;
      this.center.set((minX + maxX) / 2, Math.max(minY + 8, 8));
    }
    this.applyCamera();
  }

  resize(): void {
    const w = this.el.clientWidth || window.innerWidth;
    const h = this.el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyCamera();
  }

  private applyCamera(): void {
    const { minX, maxX, minY, maxY } = this.bounds;
    this.distance = Math.max(8, Math.min(260, this.distance));
    this.center.x = Math.max(minX, Math.min(maxX, this.center.x));
    this.center.y = Math.max(minY, Math.min(maxY, this.center.y));
    this.camera.position.set(this.center.x, this.center.y, this.distance + DEPTH / 2);
    this.camera.lookAt(this.center.x, this.center.y, 0);
    this.camera.updateMatrixWorld();
    // Keep the sky plane filling the view, just inside the far plane.
    const far = 500;
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.sky.position.set(0, 0, -far);
    this.sky.scale.set(far * t * this.camera.aspect * 1.05, far * t * 1.05, 1);
    this.cameraVersion++;
  }

  /** Pan by a drag of (dx, dy) screen pixels. */
  panBy(dx: number, dy: number): void {
    const perPx = this.worldPerPixel();
    this.center.x -= dx * perPx;
    this.center.y += dy * perPx;
    this.applyCamera();
  }

  /** Zoom by `factor` (>1 zooms out) keeping the point under the cursor fixed. */
  zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.pick(clientX, clientY);
    this.distance *= factor;
    this.applyCamera();
    const after = this.pick(clientX, clientY);
    if (before && after) {
      this.center.x += before.x - after.x;
      this.center.y += before.y - after.y;
      this.applyCamera();
    }
  }

  private worldPerPixel(): number {
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    return (2 * (this.distance + DEPTH / 2 - PICK_Z) * t) / (this.el.clientHeight || 1);
  }

  /** The world point on the Building's front under a screen position. */
  pick(clientX: number, clientY: number): THREE.Vector2 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -PICK_Z);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return new THREE.Vector2(hit.x, hit.y);
  }

  /** Screen position (CSS pixels within the stage) of a world point. */
  project(x: number, y: number, z = PICK_Z): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.el.clientWidth, y: ((1 - v.y) / 2) * this.el.clientHeight };
  }

  /** World units per CSS pixel at the Building front, for sizing overlays. */
  get scale(): number {
    return 1 / this.worldPerPixel();
  }

  render(sim: Simulation, state: SceneState, dt: number): void {
    this.updateSky(sim.clockMinute);
    this.building.update(sim);
    this.transports.update(sim, state.selectedId, state.hoverLamp, dt);
    this.people.update(sim, dt);
    this.setGhost(state.ghost);
    this.renderer.render(this.scene, this.camera);
  }

  private updateSky(minute: number): void {
    const key = Math.floor(minute / 4);
    if (key === this.skyKey) return;
    this.skyKey = key;
    const { top, bottom, light } = skyColors(minute);
    const colors = this.sky.geometry.getAttribute('color') as THREE.BufferAttribute;
    const t = new THREE.Color(top);
    const b = new THREE.Color(bottom);
    // PlaneGeometry vertex order: top-left, top-right, bottom-left, bottom-right.
    [t, t, b, b].forEach((c, i) => colors.setXYZ(i, c.r, c.g, c.b));
    colors.needsUpdate = true;
    this.hemi.intensity = 0.9 + 0.6 * light;
    this.sun.intensity = 0.6 + 1.1 * light;
  }

  private setGhost(ghost: Ghost): void {
    const key = JSON.stringify(ghost);
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    disposeTree(this.ghostGroup);
    this.ghostGroup.clear();
    if (!ghost) return;
    const good = 0x7cd67c;
    const bad = 0xe0524f;
    if (ghost.kind === 'lift') {
      const y0 = floorY(ghost.bottom);
      const h = floorY(ghost.top + 1) - SLAB - y0;
      const color = ghost.ok ? LIFT_MODELS[ghost.model].color : bad;
      const m = new THREE.Mesh(new THREE.BoxGeometry(CAR_W + 0.15, h, DEPTH * 0.7), toon(color, { opacity: 0.5 }));
      m.position.set(ghost.x + CAR_W / 2 + 0.06, y0 + h / 2, 0);
      this.ghostGroup.add(m);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: ghost.ok ? 0x3a7a3a : bad }));
      edge.position.copy(m.position);
      this.ghostGroup.add(edge);
    } else {
      const model = FLIGHT_MODELS[ghost.flight];
      for (const p of ghost.pieces) {
        const w = model.width;
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.lineTo(w, FLOOR_H);
        shape.lineTo(w, 0);
        shape.lineTo(0, 0);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false });
        const color = p.ok ? (ghost.flight === 'escalator' ? (ghost.dir === -1 ? 0xffc29f : 0x9fe0c6) : model.color) : bad;
        const mesh = new THREE.Mesh(geo, toon(color, { opacity: 0.55 }));
        mesh.position.set(p.flip ? p.x + w : p.x, floorY(p.floor), -0.7);
        if (p.flip) mesh.scale.x = -1;
        this.ghostGroup.add(mesh);
      }
    }
    void good;
  }
}
