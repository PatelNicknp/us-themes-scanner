import { RiskScreen } from "@/components/scanner/risk-screen";
import { loadMarketHistory, loadRisk, loadRun, loadSettings } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function RiskPage() {
  const [run, settings, risk, history] = await Promise.all([
    loadRun(),
    loadSettings(),
    loadRisk(),
    loadMarketHistory(),
  ]);
  return <RiskScreen run={run} initialSettings={settings} report={risk} history={history} />;
}
