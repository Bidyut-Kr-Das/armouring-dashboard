import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.ts";
import { PLANTS, type PlantId } from "./plants.ts";

// One client per plant and server process; reused across dev hot reloads. After `prisma generate` the client class is
// new, so the clients of the old class (which do not know the new columns) are dropped instead of reused. The class is
// kept beside its clients: `instanceof` is always false for this generated client (Prisma 7), which made a new client,
// with connections of its own, on every dbFor() call. A client is kept with the address it was made for: a script sets
// DATABASE_URL (process.loadEnvFile) after this module is loaded, and the client made before that has no address.
type Kept = { url: string | undefined; client: PrismaClient };
const globalForPrisma = globalThis as unknown as { prisma?: { cls: unknown; byPlant: Partial<Record<PlantId, Kept>> } };
const clients: Partial<Record<PlantId, Kept>> = (globalForPrisma.prisma?.cls === PrismaClient ? globalForPrisma.prisma.byPlant : undefined) ?? {};
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = { cls: PrismaClient, byPlant: clients };

/** The plant's own tables: the same models, in the plant's Postgres schema (lib/plants.ts). */
export function dbFor(id: PlantId): PrismaClient {
  const schema = (PLANTS[id] as { schema?: string }).schema;
  // A local Postgres (dev, e.g. Podman) speaks plain TCP, not Neon's websocket protocol: the pg driver (a dev dependency) for it.
  const url = process.env.DATABASE_URL;
  const local = !!url && /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const opts = schema ? { schema } : undefined;
  const kept = clients[id];
  if (kept && kept.url === url) return kept.client;
  const client = new PrismaClient({ adapter: local ? new PrismaPg({ connectionString: url }, opts) : new PrismaNeon({ connectionString: url }, opts) });
  clients[id] = { url, client };
  return client;
}

/** Kharagpur's database, and what is not per plant: users, the assistant, feedback, the Dhulagori ERP/Grid tables. */
export const db = dbFor("kgp");

/**
 * For hand-written SQL (lib/tables), which names tables without a schema: a plant with its own schema runs it with
 * that schema on the search path. Kharagpur runs it as before.
 */
export function sqlFor(id: PlantId): Pick<PrismaClient, "$queryRaw"> {
  const client = dbFor(id);
  const schema = (PLANTS[id] as { schema?: string }).schema;
  if (!schema) return client;
  const $queryRaw = ((...args: Parameters<PrismaClient["$queryRaw"]>) =>
    client.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`); // schema is a constant from lib/plants.ts
      return tx.$queryRaw(...args);
    })) as PrismaClient["$queryRaw"];
  return { $queryRaw };
}
