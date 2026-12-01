import type { Metadata } from "next";
import { ThemeScreen } from "@/components/scanner/theme-screen";
import { loadRun, loadSettings, loadStatus } from "@/lib/load-run";
import { present } from "@/lib/present";
import { themePageParams } from "@/lib/static-site";

export function generateStaticParams() {
  return themePageParams();
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const [run, settings] = await Promise.all([loadRun(), loadSettings()]);
  const theme = present(run, settings).themes.find((item) => item.id === id);
  return { title: theme ? `${theme.name} · Themes Scanner` : "Theme · Themes Scanner" };
}

export default async function ThemePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [run, settings, status] = await Promise.all([loadRun(), loadSettings(), loadStatus()]);
  return <ThemeScreen id={id} run={run} initialSettings={settings} status={status} />;
}
