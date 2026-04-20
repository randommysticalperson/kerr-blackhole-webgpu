// ============================================================
// useBlackholeRenderer — WebGPU Compute Pipeline Manager
// Cosmic Visualization Lab design system
// ============================================================
import { useEffect, useRef, useCallback } from "react";

export interface BlackholeParams {
  spin: number;
  cameraR: number;
  cameraTheta: number;
  cameraPhi: number;
  diskInner: number;
  diskOuter: number;
  diskTemp: number;
  dopplerStrength: number;
  lensingSteps: number;
  stepSize: number;
  starDensity: number;
  starBrightness: number;
  exposure: number;
  diskBrightness: number;
  turbulence: number;
}

export const DEFAULT_PARAMS: BlackholeParams = {
  spin: 0.9,
  cameraR: 25.0,
  cameraTheta: 1.3,
  cameraPhi: 0.0,
  diskInner: 3.0,
  diskOuter: 14.0,
  diskTemp: 12.0,
  dopplerStrength: 1.0,
  lensingSteps: 512,
  stepSize: 0.15,
  starDensity: 0.6,
  starBrightness: 1.2,
  exposure: 1.5,
  diskBrightness: 2.0,
  turbulence: 1.0,
};

// Uniform buffer layout: must match WGSL struct (floats, 4-byte aligned)
// Total: 18 floats = 72 bytes → pad to 80 bytes (20 floats)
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
  data[18] = 0; // pad0
  data[19] = 0; // pad1
  return data;
}

interface RendererState {
  device: GPUDevice;
  pipeline: GPUComputePipeline;
  uniformBuffer: GPUBuffer;
  outputTexture: GPUTexture;
  bindGroup: GPUBindGroup;
  width: number;
  height: number;
}

export function useBlackholeRenderer(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  params: BlackholeParams,
  isRunning: boolean
) {
  const stateRef = useRef<RendererState | null>(null);
  const animFrameRef = useRef<number>(0);
  const startTimeRef = useRef<number>(performance.now());
  const paramsRef = useRef<BlackholeParams>(params);
  const webgpuSupported = useRef<boolean | null>(null);
  const errorRef = useRef<string | null>(null);

  // Keep params ref in sync
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const initWebGPU = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Check WebGPU support
    if (!navigator.gpu) {
      webgpuSupported.current = false;
      errorRef.current = "WebGPU is not supported in this browser. Please use Chrome 113+ or Edge 113+.";
      return;
    }

    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: "high-performance",
    });
    if (!adapter) {
      webgpuSupported.current = false;
      errorRef.current = "No WebGPU adapter found. Your GPU may not support WebGPU.";
      return;
    }

    const device = await adapter.requestDevice();
    webgpuSupported.current = true;

    const width = canvas.width;
    const height = canvas.height;

    // Load shader source
    const shaderResponse = await fetch("/blackhole.wgsl");
    const shaderCode = await shaderResponse.text();

    const shaderModule = device.createShaderModule({ code: shaderCode });

    // Uniform buffer
    const uniformBuffer = device.createBuffer({
      size: UNIFORM_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Output texture (rgba8unorm storage)
    const outputTexture = device.createTexture({
      size: [width, height],
      format: "rgba8unorm",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });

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
      compute: {
        module: shaderModule,
        entryPoint: "main",
      },
    });

    stateRef.current = {
      device,
      pipeline,
      uniformBuffer,
      outputTexture,
      bindGroup,
      width,
      height,
    };
  }, [canvasRef]);

  const renderFrame = useCallback(() => {
    const state = stateRef.current;
    const canvas = canvasRef.current;
    if (!state || !canvas) return;

    const { device, pipeline, uniformBuffer, outputTexture, bindGroup, width, height } = state;
    const time = (performance.now() - startTimeRef.current) / 1000;
    const p = paramsRef.current;

    // Update uniforms
    const uniformData = buildUniformData(width, height, time, p);
    device.queue.writeBuffer(uniformBuffer, 0, uniformData);

    // Dispatch compute shader
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
    pass.end();

    // Copy texture to canvas
    const ctx = canvas.getContext("webgpu");
    if (ctx) {
      const canvasTexture = ctx.getCurrentTexture();
      encoder.copyTextureToTexture(
        { texture: outputTexture },
        { texture: canvasTexture },
        [width, height]
      );
    }

    device.queue.submit([encoder.finish()]);
  }, [canvasRef]);

  const configureCanvasContext = useCallback(() => {
    const canvas = canvasRef.current;
    const state = stateRef.current;
    if (!canvas || !state) return;

    const ctx = canvas.getContext("webgpu");
    if (!ctx) return;

    ctx.configure({
      device: state.device,
      format: "rgba8unorm",
      alphaMode: "opaque",
    });
  }, [canvasRef]);

  // Initialize
  useEffect(() => {
    initWebGPU().then(() => {
      if (stateRef.current) {
        configureCanvasContext();
      }
    });

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      stateRef.current?.device.destroy();
      stateRef.current = null;
    };
  }, [initWebGPU, configureCanvasContext]);

  // Animation loop
  useEffect(() => {
    if (!isRunning) {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      return;
    }

    const loop = () => {
      renderFrame();
      animFrameRef.current = requestAnimationFrame(loop);
    };
    animFrameRef.current = requestAnimationFrame(loop);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isRunning, renderFrame]);

  // Handle canvas resize
  const handleResize = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !stateRef.current) return;

    const newWidth = canvas.width;
    const newHeight = canvas.height;
    const { width, height, device } = stateRef.current;

    if (newWidth === width && newHeight === height) return;

    // Recreate output texture for new size
    stateRef.current.outputTexture.destroy();

    const outputTexture = device.createTexture({
      size: [newWidth, newHeight],
      format: "rgba8unorm",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });

    const bindGroupLayout = stateRef.current.pipeline.getBindGroupLayout(0);
    const bindGroup = device.createBindGroup({
      layout: bindGroupLayout,
      entries: [
        { binding: 0, resource: { buffer: stateRef.current.uniformBuffer } },
        { binding: 1, resource: outputTexture.createView() },
      ],
    });

    stateRef.current = {
      ...stateRef.current,
      outputTexture,
      bindGroup,
      width: newWidth,
      height: newHeight,
    };

    configureCanvasContext();
  }, [canvasRef, configureCanvasContext]);

  return {
    handleResize,
    isSupported: webgpuSupported.current,
    error: errorRef.current,
  };
}
