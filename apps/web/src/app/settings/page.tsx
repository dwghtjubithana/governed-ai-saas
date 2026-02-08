"use client";

import { useState, useEffect } from "react";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";

interface PlatformSettings {
  defaultLane: "trading" | "sports";
  riskAppetite: "conservative" | "moderate" | "aggressive";
  notifications: {
    deploymentFailures: boolean;
    autoPromotions: boolean;
    heartbeatAlerts: boolean;
  };
  display: {
    timeRange: "24h" | "7d" | "30d" | "90d";
    compactCards: boolean;
  };
}

const DEFAULT_SETTINGS: PlatformSettings = {
  defaultLane: "trading",
  riskAppetite: "moderate",
  notifications: {
    deploymentFailures: true,
    autoPromotions: true,
    heartbeatAlerts: false,
  },
  display: {
    timeRange: "7d",
    compactCards: false,
  },
};

const STORAGE_KEY = "governed-ai-settings";

function loadSettings(): PlatformSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export default function SettingsPage() {
  const { token, user, logout } = useAuth();
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  const save = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      setMessage({ type: "success", text: "Settings saved" });
      setTimeout(() => setMessage(null), 3000);
    } catch {
      setMessage({ type: "error", text: "Failed to save settings" });
    }
  };

  const update = <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const updateNotif = (key: keyof PlatformSettings["notifications"], value: boolean) => {
    setSettings((prev) => ({
      ...prev,
      notifications: { ...prev.notifications, [key]: value },
    }));
  };

  const updateDisplay = <K extends keyof PlatformSettings["display"]>(
    key: K,
    value: PlatformSettings["display"][K],
  ) => {
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, [key]: value },
    }));
  };

  return (
    <AppLayout>
      <PageHeader
        title="Settings"
        description="Platform preferences and configuration"
      />

      {message && (
        <div
          className={`mb-6 p-4 rounded-lg ${
            message.type === "success"
              ? "bg-[var(--accent-success)]/10 text-[var(--accent-success)] border border-[var(--accent-success)]/20"
              : "bg-[var(--accent-error)]/10 text-[var(--accent-error)] border border-[var(--accent-error)]/20"
          }`}
        >
          <p className="text-sm">{message.text}</p>
        </div>
      )}

      <div className="space-y-6 max-w-3xl">
        {/* Account */}
        <Card>
          <CardHeader title="Account" description="Your account details" />
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[var(--text-secondary)]">Email</p>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {user?.email ?? "—"}
                </p>
              </div>
              <Button variant="danger" size="sm" onClick={logout}>
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Default Lane */}
        <Card>
          <CardHeader
            title="Default Lane"
            description="Choose your default lane when creating new strategies and portfolios"
          />
          <CardContent>
            <div className="flex gap-3">
              {(["trading", "sports"] as const).map((lane) => (
                <button
                  key={lane}
                  onClick={() => update("defaultLane", lane)}
                  className={`flex-1 p-4 rounded-lg border transition-all ${
                    settings.defaultLane === lane
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-default)] hover:border-[var(--border-hover)] bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <p className="font-medium text-[var(--text-primary)]">
                    {lane === "trading" ? "Trading" : "Sports Betting"}
                  </p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">
                    {lane === "trading"
                      ? "MT5 / Forex / Crypto strategies"
                      : "Sports event-based strategies"}
                  </p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Risk Appetite */}
        <Card>
          <CardHeader
            title="Default Risk Appetite"
            description="Set the default risk level for new strategies"
          />
          <CardContent>
            <div className="flex gap-3">
              {(
                [
                  { value: "conservative", label: "Conservative", desc: "Lower risk, smaller position sizes" },
                  { value: "moderate", label: "Moderate", desc: "Balanced risk-reward approach" },
                  { value: "aggressive", label: "Aggressive", desc: "Higher risk, larger positions" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => update("riskAppetite", opt.value)}
                  className={`flex-1 p-4 rounded-lg border transition-all ${
                    settings.riskAppetite === opt.value
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-default)] hover:border-[var(--border-hover)] bg-[var(--bg-tertiary)]"
                  }`}
                >
                  <p className="font-medium text-[var(--text-primary)]">{opt.label}</p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">{opt.desc}</p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Notifications */}
        <Card>
          <CardHeader
            title="Notifications"
            description="Configure which events you want to be notified about"
          />
          <CardContent className="space-y-4">
            {(
              [
                {
                  key: "deploymentFailures" as const,
                  label: "Deployment Failures",
                  desc: "Get notified when a deployment fails or enters error state",
                },
                {
                  key: "autoPromotions" as const,
                  label: "Auto-Promotions",
                  desc: "Get notified when a version is automatically promoted by policy",
                },
                {
                  key: "heartbeatAlerts" as const,
                  label: "Stale Heartbeat Alerts",
                  desc: "Get notified when a running deployment's heartbeat goes stale (>5 min)",
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-start gap-3 p-3 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={settings.notifications[opt.key]}
                  onChange={(e) => updateNotif(opt.key, e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">{opt.label}</p>
                  <p className="text-xs text-[var(--text-tertiary)]">{opt.desc}</p>
                </div>
              </label>
            ))}
          </CardContent>
        </Card>

        {/* Display */}
        <Card>
          <CardHeader
            title="Display Preferences"
            description="Customize how data is presented"
          />
          <CardContent className="space-y-4">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)] mb-2">
                Default Time Range
              </p>
              <div className="flex gap-2">
                {(
                  [
                    { value: "24h", label: "24 Hours" },
                    { value: "7d", label: "7 Days" },
                    { value: "30d", label: "30 Days" },
                    { value: "90d", label: "90 Days" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => updateDisplay("timeRange", opt.value)}
                    className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                      settings.display.timeRange === opt.value
                        ? "bg-[var(--accent-primary)] text-white font-medium"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-start gap-3 p-3 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors cursor-pointer">
              <input
                type="checkbox"
                checked={settings.display.compactCards}
                onChange={(e) => updateDisplay("compactCards", e.target.checked)}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">Compact Cards</p>
                <p className="text-xs text-[var(--text-tertiary)]">
                  Show less detail on strategy and portfolio cards
                </p>
              </div>
            </label>
          </CardContent>
        </Card>

        {/* Save */}
        <div className="flex justify-end pb-8">
          <Button variant="primary" onClick={save}>
            Save Settings
          </Button>
        </div>
      </div>
    </AppLayout>
  );
}
