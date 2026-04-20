// ============================================================
// Home — Gargantua Kerr Black Hole WebGPU Ray Tracer
// Design: Cosmic Visualization Lab
// Typography: Space Grotesk (display) + Space Mono (data)
// Colors: True black bg, cyan (#00E5FF) accents, amber (#FFB347) disk
// Layout: Full-bleed canvas, collapsible left panel, right physics notes
// Interaction: Mouse drag for camera orbit, scroll for zoom
// ============================================================
import { useRef, useState, useEffect, useCallback } from "react";
import BlackholeCanvas from "@/components/BlackholeCanvas";
import ControlPanel from "@/components/ControlPanel";
import PhysicsNotes from "@/components/PhysicsNotes";
import { DEFAULT_PARAMS, BlackholeParams } from "@/hooks/useBlackholeRenderer";
import { SlidersHorizontal, BookOpen, Play, Pause, RotateCcw, MousePointerClick } from "lucide-react";

export default function Home() {
  const [params, setParams] = useState<BlackholeParams>(DEFAULT_PARAMS);
  const [panelOpen, setPanelOpen] = useState(true);
  const [notesOpen, setNotesOpen] = useState(false);
  const [isRunning, setIsRunning] = useState(true);
  const [fps, setFps] = useState(0);
  const [isWebGPUSupported, setIsWebGPUSupported] = useState<boolean | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Camera orbit via mouse drag
  const dragRef = useRef<{ x: number; y: number; theta: number; phi: number } | null>(null);

  const updateParam = useCallback(<K extends keyof BlackholeParams>(
    key: K,
    value: BlackholeParams[K]
  ) => {
    setParams(prev => ({ ...prev, [key]: value }));
  }, []);

  const resetParams = useCallback(() => {
    setParams(DEFAULT_PARAMS);
  }, []);

  // Mouse drag for camera orbit
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    // Only drag on the canvas area (not on panels)
    const target = e.target as HTMLElement;
    if (target.closest('.control-panel') || target.closest('.physics-notes') || target.closest('button') || target.closest('a')) return;
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      theta: params.cameraTheta,
      phi: params.cameraPhi,
    };
    setIsDragging(true);
  }, [params.cameraTheta, params.cameraPhi]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.x) * 0.005;
    const dy = (e.clientY - dragRef.current.y) * 0.005;
    const newTheta = Math.max(0.05, Math.min(Math.PI - 0.05, dragRef.current.theta + dy));
    const newPhi = dragRef.current.phi - dx;
    setParams(prev => ({ ...prev, cameraTheta: newTheta, cameraPhi: newPhi }));
  }, []);

  const handleMouseUp = useCallback(() => {
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  // Scroll to zoom
  const handleWheel = useCallback((e: React.WheelEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.control-panel') || target.closest('.physics-notes')) return;
    e.preventDefault();
    setParams(prev => ({
      ...prev,
      cameraR: Math.max(8, Math.min(60, prev.cameraR + e.deltaY * 0.02)),
    }));
  }, []);

  // Touch support
  const touchRef = useRef<{ x: number; y: number; theta: number; phi: number } | null>(null);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    touchRef.current = {
      x: t.clientX,
      y: t.clientY,
      theta: params.cameraTheta,
      phi: params.cameraPhi,
    };
  }, [params.cameraTheta, params.cameraPhi]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchRef.current) return;
    const t = e.touches[0];
    const dx = (t.clientX - touchRef.current.x) * 0.005;
    const dy = (t.clientY - touchRef.current.y) * 0.005;
    const newTheta = Math.max(0.05, Math.min(Math.PI - 0.05, touchRef.current.theta + dy));
    const newPhi = touchRef.current.phi - dx;
    setParams(prev => ({ ...prev, cameraTheta: newTheta, cameraPhi: newPhi }));
  }, []);

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#000005]"
      style={{ fontFamily: "'Space Mono', monospace", cursor: isDragging ? "grabbing" : "default" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={() => { touchRef.current = null; }}
    >
      {/* ── Full-bleed WebGPU Canvas ── */}
      <BlackholeCanvas
        params={params}
        isRunning={isRunning}
        onFpsUpdate={setFps}
        onWebGPUStatus={setIsWebGPUSupported}
      />

      {/* ── Top Bar ── */}
      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-5 py-3 bg-gradient-to-b from-black/80 to-transparent pointer-events-none">
        <div className="flex items-center gap-3 pointer-events-auto">
          <button
            onClick={() => setPanelOpen(v => !v)}
            className="p-2 rounded border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400/60 transition-all duration-200"
            title="Toggle controls"
          >
            <SlidersHorizontal size={16} />
          </button>

          <div>
            <h1
              className="text-white text-sm font-bold tracking-[0.2em] uppercase"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              GARGANTUA
            </h1>
            <p className="text-cyan-400/60 text-[10px] tracking-widest uppercase">
              Kerr Black Hole · WebGPU Ray Tracer
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 pointer-events-auto">
          {fps > 0 && (
            <div className="text-[11px] text-cyan-400/50 tabular-nums hidden sm:block">
              {fps} FPS
            </div>
          )}

          {/* Drag hint */}
          <div className="hidden md:flex items-center gap-1.5 text-[10px] text-white/20">
            <MousePointerClick size={12} />
            <span>drag to orbit · scroll to zoom</span>
          </div>

          <button
            onClick={() => setIsRunning(v => !v)}
            className="p-2 rounded border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400/60 transition-all duration-200"
            title={isRunning ? "Pause" : "Resume"}
          >
            {isRunning ? <Pause size={16} /> : <Play size={16} />}
          </button>

          <button
            onClick={resetParams}
            className="p-2 rounded border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400/60 transition-all duration-200"
            title="Reset parameters"
          >
            <RotateCcw size={16} />
          </button>

          <button
            onClick={() => setNotesOpen(v => !v)}
            className={`p-2 rounded border transition-all duration-200 ${
              notesOpen
                ? "border-cyan-400 bg-cyan-500/15 text-cyan-300"
                : "border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 hover:border-cyan-400/60"
            }`}
            title="Physics notes"
          >
            <BookOpen size={16} />
          </button>

          <a
            href="https://arxiv.org/abs/1502.03808"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-cyan-400/40 hover:text-cyan-400/80 transition-colors tracking-wider uppercase hidden lg:block"
          >
            arXiv:1502.03808
          </a>
        </div>
      </header>

      {/* ── Left Control Panel ── */}
      <div
        className={`control-panel absolute top-0 left-0 bottom-0 z-10 transition-transform duration-300 ease-in-out ${
          panelOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        onMouseDown={e => e.stopPropagation()}
        onWheel={e => e.stopPropagation()}
      >
        <ControlPanel
          params={params}
          onUpdate={updateParam}
          onReset={resetParams}
        />
      </div>

      {/* ── Physics Notes Drawer (right) ── */}
      <div
        className={`physics-notes absolute top-0 right-0 bottom-0 z-10 transition-transform duration-300 ease-in-out ${
          notesOpen ? "translate-x-0" : "translate-x-full"
        }`}
        onMouseDown={e => e.stopPropagation()}
        onWheel={e => e.stopPropagation()}
      >
        <PhysicsNotes onClose={() => setNotesOpen(false)} />
      </div>

      {/* ── No GPU API Overlay — only shown when both WebGPU and WebGL2 are unavailable ── */}
      {false && isWebGPUSupported === false && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/90 backdrop-blur-sm">
          <div className="max-w-md mx-4 p-8 border border-red-500/30 rounded-lg bg-black/80">
            <div className="text-red-400 text-xs tracking-widest uppercase mb-3">WebGPU Not Available</div>
            <h2
              className="text-white text-xl font-bold mb-3"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Your browser does not support WebGPU
            </h2>
            <p className="text-white/50 text-sm leading-relaxed mb-4">
              This simulation requires WebGPU, available in Chrome 113+, Edge 113+, or Firefox Nightly with the{" "}
              <code className="text-cyan-400">dom.webgpu.enabled</code> flag.
            </p>
            <div className="text-white/30 text-xs leading-relaxed">
              On Chrome, you can also enable{" "}
              <span className="text-cyan-400">#enable-unsafe-webgpu</span>{" "}
              in <code>chrome://flags</code>.
            </div>
            <div className="mt-4 pt-4 border-t border-white/10 text-[10px] text-white/20">
              Based on arXiv:1502.03808 — James, von Tunzelmann, Franklin &amp; Thorne (2015)
            </div>
          </div>
        </div>
      )}

      {/* ── Bottom status bar ── */}
      <footer className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-between px-5 py-2 bg-gradient-to-t from-black/70 to-transparent pointer-events-none">
        <div className="text-[10px] text-white/20 tracking-wider">
          James, von Tunzelmann, Franklin &amp; Thorne · CQG 32 (2015) 065001
        </div>
        <div className="text-[10px] text-white/25 tracking-wider tabular-nums">
          a = {params.spin.toFixed(3)} M &nbsp;·&nbsp; r = {params.cameraR.toFixed(1)} M &nbsp;·&nbsp; θ = {(params.cameraTheta * 180 / Math.PI).toFixed(1)}°
        </div>
      </footer>
    </div>
  );
}
