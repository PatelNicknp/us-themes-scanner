import { SettingsScreen } from "@/components/scanner/settings-screen";
import { loadSettings } from "@/lib/load-run";

export const metadata = {
  title: "Settings · Themes Scanner",
};

export default async function SettingsPage() {
  const settings = await loadSettings();
  return <SettingsScreen initialSettings={settings} />;
}
