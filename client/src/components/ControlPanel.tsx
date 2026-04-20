// ============================================================
// ControlPanel — Physics Parameter Controls
// Design: Cosmic Visualization Lab
// Instrument-panel aesthetic with cyan accents and Space Mono
// ============================================================
import { BlackholeParams } from "@/hooks/useBlackholeRenderer";
import { Slider } from "@/components/ui/slider";

interface Props {
  params: BlackholeParams;
  onUpdate: <K extends keyof BlackholeParams>(key: K, value: BlackholeParams[K]) => void;
  onReset: () => void;
}

interface ParamDef {
  key: keyof BlackholeParams;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  color: "cyan" | "amber" | "white";
  tooltip: string;
}

const PARAMS: ParamDef[] = [
  {
    key: "spin",
    label: "Spin Parameter",
    min: 0, max: 0.998, step: 0.001,
    unit: "a/M",
    color: "cyan",
    tooltip: "Kerr spin a. At a=0: Schwarzschild. At a→M: extremal Kerr.",
  },
  {
    key: "cameraR",
    label: "Camera Distance",
    min: 8, max: 60, step: 0.5,
    unit: "M",
    color: "cyan",
    tooltip: "Radial distance of camera from black hole in units of M.",
  },
  {
    key: "cameraTheta",
    label: "Inclination",
    min: 0.1, max: Math.PI - 0.1, step: 0.01,
    unit: "rad",
    color: "cyan",
    tooltip: "Camera polar angle θ. π/2 = equatorial plane.",
  },
  {
    key: "diskInner",
    label: "Disk Inner Edge",
    min: 1.5, max: 6, step: 0.1,
    unit: "M",
    color: "amber",
    tooltip: "ISCO for Kerr: r_ISCO = M(3+Z₂∓√((3-Z₁)(3+Z₁+2Z₂))). Prograde ISCO decreases with spin.",
  },
  {
    key: "diskOuter",
    label: "Disk Outer Edge",
    min: 8, max: 30, step: 0.5,
    unit: "M",
    color: "amber",
    tooltip: "Outer truncation radius of the accretion disk.",
  },
  {
    key: "diskTemp",
    label: "Peak Temperature",
    min: 3, max: 30, step: 0.5,
    unit: "kK",
    color: "amber",
    tooltip: "Peak blackbody temperature at inner edge. T∝r^(-3/4) thin disk profile.",
  },
  {
    key: "dopplerStrength",
    label: "Doppler Beaming",
    min: 0, max: 2, step: 0.05,
    unit: "×",
    color: "amber",
    tooltip: "Relativistic Doppler beaming: I_obs = I_emit × D³. Approaching side brightens.",
  },
  {
    key: "diskBrightness",
    label: "Disk Brightness",
    min: 0.1, max: 5, step: 0.1,
    unit: "×",
    color: "amber",
    tooltip: "Overall accretion disk luminosity multiplier.",
  },
  {
    key: "turbulence",
    label: "Disk Turbulence",
    min: 0, max: 2, step: 0.05,
    unit: "×",
    color: "amber",
    tooltip: "MHD turbulence scale. Creates anisotropic ring/arc structures via FBM noise.",
  },
  {
    key: "lensingSteps",
    label: "Ray Steps",
    min: 128, max: 1024, step: 64,
    unit: "",
    color: "white",
    tooltip: "Number of geodesic integration steps. More steps = better lensing accuracy.",
  },
  {
    key: "stepSize",
    label: "Step Size",
    min: 0.05, max: 0.5, step: 0.01,
    unit: "M",
    color: "white",
    tooltip: "Integration step size Δλ. Smaller = more accurate but slower.",
  },
  {
    key: "starDensity",
    label: "Star Density",
    min: 0.1, max: 1, step: 0.05,
    unit: "",
    color: "white",
    tooltip: "Background star field density for gravitational lensing visibility.",
  },
  {
    key: "starBrightness",
    label: "Star Brightness",
    min: 0.1, max: 3, step: 0.1,
    unit: "×",
    color: "white",
    tooltip: "Background star luminosity.",
  },
  {
    key: "exposure",
    label: "Exposure",
    min: 0.2, max: 4, step: 0.1,
    unit: "×",
    color: "white",
    tooltip: "Tone mapping exposure. ACES filmic curve applied.",
  },
];

const colorMap = {
  cyan: {
    label: "text-cyan-400",
    value: "text-cyan-300",
    track: "[&_[data-slot=slider-track]]:bg-cyan-950 [&_[data-slot=slider-range]]:bg-cyan-500 [&_[data-slot=slider-thumb]]:border-cyan-400 [&_[data-slot=slider-thumb]]:bg-cyan-900",
    section: "border-l-cyan-500/60",
  },
  amber: {
    label: "text-amber-400",
    value: "text-amber-300",
    track: "[&_[data-slot=slider-track]]:bg-amber-950 [&_[data-slot=slider-range]]:bg-amber-500 [&_[data-slot=slider-thumb]]:border-amber-400 [&_[data-slot=slider-thumb]]:bg-amber-900",
    section: "border-l-amber-500/60",
  },
  white: {
    label: "text-white/60",
    value: "text-white/80",
    track: "[&_[data-slot=slider-track]]:bg-white/10 [&_[data-slot=slider-range]]:bg-white/40 [&_[data-slot=slider-thumb]]:border-white/50 [&_[data-slot=slider-thumb]]:bg-white/20",
    section: "border-l-white/20",
  },
};

function ParamRow({ def, value, onUpdate }: {
  def: ParamDef;
  value: number;
  onUpdate: (v: number) => void;
}) {
  const c = colorMap[def.color];
  const displayVal = def.key === "cameraTheta"
    ? `${(value * 180 / Math.PI).toFixed(1)}°`
    : def.key === "lensingSteps"
    ? value.toFixed(0)
    : value.toFixed(value < 1 ? 3 : value < 10 ? 2 : 1);

  return (
    <div className={`pl-3 border-l-2 ${c.section} group`} title={def.tooltip}>
      <div className="flex items-baseline justify-between mb-1">
        <span className={`text-[10px] tracking-widest uppercase ${c.label}`}>
          {def.label}
        </span>
        <span className={`text-[11px] tabular-nums font-mono ${c.value}`}>
          {displayVal}{def.unit ? ` ${def.unit}` : ""}
        </span>
      </div>
      <Slider
        min={def.min}
        max={def.max}
        step={def.step}
        value={[value]}
        onValueChange={([v]) => onUpdate(v)}
        className={`h-4 ${c.track}`}
      />
    </div>
  );
}

export default function ControlPanel({ params, onUpdate }: Props) {
  const sections = [
    { title: "SPACETIME", color: "cyan" as const, keys: ["spin", "cameraR", "cameraTheta"] },
    { title: "ACCRETION DISK", color: "amber" as const, keys: ["diskInner", "diskOuter", "diskTemp", "dopplerStrength", "diskBrightness", "turbulence"] },
    { title: "RENDERING", color: "white" as const, keys: ["lensingSteps", "stepSize", "starDensity", "starBrightness", "exposure"] },
  ];

  return (
    <div className="h-full w-72 bg-black/85 backdrop-blur-md border-r border-cyan-900/30 flex flex-col overflow-hidden">
      {/* Panel header */}
      <div className="px-4 pt-14 pb-3 border-b border-cyan-900/20">
        <div className="text-[9px] tracking-[0.3em] text-cyan-500/50 uppercase">
          Physics Parameters
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-5 scrollbar-thin scrollbar-thumb-cyan-900/50 scrollbar-track-transparent">
        {sections.map(section => {
          const sectionDefs = PARAMS.filter(p => section.keys.includes(p.key));
          const headerColor = section.color === "cyan"
            ? "text-cyan-500/70"
            : section.color === "amber"
            ? "text-amber-500/70"
            : "text-white/30";

          return (
            <div key={section.title} className="space-y-3">
              <div className={`text-[9px] tracking-[0.25em] uppercase font-bold ${headerColor}`}>
                ── {section.title}
              </div>
              {sectionDefs.map(def => (
                <ParamRow
                  key={def.key}
                  def={def}
                  value={params[def.key] as number}
                  onUpdate={v => onUpdate(def.key, v as BlackholeParams[typeof def.key])}
                />
              ))}
            </div>
          );
        })}

        {/* Kerr parameter display */}
        <div className="mt-4 p-3 border border-cyan-900/30 rounded bg-cyan-950/20">
          <div className="text-[9px] tracking-widest text-cyan-500/50 uppercase mb-2">Derived Values</div>
          <div className="space-y-1 text-[10px] font-mono">
            <div className="flex justify-between">
              <span className="text-white/30">r₊ (outer horizon)</span>
              <span className="text-cyan-300/70">
                {(1 + Math.sqrt(Math.max(1 - params.spin * params.spin, 0))).toFixed(4)} M
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/30">r₋ (inner horizon)</span>
              <span className="text-cyan-300/70">
                {(1 - Math.sqrt(Math.max(1 - params.spin * params.spin, 0))).toFixed(4)} M
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/30">r_ergo (equatorial)</span>
              <span className="text-amber-300/70">2.0000 M</span>
            </div>
            <div className="flex justify-between">
              <span className="text-white/30">r_ISCO (prograde)</span>
              <span className="text-amber-300/70">
                {getProgradeISCO(params.spin).toFixed(4)} M
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Prograde ISCO for Kerr metric (Bardeen 1972)
function getProgradeISCO(a: number): number {
  const M = 1;
  const Z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const Z2 = Math.sqrt(3 * a * a + Z1 * Z1);
  return M * (3 + Z2 - Math.sqrt((3 - Z1) * (3 + Z1 + 2 * Z2)));
}
