import type { Metadata } from "next";
import "./settings.css";

export const metadata: Metadata = { title: "Configurações" };

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <div className="trama-settings">{children}</div>;
}
