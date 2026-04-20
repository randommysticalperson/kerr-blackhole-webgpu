// ============================================================
// BlackholeCanvas — WebGPU Canvas Component
// Manages canvas sizing, WebGPU context, and render loop
// ============================================================
import { useRef, useEffect, useCallback, useState } from "react";
import { BlackholeParams } from "@/hooks/useBlackholeRenderer";

interface Props {
  params: BlackholeParams;
  isRunning: boolean;
  onFpsUpdate: (fps: number) => void;
  onWebGPUStatus: (supported: boolean) => void;
}

// Uniform buffer layout: must match WGSL struct
const UNIFORM_FLOATS = 20;

function buildUniformData(
  width: number,
  height: number,
  time: number,
  p: BlackholeParams
): Float32Array {
  const data = new Float32Array(UNIFORM_FLOATS);
  data[0]  = width;
  data[1]  = height;
  data[2]  = time;
  data[3]  = p.spin;
  data[4]  = p.cameraR;
  data[5]  = p.cameraTheta;
  data[6]  = p.cameraPhi;
  data[7]  = p.diskInner;
  data[8]  = p.diskOuter;
  data[9]  = p.diskTemp;
  data[10] = p.dopplerStrength;
  data[11] = p.lensingSteps;
  data[12] = p.stepSize;
  data[13] = p.starDensity;
  data[14] = p.starBrightness;
  data[15] = p.exposure;
  data[16] = p.diskBrightness;
  data[17] = p.turbulence;
  data[18] = 0;
  data[19] = 0;
  return data;
}

export default function BlackholeCanvas({ params, isRunning, onFpsUpdate, onWebGPUStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gpuStateRef = useRef<{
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
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number>(performance.now());
  const paramsRef = useRef<BlackholeParams>(params);
  const isRunningRef = useRef<boolean>(isRunning);
  const fpsCounterRef = useRef({ frames: 0, lastTime: performance.now() });

  // Keep refs in sync
  useEffect(() => { paramsRef.current = params; }, [params]);
  useEffect(() => { isRunningRef.current = isRunning; }, [isRunning]);

  const createOutputTexture = useCallback((device: GPUDevice, w: number, h: number) => {
    return device.createTexture({
      size: [w, h],
      format: "rgba8unorm",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
    });
  }, []);

  const init = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!navigator.gpu) {
      onWebGPUStatus(false);
      return;
    }

    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) {
      onWebGPUStatus(false);
      return;
    }

    const device = await adapter.requestDevice();
    onWebGPUStatus(true);

    const ctx = canvas.getContext("webgpu") as GPUCanvasContext;
    if (!ctx) {
      onWebGPUStatus(false);
      return;
    }

    const preferredFormat = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format: preferredFormat, alphaMode: "opaque" });

    const width = canvas.width;
    const height = canvas.height;

    // Load WGSL shader
    const resp = await fetch("/blackhole.wgsl");
    const shaderCode = await resp.text();
    const shaderModule = device.createShaderModule({ code: shaderCode });

    // Uniform buffer
    const uniformBuffer = device.createBuffer({
      size: UNIFORM_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Output texture
    const outputTexture = createOutputTexture(device, width, height);

    // Bind group layout
    const bindGroupLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: "uniform" as GPUBufferBindingType },
        },
        {
          binding: 1,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: {
            access: "write-only" as GPUStorageTextureAccess,
            format: "rgba8unorm" as GPUTextureFormat,
            viewDimension: "2d" as GPUTextureViewDimension,
          },
        },
      ],
    });

    const bindGroup = device.createBindGroup({
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: outputTexture.createView() },
      ],
    });

    const pipeline = device.createComputePipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
      compute: { module: shaderModule, entryPoint: "main" },
    });

    gpuStateRef.current = {
      device, pipeline, uniformBuffer, outputTexture,
      bindGroup, bindGroupLayout, ctx, width, height,
    };
  }, [createOutputTexture, onWebGPUStatus]);

  const renderFrame = useCallback(() => {
    const state = gpuStateRef.current;
    if (!state) return;

    const { device, pipeline, uniformBuffer, outputTexture, bindGroup, ctx, width, height } = state;
    const time = (performance.now() - startTimeRef.current) / 1000;
    const p = paramsRef.current;

    device.queue.writeBuffer(uniformBuffer, 0, buildUniformData(width, height, time, p));

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    pass.end();

    // Copy compute output to canvas
    const canvasTexture = ctx.getCurrentTexture();
    encoder.copyTextureToTexture(
      { texture: outputTexture },
      { texture: canvasTexture },
      [width, height]
    );

    device.queue.submit([encoder.finish()]);

    // FPS counter
    const fc = fpsCounterRef.current;
    fc.frames++;
    const now = performance.now();
    if (now - fc.lastTime >= 1000) {
      onFpsUpdate(Math.round(fc.frames * 1000 / (now - fc.lastTime)));
      fc.frames = 0;
      fc.lastTime = now;
    }
  }, [onFpsUpdate]);

  const handleResize = useCallback(() => {
    const canvas = canvasRef.current;
    const state = gpuStateRef.current;
    if (!canvas || !state) return;

    const dpr = Math.min(window.devicePixelRatio, 2);
    const newW = Math.floor(canvas.clientWidth * dpr);
    const newH = Math.floor(canvas.clientHeight * dpr);

    if (newW === state.width && newH === state.height) return;
    canvas.width = newW;
    canvas.height = newH;

    const { device, bindGroupLayout, ctx, uniformBuffer } = state;

    // Reconfigure canvas context
    const preferredFormat = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format: preferredFormat, alphaMode: "opaque" });

    // Recreate output texture
    state.outputTexture.destroy();
    const outputTexture = createOutputTexture(device, newW, newH);
    const bindGroup = device.createBindGroup({
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: outputTexture.createView() },
      ],
    });

    gpuStateRef.current = { ...state, outputTexture, bindGroup, width: newW, height: newH };
  }, [createOutputTexture]);

  // Initialize WebGPU
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);

    init();

    return () => {
      cancelAnimationFrame(animFrameRef.current);
      gpuStateRef.current?.device.destroy();
      gpuStateRef.current = null;
    };
  }, [init]);

  // Animation loop
  useEffect(() => {
    const loop = () => {
      if (isRunningRef.current) {
        renderFrame();
      }
      animFrameRef.current = requestAnimationFrame(loop);
    };
    animFrameRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [renderFrame]);

  // Resize observer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => handleResize());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [handleResize]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ display: "block" }}
    />
  );
}
