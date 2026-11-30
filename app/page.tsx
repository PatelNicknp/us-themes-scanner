import { HomeScreen } from "@/components/scanner/home-screen";
import { loadRun, loadSettings, loadStatus } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [run, settings, status] = await Promise.all([loadRun(), loadSettings(), loadStatus()]);
  return <HomeScreen run={run} initialSettings={settings} status={status} />;
}
