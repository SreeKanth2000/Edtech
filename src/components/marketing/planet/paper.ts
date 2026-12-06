import * as THREE from "three";

/** Soft paper colours for scene objects. */
export const PAPER = {
  coral: "#ff8a7e",
  yellow: "#ffd25e",
  mint: "#6fdcb6",
  blue: "#6fa8ff",
  deepBlue: "#3d7cf0",
  white: "#fffaf2",
  wood: "#f2c48d",
  ink: "#1b2340",
} as const;

/** Deterministic pseudo-random in [0, 1) from a number. */
export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * "Crumple" a geometry: nudge every vertex by up to `amount` of the object's
 * size, using its position as the seed so shared corners move together (no
 * cracks). Returns a non-indexed geometry ready for flat shading.
 */
export function crumple(geometry: THREE.BufferGeometry, amount = 0.015, seed = 1): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeBoundingSphere();
  const size = (g.boundingSphere?.radius ?? 1) * 2;
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = Math.round(x * 1000) * 0.131 + Math.round(y * 1000) * 0.719 + Math.round(z * 1000) * 0.377 + seed * 13.7;
    pos.setXYZ(
      i,
      x + (hash(k) - 0.5) * 2 * amount * size,
      y + (hash(k + 1.3) - 0.5) * 2 * amount * size,
      z + (hash(k + 2.9) - 0.5) * 2 * amount * size,
    );
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

const paperMaterials = new Map<string, THREE.MeshStandardMaterial>();

/** Shared matte, flat-shaded paper material per colour. */
export function paperMaterial(color: string): THREE.MeshStandardMaterial {
  let m = paperMaterials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    paperMaterials.set(color, m);
  }
  return m;
}

export const edgeMaterial = new THREE.LineBasicMaterial({ color: PAPER.ink, transparent: true, opacity: 0.28 });

/** Folded-paper edges for a geometry (creases sharper than `angle` degrees). */
export function edges(geometry: THREE.BufferGeometry, angle = 25): THREE.EdgesGeometry {
  return new THREE.EdgesGeometry(geometry, angle);
}

/** True when a 3D pointer event actually landed on a real link, button or input in the page. */
export function overDomControl(e: { nativeEvent: Event }): boolean {
  const t = e.nativeEvent.target as Element | null;
  return Boolean(t?.closest?.("a, button, input, textarea, select, label, [role=button]"));
}

/** Orientation that points an object's +Y along `dir` (for things standing on the planet). */
export function upTo(dir: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
}
