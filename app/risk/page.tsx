import { RiskScreen } from "@/components/scanner/risk-screen";
import { loadMarketHistory, loadNews, loadRisk, loadRun, loadSettings } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function RiskPage() {
  const [run, settings, risk, history, news] = await Promise.all([
    loadRun(),
    loadSettings(),
    loadRisk(),
    loadMarketHistory(),
    loadNews(),
  ]);
  return <RiskScreen run={run} initialSettings={settings} report={risk} history={history} news={news} />;
}
