// ============================================================
// Gargantua — Kerr Black Hole Ray Tracer
// WebGL 2 Fragment Shader (GLSL 300 es)
// WebGL fallback — forward-compatible with the WebGPU WGSL version
//
// Same physics as the WGSL compute shader:
//   - Kerr metric geodesics (Boyer-Lindquist, RK2)
//   - Frame dragging (Lense-Thirring)
//   - Accretion disk: T∝r^(-3/4), Doppler beaming, FBM turbulence
//   - Blackbody radiation
//   - Star field with gravitational lensing
//   - ACES filmic tone mapping
//
// Based on: James et al. (2015), arXiv:1502.03808
// ============================================================
#version 300 es
precision highp float;

out vec4 fragColor;

// Uniforms — same layout as WGSL struct
uniform vec2  u_resolution;
uniform float u_time;
uniform float u_spin;
uniform float u_camera_r;
uniform float u_camera_theta;
uniform float u_camera_phi;
uniform float u_disk_inner;
uniform float u_disk_outer;
uniform float u_disk_temp;
uniform float u_doppler_strength;
uniform float u_lensing_steps;
uniform float u_step_size;
uniform float u_star_density;
uniform float u_star_brightness;
uniform float u_exposure;
uniform float u_disk_brightness;
uniform float u_turbulence;

// ============================================================
// HASH & NOISE
// ============================================================
float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
vec2 hash22(vec2 p) {
  return vec2(
    fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453),
    fract(sin(dot(p, vec2(269.5, 183.3))) * 43758.5453)
  );
}
float hash31(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

float noise3d(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i),              hash31(i+vec3(1,0,0)), u.x),
        mix(hash31(i+vec3(0,1,0)),  hash31(i+vec3(1,1,0)), u.x), u.y),
    mix(mix(hash31(i+vec3(0,0,1)),  hash31(i+vec3(1,0,1)), u.x),
        mix(hash31(i+vec3(0,1,1)),  hash31(i+vec3(1,1,1)), u.x), u.y),
    u.z
  );
}

float fbm4(vec3 p) {
  return noise3d(p)       * 0.5
       + noise3d(p * 2.0) * 0.25
       + noise3d(p * 4.0) * 0.125
       + noise3d(p * 8.0) * 0.0625;
}

// ============================================================
// BLACKBODY COLOR
// ============================================================
vec3 blackbody(float tempK) {
  float t = clamp(tempK, 800.0, 40000.0);
  float r, g, b;

  if (t <= 6600.0) r = 1.0;
  else r = clamp(pow((t / 6600.0) - 1.0, -0.1332) * 1.292, 0.0, 1.0);

  if (t <= 6600.0) g = clamp(0.39 * log(t / 6600.0) - 0.63 + 1.0, 0.0, 1.0);
  else g = clamp(pow((t / 6600.0) - 1.0, -0.0755) * 1.1299, 0.0, 1.0);

  if (t >= 6600.0) b = 1.0;
  else if (t <= 1900.0) b = 0.0;
  else b = clamp(0.543 * log(t / 1000.0 - 10.0) - 1.196, 0.0, 1.0);

  return vec3(r, g, b);
}

// ============================================================
// STAR FIELD
// ============================================================
vec3 starField(vec3 dir) {
  float theta = atan(dir.z, dir.x);
  float phi   = asin(clamp(dir.y, -1.0, 1.0));

  float density   = clamp(u_star_density, 0.05, 1.0);
  float gridScale = 55.0 / density;
  vec2  sc        = vec2(theta, phi) * gridScale;
  vec2  cell      = floor(sc);
  vec2  cellUV    = fract(sc);

  float cellHash  = hash21(cell);
  float hasstar   = step(1.0 - density, cellHash);
  vec2  starPos   = hash22(cell + 42.0) * 0.8 + 0.1;
  float dist      = length(cellUV - starPos);
  float sz        = hash21(cell + 100.0) * 0.025 + 0.007;

  float core      = smoothstep(sz, 0.0, dist);
  float glow      = smoothstep(sz * 5.0, 0.0, dist) * 0.2;
  float intensity = (core + glow) * hasstar * u_star_brightness;

  float ct        = hash21(cell + 200.0);
  vec3  col       = mix(vec3(0.65, 0.82, 1.0), vec3(1.0, 0.90, 0.72), ct);
  return col * intensity;
}

// ============================================================
// ACCRETION DISK
// ============================================================
vec4 accretionDisk(vec3 hitPos, vec3 rayDir) {
  float hitR   = length(hitPos.xz);
  float innerR = u_disk_inner;
  float outerR = u_disk_outer;

  if (hitR < innerR || hitR > outerR) return vec4(0.0);

  // Temperature & blackbody color
  float peakT = u_disk_temp * 1000.0;
  float tempK = peakT * pow(innerR / hitR, 0.75);
  vec3  col   = blackbody(tempK) * u_disk_brightness;

  // Edge softening
  float normR = clamp((hitR - innerR) / (outerR - innerR), 0.0, 1.0);
  float edge  = smoothstep(0.0, 0.07, normR) * smoothstep(1.0, 0.88, normR);
  col        *= edge;

  // Keplerian rotation + cyclic FBM turbulence
  float hitAngle = atan(hitPos.z, hitPos.x);
  float cycleLen = 14.0;
  float ct       = mod(u_time, cycleLen);
  float blend    = ct / cycleLen;
  float rotSpd   = 0.35 * u_turbulence;

  float ph1 = ct * rotSpd / pow(hitR, 1.5);
  float ph2 = (ct + cycleLen) * rotSpd / pow(hitR, 1.5);
  float a1  = hitAngle + ph1;
  float a2  = hitAngle + ph2;

  float sc  = hitR * 0.35;
  float str = 0.12;

  vec3  nc1 = vec3(sc, cos(a1) / str, sin(a1) / str);
  vec3  nc2 = vec3(sc, cos(a2) / str, sin(a2) / str);
  float t1  = fbm4(nc1);
  float t2  = fbm4(nc2);
  float tb  = mix(t2, t1, blend);
  float ro  = pow(clamp(tb, 0.0, 1.0), 1.4);
  col      *= (0.35 + 0.65 * ro);

  // Relativistic Doppler beaming: D = 1/(1 - β·cosθ), I_obs = I_emit × D³
  vec3  velDir = normalize(vec3(-hitPos.z, 0.0, hitPos.x));
  float beta   = clamp(1.0 / sqrt(hitR / innerR) * 0.42, 0.0, 0.92);
  float cosT   = dot(velDir, rayDir);
  float D      = 1.0 / max(1.0 - beta * cosT, 0.04);
  float boost  = pow(clamp(D, 0.05, 10.0), 3.0 * u_doppler_strength);
  col         *= boost;

  float opacity = clamp(ro * edge * 1.6, 0.0, 1.0);
  return vec4(col, opacity);
}

// ============================================================
// KERR GEODESIC ACCELERATION
// Same formulation as WGSL version
// ============================================================
vec3 kerrAcc(vec3 pos, vec3 vel, float a) {
  float M  = 1.0;
  float z  = pos.z;
  float r2 = dot(pos, pos);
  float r  = sqrt(r2);
  if (r < 0.01) return vec3(0.0);

  float a2     = a * a;
  float rho2   = r2 - a2;
  float disc   = rho2 * rho2 + 4.0 * a2 * z * z;
  float bl_r2  = 0.5 * (rho2 + sqrt(max(disc, 0.0)));
  float bl_r   = sqrt(max(bl_r2, 0.001));

  float cosT   = z / bl_r;
  float Sigma  = bl_r2 + a2 * cosT * cosT;
  float rFac   = 2.0 * M * bl_r / max(Sigma * Sigma, 1e-6);

  float denom  = max(bl_r * (2.0 * bl_r2 - rho2 + a2 * z * z / bl_r2), 1e-6);
  float drdx   = (pos.x * bl_r2 + a2 * pos.x) / denom;
  float drdy   = (pos.y * bl_r2 + a2 * pos.y) / denom;
  float drdz   = (z + a2 * z / bl_r2) / max(bl_r, 1e-6);
  vec3  gradR  = vec3(drdx, drdy, drdz);

  vec3  gravAcc = -rFac * gradR;

  vec3  phi_hat = normalize(vec3(-pos.y, pos.x, 0.0) + vec3(0.0, 0.0, 1e-9));
  float dragMag = 2.0 * M * a * bl_r / max(Sigma * Sigma, 1e-6);
  vec3  dragAcc = dragMag * cross(phi_hat, vel);

  return gravAcc + dragAcc;
}

// ============================================================
// MAIN
// ============================================================
void main() {
  vec2  uv     = (gl_FragCoord.xy / u_resolution) * 2.0 - 1.0;
  float aspect = u_resolution.x / u_resolution.y;

  // Camera
  float cR = u_camera_r;
  float cT = u_camera_theta;
  float cP = u_camera_phi;

  vec3 camPos = vec3(
    cR * sin(cT) * cos(cP),
    cR * cos(cT),
    cR * sin(cT) * sin(cP)
  );

  vec3 forward = normalize(-camPos);
  vec3 worldUp = vec3(0.0, 1.0, 0.0);
  vec3 right   = normalize(cross(worldUp, forward));
  vec3 up      = cross(forward, right);

  float fov    = 0.85;
  vec3  rayDir = normalize(forward * fov + right * (uv.x * aspect) + up * uv.y);
  vec3  rayPos = camPos;

  float M        = 1.0;
  float a        = u_spin;
  float rHorizon = M + sqrt(max(M * M - a * a, 0.0));
  float rCapture = rHorizon * 1.05;

  int   steps = int(clamp(u_lensing_steps, 64.0, 512.0));  // WebGL cap at 512
  float dt    = u_step_size;

  vec3  color   = vec3(0.0);
  float alpha   = 0.0;
  bool  hit     = false;

  vec3  prevPos = rayPos;
  float prevY   = rayPos.y;

  for (int i = 0; i < 512; i++) {
    if (i >= steps) break;

    float r = length(rayPos);

    if (r < rCapture) { hit = true; break; }

    float curY = rayPos.y;
    if (prevY * curY < 0.0 && alpha < 0.99) {
      float t    = prevY / (prevY - curY);
      vec3  hPos = mix(prevPos, rayPos, t);
      vec4  disk = accretionDisk(hPos, rayDir);
      if (disk.w > 0.005) {
        float rem  = 1.0 - alpha;
        color     += disk.xyz * disk.w * rem;
        alpha     += rem * disk.w;
        if (alpha > 0.99) break;
      }
    }

    // RK2 geodesic
    vec3 k1v = kerrAcc(rayPos, rayDir, a);
    vec3 mp  = rayPos + rayDir * (dt * 0.5);
    vec3 mv  = normalize(rayDir + k1v * (dt * 0.5));
    vec3 k2v = kerrAcc(mp, mv, a);

    prevPos = rayPos;
    prevY   = curY;
    rayPos += rayDir * dt;
    rayDir  = normalize(rayDir + k2v * dt);
  }

  if (!hit) {
    vec3 bg = starField(normalize(rayDir));
    color  += bg * (1.0 - alpha);
  }

  // ACES filmic tone mapping
  vec3 ex = color * u_exposure;
  vec3 tm = clamp(
    (ex * (2.51 * ex + 0.03)) / (ex * (2.43 * ex + 0.59) + 0.14),
    vec3(0.0), vec3(1.0)
  );

  // Gamma correction
  vec3 final = pow(tm, vec3(1.0 / 2.2));
  fragColor = vec4(final, 1.0);
}
