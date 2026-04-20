// ============================================================
// useWebGLRenderer — WebGL 2 fallback renderer
// Mirrors the interface of useBlackholeRenderer (WebGPU)
// Uses a fullscreen quad + GLSL fragment shader
// ============================================================
import { useEffect, useRef, useCallback } from "react";
import { BlackholeParams } from "./useBlackholeRenderer";

interface UseWebGLRendererOptions {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  params: BlackholeParams;
  isRunning: boolean;
  onFpsUpdate?: (fps: number) => void;
}

export function useWebGLRenderer({
  canvasRef,
  params,
  isRunning,
  onFpsUpdate,
}: UseWebGLRendererOptions) {
  const glRef = useRef<WebGL2RenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const rafRef = useRef<number>(0);
  const startTimeRef = useRef<number>(performance.now());
  const fpsCounterRef = useRef<{ frames: number; last: number }>({ frames: 0, last: performance.now() });
  const uniformsRef = useRef<Record<string, WebGLUniformLocation | null>>({});

  // ── Compile shader ──
  const compileShader = useCallback((gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }, []);

  // ── Set uniforms ──
  const setUniforms = useCallback((gl: WebGL2RenderingContext, p: BlackholeParams, time: number) => {
    const u = uniformsRef.current;
    const w = canvasRef.current?.width ?? 1;
    const h = canvasRef.current?.height ?? 1;
    gl.uniform2f(u["u_resolution"], w, h);
    gl.uniform1f(u["u_time"], time);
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
  }, [canvasRef]);

  // ── Init WebGL ──
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" });
    if (!gl) {
      console.error("WebGL2 not available");
      return;
    }
    glRef.current = gl;

    // Load shaders
    Promise.all([
      fetch("/blackhole.vert").then(r => r.text()),
      fetch("/blackhole.frag").then(r => r.text()),
    ]).then(([vertSrc, fragSrc]) => {
      const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
      const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
      if (!vert || !frag) return;

      const prog = gl.createProgram()!;
      gl.attachShader(prog, vert);
      gl.attachShader(prog, frag);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error("Program link error:", gl.getProgramInfoLog(prog));
        return;
      }
      programRef.current = prog;

      // Fullscreen quad
      const verts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "a_position");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      // Cache uniform locations
      const uNames = [
        "u_resolution", "u_time", "u_spin", "u_camera_r", "u_camera_theta",
        "u_camera_phi", "u_disk_inner", "u_disk_outer", "u_disk_temp",
        "u_doppler_strength", "u_lensing_steps", "u_step_size",
        "u_star_density", "u_star_brightness", "u_exposure",
        "u_disk_brightness", "u_turbulence",
      ];
      gl.useProgram(prog);
      uNames.forEach(n => { uniformsRef.current[n] = gl.getUniformLocation(prog, n); });
    });

    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, [canvasRef, compileShader]);

  // ── Render loop ──
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let stopped = false;

    const loop = () => {
      if (stopped) return;
      rafRef.current = requestAnimationFrame(loop);

      const gl = glRef.current;
      const prog = programRef.current;
      if (!gl || !prog) return;

      // Resize
      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = Math.floor(canvas.clientWidth * dpr);
      const h = Math.floor(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }

      if (!isRunningRef.current) return;

      const now = performance.now();
      const elapsed = (now - startTimeRef.current) / 1000;

      gl.useProgram(prog);
      setUniforms(gl, paramsRef.current, elapsed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // FPS
      fpsCounterRef.current.frames++;
      if (now - fpsCounterRef.current.last >= 1000) {
        onFpsUpdate?.(fpsCounterRef.current.frames);
        fpsCounterRef.current.frames = 0;
        fpsCounterRef.current.last = now;
      }
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [canvasRef, setUniforms, onFpsUpdate]);
}
