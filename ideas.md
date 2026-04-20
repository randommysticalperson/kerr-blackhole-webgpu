# Design Ideas: Gargantua — Kerr Black Hole WebGPU Ray Tracer

## Approach A — "Scientific Observatory"
<response>
<text>
**Design Movement:** Brutalist Scientific Instrument
**Core Principles:** Raw data aesthetic, monospaced precision, high-contrast readability, instrument-panel density
**Color Philosophy:** Near-black background (#080810), amber/orange HUD accents (#FF8C00), white readouts — evoking CRT oscilloscopes and mission control
**Layout Paradigm:** Full-bleed canvas occupies 75% of viewport; a vertical instrument panel on the right edge contains all controls as labeled dials and readouts
**Signature Elements:** Monospaced parameter labels, thin hairline separators, scanline overlay on the canvas
**Interaction Philosophy:** Controls feel like adjusting a real physics instrument — no rounded cards, just raw sliders with numeric readouts
**Animation:** Canvas renders continuously; UI elements have zero animation — static, purposeful
**Typography System:** JetBrains Mono for all text; no serif; hierarchy through size and color only
</text>
<probability>0.07</probability>
</response>

## Approach B — "Cosmic Visualization Lab" ← SELECTED
<response>
<text>
**Design Movement:** Deep Space Data Visualization — inspired by NASA mission dashboards and ESO telescope interfaces
**Core Principles:** Immersive full-canvas render, minimal chrome, physics-forward labeling, asymmetric split layout
**Color Philosophy:** True black background (#000005), electric cyan (#00E5FF) for interactive accents, warm amber (#FFB347) for disk-related parameters — the cold/hot duality mirrors the physics
**Layout Paradigm:** Canvas fills the entire viewport as the hero. A collapsible left-side drawer holds parameter controls. A thin top bar carries the title and a "Physics Notes" toggle. No centered cards.
**Signature Elements:** Thin cyan border-left on section headers, parameter values displayed as live numeric readouts beside each slider, a subtle grid reticle overlay on the canvas
**Interaction Philosophy:** The simulation is the UI — controls are secondary and collapse away. Hovering a parameter highlights its effect in a tooltip grounded in the paper's equations.
**Animation:** Canvas renders in real-time via WebGPU compute; drawer slides in/out with a 200ms ease; parameter changes cause smooth uniform interpolation
**Typography System:** Space Grotesk (bold display) + Space Mono (parameter labels/values) — the "Space" pairing reinforces the domain
</text>
<probability>0.08</probability>
</response>

## Approach C — "Interstellar Film Aesthetic"
<response>
<text>
**Design Movement:** Cinematic Sci-Fi — referencing the Interstellar title cards and IMAX frame
**Core Principles:** Letterbox aspect ratio for the canvas, film-grain texture, sparse typography, dramatic contrast
**Color Philosophy:** Deep charcoal (#0A0A0F), pure white text, gold (#C9A84C) for accents — mimicking film title typography
**Layout Paradigm:** Canvas centered with letterbox bars top/bottom; controls appear as a bottom HUD that slides up on hover
**Signature Elements:** Film grain overlay, letterbox bars with parameter text printed in them, a "GARGANTUA" title card in the top bar
**Interaction Philosophy:** Minimal interaction — the simulation runs autonomously; users can tweak spin parameter via a single prominent dial
**Animation:** Slow camera orbit animation by default; grain flickers at 24fps to simulate film
**Typography System:** Cormorant Garamond (display) + IBM Plex Mono (data readouts)
</text>
<probability>0.06</probability>
</response>

---

## Selected: Approach B — "Cosmic Visualization Lab"

Full-bleed WebGPU canvas as the primary experience, collapsible left panel for physics parameters, Space Grotesk + Space Mono typography, cyan/amber accent duality.
