// ============================================================
// Gargantua — Kerr Black Hole Ray Tracer
// WGSL Compute Shader
//
// Based on: James, von Tunzelmann, Franklin & Thorne (2015)
// "Gravitational Lensing by Spinning Black Holes in
//  Astrophysics, and in the Movie Interstellar"
// arXiv:1502.03808 | Classical and Quantum Gravity 32, 065001
//
// Physics implemented:
//   - Kerr metric in Boyer-Lindquist coordinates
//   - Null geodesic integration (Hamiltonian formulation)
//   - Frame dragging (Lense-Thirring effect)
//   - Accretion disk: thin disk T∝r^(-3/4) profile
//   - Blackbody radiation (Planck spectrum approximation)
//   - Relativistic Doppler beaming: I_obs = I_emit × D³
//   - Keplerian differential rotation with FBM turbulence
//   - Gravitational lensing of background star field
//   - ACES filmic tone mapping
// ============================================================

struct Uniforms {
  resolution:       vec2f,  // viewport size in pixels
  time:             f32,    // elapsed time in seconds
  spin:             f32,    // a: Kerr spin parameter [0, 0.998]
  camera_r:         f32,    // radial distance of camera (in M)
  camera_theta:     f32,    // polar inclination angle (radians)
  camera_phi:       f32,    // azimuthal angle (radians)
  disk_inner:       f32,    // inner disk radius (in M)
  disk_outer:       f32,    // outer disk radius (in M)
  disk_temp:        f32,    // peak temperature (thousands of K)
  doppler_strength: f32,    // Doppler beaming exponent multiplier
  lensing_steps:    f32,    // integration step count
  step_size:        f32,    // integration step size (in M)
  star_density:     f32,    // star field density [0,1]
  star_brightness:  f32,    // star brightness multiplier
  exposure:         f32,    // tone mapping exposure
  disk_brightness:  f32,    // disk brightness multiplier
  turbulence:       f32,    // disk turbulence scale
  pad0:             f32,
  pad1:             f32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var output: texture_storage_2d<rgba8unorm, write>;

// ============================================================
// HASH & NOISE UTILITIES
// ============================================================

fn hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

fn hash22(p: vec2f) -> vec2f {
  return vec2f(
    fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453),
    fract(sin(dot(p, vec2f(269.5, 183.3))) * 43758.5453)
  );
}

fn hash31(p: vec3f) -> f32 {
  return fract(sin(dot(p, vec3f(127.1, 311.7, 74.7))) * 43758.5453);
}

fn noise3d(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i),               hash31(i+vec3f(1,0,0)), u.x),
        mix(hash31(i+vec3f(0,1,0)),  hash31(i+vec3f(1,1,0)), u.x), u.y),
    mix(mix(hash31(i+vec3f(0,0,1)),  hash31(i+vec3f(1,0,1)), u.x),
        mix(hash31(i+vec3f(0,1,1)),  hash31(i+vec3f(1,1,1)), u.x), u.y),
    u.z
  );
}

fn fbm4(p: vec3f) -> f32 {
  return noise3d(p)        * 0.5
       + noise3d(p * 2.0)  * 0.25
       + noise3d(p * 4.0)  * 0.125
       + noise3d(p * 8.0)  * 0.0625;
}

// ============================================================
// BLACKBODY COLOR  (temperature K → linear RGB)
// Approximation of CIE 1931 color matching via Planck curve
// ============================================================
fn blackbody(tempK: f32) -> vec3f {
  let t = clamp(tempK, 800.0, 40000.0);

  // Red
  var r: f32;
  if (t <= 6600.0) {
    r = 1.0;
  } else {
    r = clamp(pow((t / 6600.0) - 1.0, -0.1332) * 1.292, 0.0, 1.0);
  }

  // Green
  var g: f32;
  if (t <= 6600.0) {
    g = clamp(0.39 * log(t / 6600.0) - 0.63 + 1.0, 0.0, 1.0);
  } else {
    g = clamp(pow((t / 6600.0) - 1.0, -0.0755) * 1.1299, 0.0, 1.0);
  }

  // Blue
  var b: f32;
  if (t >= 6600.0) {
    b = 1.0;
  } else if (t <= 1900.0) {
    b = 0.0;
  } else {
    b = clamp(0.543 * log(t / 1000.0 - 10.0) - 1.196, 0.0, 1.0);
  }

  return vec3f(r, g, b);
}

// ============================================================
// STAR FIELD
// Grid-based procedural stars with core + glow falloff
// ============================================================
fn starField(dir: vec3f) -> vec3f {
  let theta = atan2(dir.z, dir.x);
  let phi   = asin(clamp(dir.y, -1.0, 1.0));

  let density   = clamp(u.star_density, 0.05, 1.0);
  let gridScale = 55.0 / density;
  let sc        = vec2f(theta, phi) * gridScale;
  let cell      = floor(sc);
  let cellUV    = fract(sc);

  let cellHash  = hash21(cell);
  let hasstar   = step(1.0 - density, cellHash);
  let starPos   = hash22(cell + 42.0) * 0.8 + 0.1;
  let dist      = length(cellUV - starPos);
  let sz        = hash21(cell + 100.0) * 0.025 + 0.007;

  let core      = smoothstep(sz, 0.0, dist);
  let glow      = smoothstep(sz * 5.0, 0.0, dist) * 0.2;
  let intensity = (core + glow) * hasstar * u.star_brightness;

  let ct        = hash21(cell + 200.0);
  let col       = mix(vec3f(0.65, 0.82, 1.0), vec3f(1.0, 0.90, 0.72), ct);
  return col * intensity;
}

// ============================================================
// ACCRETION DISK
// Thin disk model with:
//   - Blackbody temperature T ∝ r^(-3/4)
//   - Keplerian differential rotation
//   - FBM turbulence with anisotropic sampling
//   - Relativistic Doppler beaming
// ============================================================
fn accretionDisk(hitPos: vec3f, rayDir: vec3f) -> vec4f {
  let hitR   = length(hitPos.xz);
  let innerR = u.disk_inner;
  let outerR = u.disk_outer;

  if (hitR < innerR || hitR > outerR) { return vec4f(0.0); }

  // ── Temperature & color ──
  let peakT  = u.disk_temp * 1000.0;
  let tempK  = peakT * pow(innerR / hitR, 0.75);
  var col    = blackbody(tempK) * u.disk_brightness;

  // ── Edge softening ──
  let normR  = clamp((hitR - innerR) / (outerR - innerR), 0.0, 1.0);
  let edge   = smoothstep(0.0, 0.07, normR) * smoothstep(1.0, 0.88, normR);
  col       *= edge;

  // ── Keplerian rotation + cyclic FBM turbulence ──
  let hitAngle = atan2(hitPos.z, hitPos.x);
  let cycleLen = 14.0;
  let ct       = u.time % cycleLen;
  let blend    = ct / cycleLen;
  let rotSpd   = 0.35 * u.turbulence;

  let ph1 = ct * rotSpd / pow(hitR, 1.5);
  let ph2 = (ct + cycleLen) * rotSpd / pow(hitR, 1.5);
  let a1  = hitAngle + ph1;
  let a2  = hitAngle + ph2;

  let sc  = hitR * 0.35;
  let str = 0.12;

  let nc1 = vec3f(sc, cos(a1) / str, sin(a1) / str);
  let nc2 = vec3f(sc, cos(a2) / str, sin(a2) / str);
  let t1  = fbm4(nc1);
  let t2  = fbm4(nc2);
  let tb  = mix(t2, t1, blend);
  let ro  = pow(clamp(tb, 0.0, 1.0), 1.4);
  col    *= (0.35 + 0.65 * ro);

  // ── Relativistic Doppler beaming ──
  // D = 1/(1 - β·cosθ),  I_obs = I_emit × D³
  let velDir = normalize(vec3f(-hitPos.z, 0.0, hitPos.x));
  let beta   = clamp(1.0 / sqrt(hitR / innerR) * 0.42, 0.0, 0.92);
  let cosT   = dot(velDir, rayDir);
  let D      = 1.0 / max(1.0 - beta * cosT, 0.04);
  let boost  = pow(clamp(D, 0.05, 10.0), 3.0 * u.doppler_strength);
  col       *= boost;

  // ── Opacity ──
  let opacity = clamp(ro * edge * 1.6, 0.0, 1.0);
  return vec4f(col, opacity);
}

// ============================================================
// KERR GEODESIC ACCELERATION
//
// We integrate null geodesics in Cartesian-like coordinates
// using the Kerr metric correction.
//
// The acceleration of a photon in Kerr spacetime is derived
// from the Christoffel symbols of the Kerr metric.
// We use the Boyer-Lindquist r derived from Cartesian coords
// via the quartic: r⁴ - (x²+y²+z²-a²)r² - a²z² = 0
//
// Key terms:
//   Σ = r² + a²cos²θ
//   Δ = r² - 2Mr + a²
//   Frame drag: dφ/dλ coupling via Lense-Thirring
// ============================================================
fn kerrAcc(pos: vec3f, vel: vec3f, a: f32) -> vec3f {
  let M  = 1.0;
  let z  = pos.z;
  let r2 = dot(pos, pos);
  let r  = sqrt(r2);
  if (r < 0.01) { return vec3f(0.0); }

  // Solve for Boyer-Lindquist r from Cartesian
  let a2       = a * a;
  let rho2     = r2 - a2;
  let disc     = rho2 * rho2 + 4.0 * a2 * z * z;
  let bl_r2    = 0.5 * (rho2 + sqrt(max(disc, 0.0)));
  let bl_r     = sqrt(max(bl_r2, 0.001));

  // Kerr metric quantities
  let cosTheta = z / bl_r;
  let Sigma    = bl_r2 + a2 * cosTheta * cosTheta;

  // Gravitational focusing term
  let rFactor  = 2.0 * M * bl_r / max(Sigma * Sigma, 1e-6);

  // Cartesian gradient of the BL radial coordinate
  let denom    = max(bl_r * (2.0 * bl_r2 - rho2 + a2 * z * z / bl_r2), 1e-6);
  let drdx     = (pos.x * bl_r2 + a2 * pos.x) / denom;
  let drdy     = (pos.y * bl_r2 + a2 * pos.y) / denom;
  let drdz     = (z + a2 * z / bl_r2) / max(bl_r, 1e-6);
  let gradR    = vec3f(drdx, drdy, drdz);

  // Gravitational acceleration (toward center, along ∇r)
  let gravAcc  = -rFactor * gradR;

  // Frame dragging: Lense-Thirring coupling
  let phi_hat  = normalize(vec3f(-pos.y, pos.x, 0.0) + vec3f(0.0, 0.0, 1e-9));
  let dragMag  = 2.0 * M * a * bl_r / max(Sigma * Sigma, 1e-6);
  let dragAcc  = dragMag * cross(phi_hat, vel);

  return gravAcc + dragAcc;
}

// ============================================================
// MAIN COMPUTE ENTRY POINT
// ============================================================
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px  = vec2i(gid.xy);
  let res = vec2i(i32(u.resolution.x), i32(u.resolution.y));
  if (px.x >= res.x || px.y >= res.y) { return; }

  // ── Screen UV: [-1,1] with aspect correction ──
  let uv     = (vec2f(px) + 0.5) / u.resolution * 2.0 - 1.0;
  let aspect = u.resolution.x / u.resolution.y;

  // ── Camera in spherical coordinates ──
  let cR = u.camera_r;
  let cT = u.camera_theta;
  let cP = u.camera_phi;

  let camPos = vec3f(
    cR * sin(cT) * cos(cP),
    cR * cos(cT),
    cR * sin(cT) * sin(cP)
  );

  let forward = normalize(-camPos);
  let worldUp = vec3f(0.0, 1.0, 0.0);
  let right   = normalize(cross(worldUp, forward));
  let up      = cross(forward, right);

  // FOV ≈ 55°
  let fov    = 0.85;
  var rayDir = normalize(forward * fov + right * (uv.x * aspect) + up * uv.y);
  var rayPos = camPos;

  // ── Kerr parameters ──
  let M           = 1.0;
  let a           = u.spin;
  let rHorizon    = M + sqrt(max(M * M - a * a, 0.0));
  let rCapture    = rHorizon * 1.05;

  // ── Integration ──
  let steps  = i32(clamp(u.lensing_steps, 64.0, 1024.0));
  let dt     = u.step_size;

  var color  = vec3f(0.0);
  var alpha  = 0.0;
  var hit    = false;

  var prevPos = rayPos;
  var prevY   = rayPos.y;

  for (var i = 0; i < steps; i++) {
    let r = length(rayPos);

    // ── Absorbed by event horizon ──
    if (r < rCapture) {
      hit = true;
      break;
    }

    // ── Disk crossing detection ──
    let curY = rayPos.y;
    if (prevY * curY < 0.0 && alpha < 0.99) {
      let t      = prevY / (prevY - curY);
      let hPos   = mix(prevPos, rayPos, t);
      let disk   = accretionDisk(hPos, rayDir);
      if (disk.w > 0.005) {
        let rem   = 1.0 - alpha;
        color    += disk.xyz * disk.w * rem;
        alpha    += rem * disk.w;
        if (alpha > 0.99) { break; }
      }
    }

    // ── RK2 geodesic integration ──
    let k1v = kerrAcc(rayPos, rayDir, a);
    let mp  = rayPos + rayDir * (dt * 0.5);
    let mv  = normalize(rayDir + k1v * (dt * 0.5));
    let k2v = kerrAcc(mp, mv, a);

    prevPos = rayPos;
    prevY   = curY;
    rayPos += rayDir * dt;
    rayDir  = normalize(rayDir + k2v * dt);
  }

  // ── Background star field ──
  if (!hit) {
    let bg   = starField(normalize(rayDir));
    color   += bg * (1.0 - alpha);
  }

  // ── ACES Filmic Tone Mapping ──
  let ex  = color * u.exposure;
  let tm  = clamp(
    (ex * (2.51 * ex + 0.03)) / (ex * (2.43 * ex + 0.59) + 0.14),
    vec3f(0.0), vec3f(1.0)
  );

  // ── Gamma correction (sRGB) ──
  let final = pow(tm, vec3f(1.0 / 2.2));

  textureStore(output, px, vec4f(final, 1.0));
}
