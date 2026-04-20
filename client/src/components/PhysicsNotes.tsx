// ============================================================
// PhysicsNotes — Equations & Physics Background
// Based on James et al. (2015), arXiv:1502.03808
// ============================================================
import { X } from "lucide-react";

interface Props {
  onClose: () => void;
}

export default function PhysicsNotes({ onClose }: Props) {
  return (
    <div className="h-full w-80 bg-black/90 backdrop-blur-md border-l border-cyan-900/30 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-14 pb-3 border-b border-cyan-900/20">
        <div>
          <div className="text-white text-sm font-bold tracking-wide" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            Physics Notes
          </div>
          <div className="text-[9px] text-cyan-500/50 tracking-widest uppercase">
            arXiv:1502.03808
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 text-white/30 hover:text-white/70 transition-colors"
        >
          <X size={14} />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 text-[11px] leading-relaxed">

        <Section title="Kerr Metric">
          <p className="text-white/50 mb-2">
            The Kerr metric describes spacetime around a rotating black hole of mass M and angular momentum J = aM:
          </p>
          <Eq>ds² = -(1-2Mr/Σ)dt² - (4Mar sin²θ/Σ)dt dφ + Σ/Δ dr² + Σ dθ² + (r²+a²+2Ma²r sin²θ/Σ)sin²θ dφ²</Eq>
          <p className="text-white/50 mt-2">
            where Σ = r² + a²cos²θ and Δ = r² − 2Mr + a².
          </p>
        </Section>

        <Section title="Event Horizons">
          <p className="text-white/50 mb-2">
            The outer (r₊) and inner (r₋) horizons occur where Δ = 0:
          </p>
          <Eq>r± = M ± √(M² − a²)</Eq>
          <p className="text-white/50 mt-2">
            For a = 0 (Schwarzschild): r₊ = 2M. For a → M (extremal): r₊ → M.
          </p>
        </Section>

        <Section title="Ergosphere">
          <p className="text-white/50 mb-2">
            The static limit (ergosphere boundary) in the equatorial plane:
          </p>
          <Eq>r_ergo = 2M  (equatorial)</Eq>
          <p className="text-white/50 mt-2">
            Inside the ergosphere, no observer can remain stationary — frame dragging forces all matter to co-rotate with the hole.
          </p>
        </Section>

        <Section title="Prograde ISCO">
          <p className="text-white/50 mb-2">
            The innermost stable circular orbit (ISCO) for prograde orbits (Bardeen 1972):
          </p>
          <Eq>Z₁ = 1 + ∛(1−a²)(∛(1+a) + ∛(1−a))</Eq>
          <Eq>Z₂ = √(3a² + Z₁²)</Eq>
          <Eq>r_ISCO = M(3 + Z₂ − √((3−Z₁)(3+Z₁+2Z₂)))</Eq>
          <p className="text-white/50 mt-2">
            For a=0: r_ISCO = 6M. For a→M: r_ISCO → M (prograde).
          </p>
        </Section>

        <Section title="Geodesic Integration">
          <p className="text-white/50 mb-2">
            Photon paths (null geodesics) satisfy the Hamiltonian:
          </p>
          <Eq>H = ½ g^μν p_μ p_ν = 0</Eq>
          <p className="text-white/50 mt-2 mb-2">
            The equations of motion are:
          </p>
          <Eq>dx^μ/dλ = ∂H/∂p_μ</Eq>
          <Eq>dp_μ/dλ = −∂H/∂x^μ</Eq>
          <p className="text-white/50 mt-2">
            This simulation integrates these using a 2nd-order Runge-Kutta method in pseudo-Cartesian coordinates with the Kerr correction tensor.
          </p>
        </Section>

        <Section title="Accretion Disk">
          <p className="text-white/50 mb-2">
            Shakura-Sunyaev thin disk temperature profile:
          </p>
          <Eq>T(r) = T_peak × (r_inner / r)^(3/4)</Eq>
          <p className="text-white/50 mt-2 mb-2">
            Keplerian orbital velocity:
          </p>
          <Eq>v_φ ∝ r^(−1/2)</Eq>
          <p className="text-white/50 mt-2">
            Differential rotation winds structures into arcs. FBM noise with anisotropic sampling creates realistic turbulent ring patterns.
          </p>
        </Section>

        <Section title="Doppler Beaming">
          <p className="text-white/50 mb-2">
            Relativistic Doppler factor for disk material at velocity β = v/c:
          </p>
          <Eq>D = 1 / (1 − β cos θ)</Eq>
          <p className="text-white/50 mt-2 mb-2">
            Observed intensity transforms as:
          </p>
          <Eq>I_obs = I_emit × D³</Eq>
          <p className="text-white/50 mt-2">
            The approaching side (D &gt; 1) brightens dramatically; the receding side dims. This asymmetry is a key observational signature of Kerr black holes.
          </p>
        </Section>

        <Section title="Blackbody Radiation">
          <p className="text-white/50 mb-2">
            Disk color follows the Planck spectrum. The peak wavelength shifts with temperature (Wien's law):
          </p>
          <Eq>λ_peak = 2.898×10⁻³ / T  (meters)</Eq>
          <p className="text-white/50 mt-2">
            Inner disk (~10,000K): blue-white. Outer disk (~3,000K): orange-red.
          </p>
        </Section>

        <Section title="Gravitational Lensing">
          <p className="text-white/50 mb-2">
            Light rays passing near the photon sphere (r = 3M for Schwarzschild) can orbit the black hole multiple times, producing:
          </p>
          <ul className="text-white/40 space-y-1 list-none pl-2">
            <li className="before:content-['→'] before:mr-2 before:text-cyan-500/50">Einstein rings</li>
            <li className="before:content-['→'] before:mr-2 before:text-cyan-500/50">Multiple images of same source</li>
            <li className="before:content-['→'] before:mr-2 before:text-cyan-500/50">The black hole shadow</li>
            <li className="before:content-['→'] before:mr-2 before:text-cyan-500/50">Disk visible above and below</li>
          </ul>
        </Section>

        <div className="pt-2 border-t border-cyan-900/20">
          <div className="text-[9px] text-white/20 leading-relaxed">
            James, O., von Tunzelmann, E., Franklin, P., &amp; Thorne, K. S. (2015).
            Classical and Quantum Gravity 32, 065001.{" "}
            <a
              href="https://arxiv.org/abs/1502.03808"
              target="_blank"
              rel="noopener noreferrer"
              className="text-cyan-500/50 hover:text-cyan-400/80 transition-colors"
            >
              arXiv:1502.03808
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-[9px] tracking-[0.25em] uppercase text-cyan-500/60 font-bold border-l-2 border-cyan-500/40 pl-2">
        {title}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Eq({ children }: { children: React.ReactNode }) {
  return (
    <div className="font-mono text-[10px] text-cyan-300/70 bg-cyan-950/30 border border-cyan-900/30 rounded px-3 py-1.5 my-1 overflow-x-auto whitespace-nowrap">
      {children}
    </div>
  );
}
