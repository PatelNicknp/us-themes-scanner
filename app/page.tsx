import { HomeScreen } from "@/components/scanner/home-screen";
import { loadNews, loadRisk, loadRun, loadSettings, loadStatus } from "@/lib/load-run";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [run, settings, status, risk, news] = await Promise.all([loadRun(), loadSettings(), loadStatus(), loadRisk(), loadNews()]);
  return <HomeScreen run={run} initialSettings={settings} status={status} risk={risk} news={news} />;
}
