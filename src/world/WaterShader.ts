import * as THREE from 'three';

export interface PoolWater {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  triggerRipple: (x: number, z: number, strength?: number) => void;
  setTheme: (deepHex: number, shallowHex: number, fogHex: number, fogDensity: number) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export function createPoolWater(width = 88, depth = 94): PoolWater {
  const geo = new THREE.PlaneGeometry(width, depth, 48, 48);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uRipplePos: { value: new THREE.Vector2(0, 0) },
    uRippleAge: { value: 99 },
    uRippleStrength: { value: 1.0 },
    uDeepColor: { value: new THREE.Color(0x09302c) },
    uShallowColor: { value: new THREE.Color(0x26796d) },
    uFogColor: { value: new THREE.Color(0x163d37) },
    uFogDensity: { value: 0.021 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      uniform vec2 uRipplePos;
      uniform float uRippleAge;
      uniform float uRippleStrength;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      varying float vRippleMask;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.x * 0.82 + uTime * 1.35) * cos(wp.z * 0.78 - uTime * 1.05) * 0.028;
        float w2 = sin((wp.x + wp.z) * 1.65 - uTime * 2.1) * 0.012;
        float dist = length(wp.xz - uRipplePos);
        float ring = exp(-dist * 0.38) * exp(-uRippleAge * 1.25) * uRippleStrength;
        float rippleWave = sin(dist * 5.2 - uRippleAge * 13.5) * ring * 0.075;
        wp.y += w1 + w2 + rippleWave;
        vWave = w1 + w2 + rippleWave;
        vRippleMask = smoothstep(0.02, 0.35, abs(sin(dist * 5.2 - uRippleAge * 13.5)) * ring);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vWave;
      varying float vRippleMask;

      void main() {
        // Subtle submerged pool tile grid visible beneath murky green-turquoise water (Video 1 vibe)
        vec2 gridUv = fract(vWorldPos.xz * 0.55 + vec2(vWave * 0.85, vWave * 0.65));
        float groutX = smoothstep(0.0, 0.045, gridUv.x) * smoothstep(0.0, 0.045, 1.0 - gridUv.x);
        float groutY = smoothstep(0.0, 0.045, gridUv.y) * smoothstep(0.0, 0.045, 1.0 - gridUv.y);
        float tileMask = groutX * groutY;

        float caustics = sin(vWorldPos.x * 1.8 + uTime * 1.2) * cos(vWorldPos.z * 1.9 - uTime * 1.4);
        caustics = smoothstep(0.25, 0.95, caustics) * 0.14;

        vec3 baseCol = mix(uDeepColor, uShallowColor, 0.38 + tileMask * 0.42 + vWave * 3.8);
        baseCol += vec3(0.18, 0.44, 0.38) * caustics;

        // Crisp Fresnel grazing sheen + ripple foam
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(viewDir.y, 0.0, 1.0), 3.0);
        baseCol = mix(baseCol, vec3(0.45, 0.78, 0.70), fresnel * 0.35);
        baseCol += vec3(0.75, 0.96, 0.90) * vRippleMask * 0.55;

        // Exponential squared fog matching scene.fog
        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(camDist * uFogDensity, 2.0));
        vec3 finalCol = mix(baseCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(finalCol, 0.94);
      }
    `,
    transparent: true,
    depthWrite: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0;
  mesh.name = 'PoolroomsWaterSurface';

  let rippleAge = 99;

  return {
    mesh,
    triggerRipple(x: number, z: number, strength = 1.0) {
      uniforms.uRipplePos.value.set(x, z);
      uniforms.uRippleAge.value = 0;
      uniforms.uRippleStrength.value = strength;
      rippleAge = 0;
    },
    setTheme(deepHex: number, shallowHex: number, fogHex: number, fogDensity: number) {
      uniforms.uDeepColor.value.setHex(deepHex);
      uniforms.uShallowColor.value.setHex(shallowHex);
      uniforms.uFogColor.value.setHex(fogHex);
      uniforms.uFogDensity.value = fogDensity;
    },
    update(dt: number, elapsed: number) {
      uniforms.uTime.value = elapsed;
      if (rippleAge < 10) {
        rippleAge += dt;
        uniforms.uRippleAge.value = rippleAge;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
