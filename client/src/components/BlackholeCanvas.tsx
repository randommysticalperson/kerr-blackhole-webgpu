// ============================================================
// BlackholeCanvas — Unified WebGPU / WebGL2 Canvas Component
//
// Auto-detects GPU API support:
//   1. WebGPU (Chrome 113+, Edge 113+) → compute shader path
//   2. WebGL2 fallback (all modern browsers) → fragment shader path
//
// Both paths use identical physics (Kerr geodesics, accretion
// disk, Doppler beaming) and accept the same BlackholeParams.
// ============================================================
import { useRef, useEffect, useCallback, useState } from "react";
import { BlackholeParams } from "@/hooks/useBlackholeRenderer";

interface Props {
  params: BlackholeParams;
  isRunning: boolean;
  onFpsUpdate: (fps: number) => void;
  onWebGPUStatus: (supported: boolean) => void;
}

// ── Uniform buffer layout: must match WGSL struct (20 floats) ──
const UNIFORM_FLOATS = 20;

function buildUniformData(w: number, h: number, t: number, p: BlackholeParams): Float32Array {
  const d = new Float32Array(UNIFORM_FLOATS);
  d[0]  = w;   d[1]  = h;   d[2]  = t;
  d[3]  = p.spin;
  d[4]  = p.cameraR;
  d[5]  = p.cameraTheta;
  d[6]  = p.cameraPhi;
  d[7]  = p.diskInner;
  d[8]  = p.diskOuter;
  d[9]  = p.diskTemp;
  d[10] = p.dopplerStrength;
  d[11] = p.lensingSteps;
  d[12] = p.stepSize;
  d[13] = p.starDensity;
  d[14] = p.starBrightness;
  d[15] = p.exposure;
  d[16] = p.diskBrightness;
  d[17] = p.turbulence;
  d[18] = 0; d[19] = 0;
  return d;
}

// ============================================================
// WebGPU Renderer
// ============================================================
function useWebGPURenderer(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  params: BlackholeParams,
  isRunning: boolean,
  onFpsUpdate: (fps: number) => void,
  onStatus: (ok: boolean) => void,
) {
  const gpuRef = useRef<{
    device: GPUDevice;
    pipeline: GPUComputePipeline;
    uniformBuffer: GPUBuffer;
    outputTexture: GPUTexture;
    bindGroup: GPUBindGroup;
    bindGroupLayout: GPUBindGroupLayout;
    ctx: GPUCanvasContext;
    width: number;
    height: number;
  } | null>(null);
  const rafRef = useRef<number>(0);
  const startRef = useRef(performance.now());
  const fpsRef = useRef({ frames: 0, last: performance.now() });
  const paramsRef = useRef(params);
  const runRef = useRef(isRunning);
  useEffect(() => { paramsRef.current = params; }, [params]);
  useEffect(() => { runRef.current = isRunning; }, [isRunning]);

  const mkTex = useCallback((device: GPUDevice, w: number, h: number) =>
    device.createTexture({ size: [w, h], format: "rgba8unorm",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC }), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let destroyed = false;

    (async () => {
      if (!navigator.gpu) { onStatus(false); return; }
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter || destroyed) { onStatus(false); return; }
      const device = await adapter.requestDevice();
      if (destroyed) { device.destroy(); return; }
      onStatus(true);

      const ctx = canvas.getContext("webgpu") as GPUCanvasContext;
      const fmt = navigator.gpu.getPreferredCanvasFormat();
      ctx.configure({ device, format: fmt, alphaMode: "opaque" });

      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      const w = canvas.width, h = canvas.height;

      const resp = await fetch("/blackhole.wgsl");
      const code = await resp.text();
      const mod = device.createShaderModule({ code });

      const uniformBuffer = device.createBuffer({
        size: UNIFORM_FLOATS * 4,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

      const bgl = device.createBindGroupLayout({ entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" as GPUBufferBindingType } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, storageTexture: {
          access: "write-only" as GPUStorageTextureAccess, format: "rgba8unorm" as GPUTextureFormat, viewDimension: "2d" as GPUTextureViewDimension } },
      ]});

      let outTex = mkTex(device, w, h);
      let bg = device.createBindGroup({ layout: bgl, entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: outTex.createView() },
      ]});

      const pipeline = device.createComputePipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        compute: { module: mod, entryPoint: "main" },
      });

      gpuRef.current = { device, pipeline, uniformBuffer, outputTexture: outTex,
        bindGroup: bg, bindGroupLayout: bgl, ctx, width: w, height: h };

      // Resize observer
      const ro = new ResizeObserver(() => {
        if (!gpuRef.current) return;
        const dpr2 = Math.min(window.devicePixelRatio, 2);
        const nw = Math.floor(canvas.clientWidth * dpr2);
        const nh = Math.floor(canvas.clientHeight * dpr2);
        if (nw === gpuRef.current.width && nh === gpuRef.current.height) return;
        canvas.width = nw; canvas.height = nh;
        ctx.configure({ device, format: fmt, alphaMode: "opaque" });
        gpuRef.current.outputTexture.destroy();
        const nt = mkTex(device, nw, nh);
        const nbg = device.createBindGroup({ layout: bgl, entries: [
          { binding: 0, resource: { buffer: uniformBuffer } },
          { binding: 1, resource: nt.createView() },
        ]});
        gpuRef.current = { ...gpuRef.current, outputTexture: nt, bindGroup: nbg, width: nw, height: nh };
      });
      ro.observe(canvas);

      // Render loop
      const loop = () => {
        if (destroyed) return;
        rafRef.current = requestAnimationFrame(loop);
        if (!runRef.current || !gpuRef.current) return;
        const { device: d, pipeline: pl, uniformBuffer: ub, outputTexture: ot, bindGroup: bg2, ctx: c, width: cw, height: ch } = gpuRef.current;
        const t = (performance.now() - startRef.current) / 1000;
        d.queue.writeBuffer(ub, 0, buildUniformData(cw, ch, t, paramsRef.current));
        const enc = d.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(pl); pass.setBindGroup(0, bg2);
        pass.dispatchWorkgroups(Math.ceil(cw / 8), Math.ceil(ch / 8));
        pass.end();
        enc.copyTextureToTexture({ texture: ot }, { texture: c.getCurrentTexture() }, [cw, ch]);
        d.queue.submit([enc.finish()]);
        fpsRef.current.frames++;
        const now = performance.now();
        if (now - fpsRef.current.last >= 1000) {
          onFpsUpdate(Math.round(fpsRef.current.frames * 1000 / (now - fpsRef.current.last)));
          fpsRef.current.frames = 0; fpsRef.current.last = now;
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    })();

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafRef.current);
      gpuRef.current?.device.destroy();
      gpuRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ============================================================
// WebGL2 Renderer
// ============================================================
function useWebGL2Renderer(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  params: BlackholeParams,
  isRunning: boolean,
  onFpsUpdate: (fps: number) => void,
) {
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const progRef = useRef<WebGLProgram | null>(null);
  const ulocsRef = useRef<Record<string, WebGLUniformLocation | null>>({});
  const rafRef = useRef<number>(0);
  const startRef = useRef(performance.now());
  const fpsRef = useRef({ frames: 0, last: performance.now() });
  const paramsRef = useRef(params);
  const runRef = useRef(isRunning);
  useEffect(() => { paramsRef.current = params; }, [params]);
  useEffect(() => { runRef.current = isRunning; }, [isRunning]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let destroyed = false;

    const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" });
    if (!gl) return;
    glRef.current = gl;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error("GLSL compile error:", gl.getShaderInfoLog(s));
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    Promise.all([
      fetch("/blackhole.vert").then(r => r.text()),
      fetch("/blackhole.frag").then(r => r.text()),
    ]).then(([vs, fs]) => {
      if (destroyed) return;
      const v = compile(gl.VERTEX_SHADER, vs);
      const f = compile(gl.FRAGMENT_SHADER, fs);
      if (!v || !f) return;
      const prog = gl.createProgram()!;
      gl.attachShader(prog, v); gl.attachShader(prog, f);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error("GLSL link error:", gl.getProgramInfoLog(prog));
        return;
      }
      progRef.current = prog;

      // Fullscreen quad
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "a_position");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      // Cache uniform locations
      const names = ["u_resolution","u_time","u_spin","u_camera_r","u_camera_theta",
        "u_camera_phi","u_disk_inner","u_disk_outer","u_disk_temp","u_doppler_strength",
        "u_lensing_steps","u_step_size","u_star_density","u_star_brightness","u_exposure",
        "u_disk_brightness","u_turbulence"];
      gl.useProgram(prog);
      names.forEach(n => { ulocsRef.current[n] = gl.getUniformLocation(prog, n); });

      // Render loop
      const loop = () => {
        if (destroyed) return;
        rafRef.current = requestAnimationFrame(loop);

        // Resize
        const dpr = Math.min(window.devicePixelRatio, 2);
        const nw = Math.floor(canvas.clientWidth * dpr);
        const nh = Math.floor(canvas.clientHeight * dpr);
        if (canvas.width !== nw || canvas.height !== nh) {
          canvas.width = nw; canvas.height = nh;
          gl.viewport(0, 0, nw, nh);
        }

        if (!runRef.current || !progRef.current) return;

        const t = (performance.now() - startRef.current) / 1000;
        const p = paramsRef.current;
        const u = ulocsRef.current;
        gl.useProgram(progRef.current);
        gl.uniform2f(u["u_resolution"], canvas.width, canvas.height);
        gl.uniform1f(u["u_time"], t);
        gl.uniform1f(u["u_spin"], p.spin);
        gl.uniform1f(u["u_camera_r"], p.cameraR);
        gl.uniform1f(u["u_camera_theta"], p.cameraTheta);
        gl.uniform1f(u["u_camera_phi"], p.cameraPhi);
        gl.uniform1f(u["u_disk_inner"], p.diskInner);
        gl.uniform1f(u["u_disk_outer"], p.diskOuter);
        gl.uniform1f(u["u_disk_temp"], p.diskTemp);
        gl.uniform1f(u["u_doppler_strength"], p.dopplerStrength);
        gl.uniform1f(u["u_lensing_steps"], Math.min(p.lensingSteps, 512));
        gl.uniform1f(u["u_step_size"], p.stepSize);
        gl.uniform1f(u["u_star_density"], p.starDensity);
        gl.uniform1f(u["u_star_brightness"], p.starBrightness);
        gl.uniform1f(u["u_exposure"], p.exposure);
        gl.uniform1f(u["u_disk_brightness"], p.diskBrightness);
        gl.uniform1f(u["u_turbulence"], p.turbulence);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        fpsRef.current.frames++;
        const now = performance.now();
        if (now - fpsRef.current.last >= 1000) {
          onFpsUpdate(Math.round(fpsRef.current.frames * 1000 / (now - fpsRef.current.last)));
          fpsRef.current.frames = 0; fpsRef.current.last = now;
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    });

    return () => {
      destroyed = true;
      cancelAnimationFrame(rafRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// ============================================================
// BlackholeCanvas — auto-selects renderer
// ============================================================
export default function BlackholeCanvas({ params, isRunning, onFpsUpdate, onWebGPUStatus }: Props) {
  const [useWebGPU, setUseWebGPU] = useState<boolean | null>(null);
  const webgpuCanvasRef = useRef<HTMLCanvasElement>(null);
  const webglCanvasRef  = useRef<HTMLCanvasElement>(null);

  // Detect WebGPU availability on mount
  useEffect(() => {
    if (typeof navigator !== "undefined" && "gpu" in navigator) {
      navigator.gpu.requestAdapter().then(adapter => {
        const ok = !!adapter;
        setUseWebGPU(ok);
        onWebGPUStatus(ok);
      }).catch(() => {
        setUseWebGPU(false);
        onWebGPUStatus(false);
      });
    } else {
      setUseWebGPU(false);
      onWebGPUStatus(false);
    }
  }, [onWebGPUStatus]);

  // Always mount both hooks — they gate themselves on their canvas being visible
  useWebGPURenderer(webgpuCanvasRef, params, isRunning && useWebGPU === true, onFpsUpdate, onWebGPUStatus);
  useWebGL2Renderer(webglCanvasRef,  params, isRunning && useWebGPU === false, onFpsUpdate);

  return (
    <>
      {/* WebGPU canvas */}
      <canvas
        ref={webgpuCanvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ display: useWebGPU === true ? "block" : "none" }}
      />
      {/* WebGL2 canvas */}
      <canvas
        ref={webglCanvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ display: useWebGPU === false ? "block" : "none" }}
      />
      {/* Renderer badge */}
      {useWebGPU !== null && (
        <div className="absolute bottom-8 right-4 z-10 text-[9px] tracking-widest uppercase pointer-events-none"
          style={{ color: useWebGPU ? "rgba(0,229,255,0.35)" : "rgba(255,179,71,0.35)" }}>
          {useWebGPU ? "WebGPU" : "WebGL2"}
        </div>
      )}
    </>
  );
}
