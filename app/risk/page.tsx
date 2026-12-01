import { RiskScreen } from "@/components/scanner/risk-screen";
import { loadRisk, loadRun, loadSettings } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function RiskPage() {
  const [run, settings, risk] = await Promise.all([loadRun(), loadSettings(), loadRisk()]);
  return <RiskScreen run={run} initialSettings={settings} report={risk} />;
}
