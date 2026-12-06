import * as THREE from "three";

/**
 * Soft glowing points (stars, fireflies, motes). Per-point attributes:
 * aSize (multiplier), aAlpha (0..1, set from the CPU or constant), aColor.
 * Sizes shrink with distance like real points; additive by default.
 */
export function glowPointsMaterial({ size = 1, additive = true, twinkle = 0 }: { size?: number; additive?: boolean; twinkle?: number } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: size },
      uScale: { value: 400 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uTwinkle: { value: twinkle },
    },
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
      uniform float uSize; uniform float uScale; uniform float uTime; uniform float uTwinkle;
      varying float vAlpha; varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 1.0 - uTwinkle * 0.5 * (1.0 + sin(uTime * (1.5 + fract(aSize * 13.7) * 3.0) + aSize * 40.0));
        vAlpha = aAlpha * tw;
        vColor = aColor;
        gl_PointSize = uSize * aSize * uScale / max(-mv.z, 0.1);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha; varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = exp(-d * d * 5.0) + smoothstep(0.35, 0.0, d) * 0.6;
        gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

/** A Points geometry with position / aSize / aAlpha / aColor attributes for glowPointsMaterial. */
export function glowGeometry(count: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  return g;
}

/** Linear-space RGB for a CSS hex colour (for aColor). */
export function linear(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

/** A soft radial gradient texture (halos, light pools). */
export function radialTexture(inner: string, outer: string, size = 128): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
