// Masters > Escalation matrix (user, 23-Dec-26): the people an escalation can go to, each linked to an app user, with
// where they stand section by section (lib/escalation/matrix.ts). A row opens the person. Signed-in readers of Masters.
import type { RowsTableDef } from "./defs.ts";

export const ESCALATION_TABLES = {
  "master-escalation": {
    name: "master-escalation",
    title: "Escalation matrix",
    roles: [],
    columns: [
      { key: "name", label: "Person", kind: "text", width: 220 },
      { key: "user", label: "Linked user", kind: "text", width: 280 },
      { key: "whatsapp", label: "WhatsApp number", kind: "text", width: 170, tones: { Saved: "good", "Not saved": "warning", "No user linked": "warning" } },
      { key: "places", label: "Escalated to them in", kind: "text", wrap: true, width: 520 },
      { key: "id", label: "id", kind: "text", hidden: true },
      { key: "userId", label: "User id", kind: "text", hidden: true },
    ],
    defaultSort: null, // as the master lists them
    defaultSize: 50,
    rows: async () => {
      const { loadMatrix, placesOf } = await import("../escalation/matrix.ts");
      const { dbFor } = await import("../db.ts");
      const m = await loadMatrix();
      const linked = m.people.flatMap((p) => (p.userId ? [p.userId] : []));
      const users = new Map((await dbFor("kgp").user.findMany({ where: { id: { in: linked } }, select: { id: true, name: true, email: true, mobile: true } })).map((u) => [u.id, u]));
      return m.people.map((p) => {
        const u = p.userId ? users.get(p.userId) : undefined;
        return {
          name: p.name,
          user: u ? (u.name ? `${u.name} (${u.email})` : u.email) : null,
          whatsapp: u ? (u.mobile ? "Saved" : "Not saved") : "No user linked",
          places: placesOf(m, p.id).map((x) => `${x.label}: level ${x.level}, ${x.afterDays} ${x.days}`).join("\n") || null,
          id: p.id,
          userId: u ? p.userId : null,
        };
      });
    },
  } satisfies RowsTableDef,
};
