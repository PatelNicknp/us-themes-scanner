import { HomeScreen } from "@/components/scanner/home-screen";
import { loadRisk, loadRun, loadSettings, loadStatus } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [run, settings, status, risk] = await Promise.all([loadRun(), loadSettings(), loadStatus(), loadRisk()]);
  return <HomeScreen run={run} initialSettings={settings} status={status} risk={risk} />;
}
