import { HomeScreen } from "@/components/scanner/home-screen";
import { loadFeatures, loadNews, loadRisk, loadRun, loadSettings, loadStatus } from "@/lib/load-run";

export default async function Page() {
  const [run, settings, status, risk, news] = await Promise.all([loadRun(), loadSettings(), loadStatus(), loadRisk(), loadNews()]);
  return <HomeScreen run={run} initialSettings={settings} status={status} risk={risk} news={news} features={loadFeatures()} />;
}
