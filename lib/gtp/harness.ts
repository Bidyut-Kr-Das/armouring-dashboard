// The GTP Executive's harness (Deepak, 23-Dec-26): the decided values and the calculation tools the Executive works with,
// so it proposes the lowest figure it can justify (rules D1-D3) and nothing outside them. The GTP Manager uses the same tools
// to recalculate and check (claude/GTP_MANAGER.md, sec. 3).

/** Company minimum armour coverage (MD, 22-Dec-26). IS 7098-2 cl. 17.1.1 sets no per cent. */
export const ARMOUR_MIN_COVERAGE = 0.85;
/** Copper screen tape: minimum overlap (MD, 22-Dec-26; IS 7098-2 and the JBVNL spec are silent, other standards use 10%). */
export const COPPER_TAPE_MIN_OVERLAP = 0.1;
/** IEC 60949 adiabatic constants for copper. */
export const COPPER = { K: 226, beta: 234.5 } as const;

const r = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** Number of armour strips or round wires at a coverage: N = coverage x pi x (D + t) x cos(lay angle) / width.
 *  `underDia`: diameter under armour (mm); `width`: strip width or wire diameter; `thick`: strip thickness (wire: its diameter). */
export function armourCount(o: { underDia: number; width: number; thick?: number; layAngleDeg?: number; coverage?: number }) {
  const thick = o.thick ?? o.width, cov = o.coverage ?? ARMOUR_MIN_COVERAGE;
  const full = (Math.PI * (o.underDia + thick) * Math.cos(((o.layAngleDeg ?? 0) * Math.PI) / 180)) / o.width;
  // rounded up, so coverage is at least the minimum; never more than fit side by side
  const n = Math.min(Math.ceil(full * cov - 1e-9), Math.floor(full + 1e-9));
  return { count: n, fullCoverage: r(full, 1), coverage: r(n / full, 3),
    working: `pi x (${o.underDia} + ${thick}) x cos ${o.layAngleDeg ?? 0} deg / ${o.width} = ${r(full, 1)} at full coverage; x ${cov} = ${n}` };
}

/** Effective area of a helically lapped tape screen (mm2): pi x D x t / (1 - overlap). D = diameter over insulation screen. */
export const tapeArea = (dia: number, thick: number, overlap = COPPER_TAPE_MIN_OVERLAP) => (Math.PI * (dia + thick) * thick) / (1 - overlap);

/** Adiabatic short-circuit current (kA) of a copper part, IEC 60949: I = K x S x sqrt(ln((thf + beta)/(thi + beta)) / t). */
export function copperSc(o: { area: number; seconds: number; fromC: number; toC: number }) {
  const amps = COPPER.K * o.area * Math.sqrt(Math.log((o.toC + COPPER.beta) / (o.fromC + COPPER.beta)) / o.seconds);
  return { kA: r(amps / 1000, 2), working: `226 x ${r(o.area)} x sqrt(ln((${o.toC} + 234.5)/(${o.fromC} + 234.5)) / ${o.seconds}) = ${r(amps / 1000, 2)} kA` };
}

/** A thickness the Executive proposes may not go under the spec / IS nominal average (XLPE 33 kV earthed: 8.8 mm). */
export const underNominal = (value: number, nominal: number) => value < nominal - 1e-9;
