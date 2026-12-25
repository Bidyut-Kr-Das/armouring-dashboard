import type { ReactNode } from "react";
import { BRAND } from "@/components/flow/theme";
import { Badge } from "@/components/ui/badge";
import { Stat, Stats } from "@/components/ui/stat";
import "./auth-shell.css";

// Made-up orders: this page is open to everyone, so nothing here is, or looks like, a real figure that matters.
const SAMPLE = [
  ["S-1041", "3C x 240 sq mm, 11 kV", "8.4", "28-Dec", "Running"],
  ["S-1042", "3C x 300 sq mm, 33 kV", "5.2", "30-Dec", "Planned"],
  ["S-1043", "4C x 95 sq mm, 1.1 kV", "12.0", "31-Dec", "Dispatched"],
  ["S-1044", "3C x 185 sq mm, 11 kV", "6.7", "04-Jan", "Running"],
  ["S-1045", "1C x 630 sq mm, 33 kV", "3.1", "06-Jan", "Planned"],
  ["S-1046", "3C x 400 sq mm, 11 kV", "9.9", "09-Jan", "Running"],
  ["S-1047", "3.5C x 120 sq mm, 1.1 kV", "7.5", "11-Jan", "Planned"],
  ["S-1048", "3C x 150 sq mm, 33 kV", "4.6", "13-Jan", "Planned"],
  ["S-1049", "4C x 50 sq mm, 1.1 kV", "15.2", "14-Jan", "Running"],
  ["S-1050", "1C x 400 sq mm, 66 kV", "2.8", "18-Jan", "Planned"],
  ["S-1051", "3C x 95 sq mm, 11 kV", "10.4", "20-Jan", "Planned"],
  ["S-1052", "3C x 240 sq mm, 33 kV", "6.1", "22-Jan", "Planned"],
  ["S-1053", "2C x 16 sq mm, 1.1 kV", "21.0", "23-Jan", "Planned"],
];
const TONE = { Running: "good", Planned: "neutral", Dispatched: "accent" } as const;

/** A picture of the dashboard in its own parts, so it always looks like the app. */
function Dashboard() {
  return (
    <div className="auth-window" aria-hidden inert>
      <div className="flex h-11 items-center gap-5 bg-accent px-4 text-xs font-medium text-on-accent">
        <span className="rounded-sm bg-white px-2.5 py-1 font-semibold text-[#1e3a8a]">Production</span>
        <span>Club &amp; Run</span>
        <span>Cards</span>
        <span>Machines</span>
        <span>Drum purchase</span>
      </div>
      <div className="space-y-3 p-4">
        <Stats>
          <Stat label="Open orders" value="24" />
          <Stat label="Running" value="9" />
          <Stat label="Dispatched today" value="4" />
          <Stat label="Cable made today" value="18.6" unit="km" />
        </Stats>
        <div className="overflow-hidden rounded-panel border border-line-2 bg-surface text-xs">
          <div className="auth-row border-t-0! bg-sunken font-medium text-ink-2"><span>Order</span><span>Item</span><span>Km</span><span>Due</span><span>Status</span></div>
          {SAMPLE.map(([order, item, km, due, status]) => (
            <div key={order} className="auth-row">
              <span className="font-medium">{order}</span><span>{item}</span><span className="num">{km}</span><span className="num">{due}</span>
              <span><Badge tone={TONE[status as keyof typeof TONE]}>{status}</Badge></span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The frame for sign-in, sign-up and a new password: the form, and from a laptop's width the dashboard beside it. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-form">
        <div className="auth-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.logo} alt="Laser Power & Infra" width={52} height={52} className="auth-logo" />
          <div className="auth-head">
            <h1>{title}</h1>
            <p className="mt-1.5 text-body text-ink-2">{subtitle}</p>
          </div>
          <div className="auth-body">{children}</div>
        </div>
      </div>
      <div className="auth-side">
        <div>
          <h2>Every order, from enquiry to payment</h2>
          <p className="mt-3 text-body opacity-80">Kharagpur and Dhulagori on one screen.</p>
        </div>
        <Dashboard />
      </div>
    </main>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-control bg-critical-bg px-3 py-2 text-label text-critical">
      {children}
    </p>
  );
}
