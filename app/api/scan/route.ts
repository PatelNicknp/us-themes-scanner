import { runOpenCheck } from "@/lib/run-open-check";
import { runMorningScan } from "@/lib/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { kind?: string };
  const kind = body.kind === "open-check" ? "open-check" : "morning";
  try {
    const result = kind === "morning" ? await runMorningScan() : await runOpenCheck();
    return Response.json({ ok: true, summary: result.summary, skipped: result.skipped });
  } catch (error) {
    const summary = error instanceof Error ? error.message : "The run failed.";
    return Response.json({ ok: false, summary }, { status: 500 });
  }
}
