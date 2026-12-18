// Ported from the tender executive dashboard: the participation filter types (lib/slices/filtersSlice.ts) and the flow
// tree (components/participation-flow/tree.ts), pure data, so tender-query.ts needs no Redux or React.
export type ParticipationFilter = "participated" | "notParticipated" | "upcomingRa" | "participatedWithRa" | "participatedWithoutRa" | "yetToOpenRa" | "bidOpeningPendingExclRa" | "participatedTotal" | "raDone" | "raPending" | "technicalOpen" | "technicalNotOpen" | "weL1" | "weLost" | "expRaDate" | "contractReceived" | "contractPending" | "financialOpen" | "financialNotOpen" | "financialWeL1" | "financialWeLost" | "financialContractReceived" | "financialContractPending";
export type AnalyticsFilter = "aiYes" | "aiYesUnallocated" | "apmYesAllocated" | "apmYesUnallocated" | null;

/**
 * A node in the participation funnel.
 *
 * `id` doubles as the key into the counts record built by the chart, so it is
 * unique across the whole diagram; `filter` is the Redux filter the node
 * toggles. The two differ for the branch roots (id `withRa` toggles
 * `participatedWithRa`).
 */
export interface FlowNode {
  id: string;
  filter: ParticipationFilter;
  label: string;
  /** Tailwind text colour for the count. */
  accent: string;
  /** Stroke colour used for this node's incoming edge when the path is live. */
  edge: string;
  children?: FlowNode[];
}

export const WITH_RA_TREE: FlowNode = {
  id: "withRa",
  filter: "participatedWithRa",
  label: "With RA",
  accent: "text-violet-300 dark:text-violet-300/80",
  edge: "rgb(196 181 253)",
  children: [
    {
      id: "raDone",
      filter: "raDone",
      label: "RA Done",
      accent: "text-emerald-300 dark:text-emerald-300/80",
      edge: "rgb(110 231 183)",
      children: [
        {
          id: "weL1",
          filter: "weL1",
          label: "We L1",
          accent: "text-emerald-300 dark:text-emerald-300/80",
          edge: "rgb(110 231 183)",
          children: [
            {
              id: "contractReceived",
              filter: "contractReceived",
              label: "Contract Received",
              accent: "text-teal-300 dark:text-teal-300/80",
              edge: "rgb(94 234 212)",
            },
            {
              id: "contractPending",
              filter: "contractPending",
              label: "Contract Pending",
              accent: "text-orange-300 dark:text-orange-300/80",
              edge: "rgb(253 186 116)",
            },
          ],
        },
        {
          id: "weLost",
          filter: "weLost",
          label: "We Lost",
          accent: "text-rose-300 dark:text-rose-300/80",
          edge: "rgb(253 164 175)",
        },
      ],
    },
    {
      id: "raPending",
      filter: "raPending",
      label: "RA Pending",
      accent: "text-amber-300 dark:text-amber-300/80",
      edge: "rgb(252 211 77)",
      children: [
        {
          id: "expRaDate",
          filter: "expRaDate",
          label: "Exp RA Date",
          accent: "text-sky-300 dark:text-sky-300/80",
          edge: "rgb(125 211 252)",
        },
      ],
    },
  ],
};

export const WITHOUT_RA_TREE: FlowNode = {
  id: "withoutRa",
  filter: "participatedWithoutRa",
  label: "Without RA",
  accent: "text-cyan-300 dark:text-cyan-300/80",
  edge: "rgb(103 232 249)",
  children: [
    {
      id: "technicalOpen",
      filter: "technicalOpen",
      label: "Technical Open",
      accent: "text-emerald-300 dark:text-emerald-300/80",
      edge: "rgb(110 231 183)",
      children: [
        {
          id: "financialOpen",
          filter: "financialOpen",
          label: "Financial Open",
          accent: "text-amber-300 dark:text-amber-300/80",
          edge: "rgb(252 211 77)",
          children: [
            {
              id: "financialWeL1",
              filter: "financialWeL1",
              label: "We L1",
              accent: "text-emerald-300 dark:text-emerald-300/80",
              edge: "rgb(110 231 183)",
              children: [
                {
                  id: "financialContractReceived",
                  filter: "financialContractReceived",
                  label: "Contract Received",
                  accent: "text-teal-300 dark:text-teal-300/80",
                  edge: "rgb(94 234 212)",
                },
                {
                  id: "financialContractPending",
                  filter: "financialContractPending",
                  label: "Contract Pending",
                  accent: "text-orange-300 dark:text-orange-300/80",
                  edge: "rgb(253 186 116)",
                },
              ],
            },
            {
              id: "financialWeLost",
              filter: "financialWeLost",
              label: "We Lost",
              accent: "text-rose-300 dark:text-rose-300/80",
              edge: "rgb(253 164 175)",
            },
          ],
        },
        {
          id: "financialNotOpen",
          filter: "financialNotOpen",
          label: "Financial Not Open",
          accent: "text-slate-300 dark:text-slate-300/80",
          edge: "rgb(203 213 225)",
        },
      ],
    },
    {
      id: "technicalNotOpen",
      filter: "technicalNotOpen",
      label: "Technical Not Open",
      accent: "text-rose-300 dark:text-rose-300/80",
      edge: "rgb(253 164 175)",
    },
  ],
};

export const FLOW_TREES: { tree: FlowNode; heading: string; tone: string }[] = [
  { tree: WITH_RA_TREE, heading: "With RA", tone: "text-violet-300/80 dark:text-violet-300/65" },
  { tree: WITHOUT_RA_TREE, heading: "Without RA", tone: "text-cyan-300/80 dark:text-cyan-300/65" },
];

/** Every node of a tree, depth-first. */
export function flatten(node: FlowNode): FlowNode[] {
  const out: FlowNode[] = [node];
  for (const kid of node.children ?? []) out.push(...flatten(kid));
  return out;
}

/**
 * Ancestor chain for a node id, root first, excluding the node itself.
 * Replaces the two hand-maintained parentMap/childrenMap tables the old chart
 * carried, which had drifted out of sync with the rendered tree.
 */
export function ancestorsOf(root: FlowNode, id: string): FlowNode[] {
  const trail: FlowNode[] = [];
  const walk = (node: FlowNode): boolean => {
    if (node.id === id) return true;
    for (const kid of node.children ?? []) {
      trail.push(node);
      if (walk(kid)) return true;
      trail.pop();
    }
    return false;
  };
  return walk(root) ? trail : [];
}

/**
 * Each flow node's filter preceded by its ancestors', keyed by the node's own
 * filter. The branch-agnostic predicates (weLost, technicalOpen, weL1 ...) only
 * mean the right thing ANDed with this chain, which is what handleSelect
 * dispatches and what the counts query has to reproduce.
 */
export const PARTICIPATION_CHAINS: Partial<
  Record<ParticipationFilter, ParticipationFilter[]>
> = Object.fromEntries(
  FLOW_TREES.flatMap(({ tree }) =>
    flatten(tree).map((n) => [
      n.filter,
      [...ancestorsOf(tree, n.id).map((a) => a.filter), n.filter],
    ]),
  ),
);
