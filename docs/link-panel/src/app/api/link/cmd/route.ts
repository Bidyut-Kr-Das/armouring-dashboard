import { handleCommand } from '@/lib/commands';
import { getSources, getStore, getUser } from '@/lib/wiring';

// POST /api/link/cmd   body: { "line": "show ENQ-16528-25-26" }
export async function POST(req: Request) {
  const user = await getUser(req);
  if (!user) return Response.json({ lines: ['sign in first'] }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { line?: unknown };
  if (typeof body.line !== 'string') return Response.json({ lines: ['bad request'] }, { status: 400 });
  const out = await handleCommand(body.line, { user, store: await getStore(), sources: await getSources() });
  return Response.json(out);
}
