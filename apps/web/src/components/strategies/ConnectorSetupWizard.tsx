"use client";

import { useState, useCallback } from "react";
import { ConnectorComparisonCard } from "./ConnectorComparisonCard";
import type {
  ConnectorCredentials,
  ConnectorInfo,
  RiskControls,
  ConnectionTestResult,
} from "@/lib/live-trading-api";

type WizardStep = "choose" | "credentials" | "test" | "risk" | "review";

interface ConnectorSetupWizardProps {
  connectors: ConnectorInfo[];
  onComplete: (config: {
    connector: ConnectorCredentials;
    riskControls: RiskControls;
  }) => void;
  onCancel: () => void;
  onTestConnection: (
    credentials: ConnectorCredentials,
  ) => Promise<ConnectionTestResult>;
}

export function ConnectorSetupWizard({
  connectors,
  onComplete,
  onCancel,
  onTestConnection,
}: ConnectorSetupWizardProps) {
  const [step, setStep] = useState<WizardStep>("choose");
  const [selectedType, setSelectedType] = useState<string | null>(null);

  // MetaApi credentials
  const [metaApiToken, setMetaApiToken] = useState("");
  const [metaApiAccountId, setMetaApiAccountId] = useState("");

  // REST Bridge credentials
  const [restBridgeUrl, setRestBridgeUrl] = useState("");
  const [restBridgeAuthToken, setRestBridgeAuthToken] = useState("");

  // Connection test
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testing, setTesting] = useState(false);

  // Risk controls
  const [maxDailyLossPercent, setMaxDailyLossPercent] = useState(5);
  const [maxDrawdownPercent, setMaxDrawdownPercent] = useState(10);
  const [maxOpenPositions, setMaxOpenPositions] = useState(3);

  const getCredentials = useCallback((): ConnectorCredentials => {
    if (selectedType === "metaapi") {
      return {
        type: "metaapi",
        metaApiToken,
        metaApiAccountId,
      };
    }
    return {
      type: "rest_bridge",
      restBridgeUrl,
      restBridgeAuthToken: restBridgeAuthToken || undefined,
    };
  }, [selectedType, metaApiToken, metaApiAccountId, restBridgeUrl, restBridgeAuthToken]);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await onTestConnection(getCredentials());
      setTestResult(result);
    } catch {
      setTestResult({ ok: false, mode: selectedType!, detail: "Connection test failed" });
    } finally {
      setTesting(false);
    }
  };

  const handleComplete = () => {
    onComplete({
      connector: getCredentials(),
      riskControls: {
        maxDailyLossPercent,
        maxDrawdownPercent,
        maxOpenPositions,
      },
    });
  };

  const canProceedFromCredentials = () => {
    if (selectedType === "metaapi") {
      return metaApiToken.length > 0 && metaApiAccountId.length > 0;
    }
    return restBridgeUrl.length > 0;
  };

  const steps: { key: WizardStep; label: string }[] = [
    { key: "choose", label: "Connector" },
    { key: "credentials", label: "Credentials" },
    { key: "test", label: "Test" },
    { key: "risk", label: "Risk Controls" },
    { key: "review", label: "Review" },
  ];

  const stepIndex = steps.findIndex((s) => s.key === step);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--bg-primary)] rounded-lg border border-[var(--border-primary)] w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-primary)]">
          <h2 className="text-base font-semibold">Live Trading Setup</h2>
          <button
            onClick={onCancel}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] text-lg"
          >
            ×
          </button>
        </div>

        {/* Progress Steps */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-[var(--border-primary)]">
          {steps.map((s, i) => (
            <div key={s.key} className="flex items-center gap-1">
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  i <= stepIndex
                    ? "bg-[var(--accent-primary)] text-white"
                    : "bg-[var(--bg-tertiary)] text-[var(--text-tertiary)]"
                }`}
              >
                {i + 1}
              </div>
              <span
                className={`text-[10px] ${
                  i === stepIndex
                    ? "text-[var(--text-primary)] font-semibold"
                    : "text-[var(--text-tertiary)]"
                }`}
              >
                {s.label}
              </span>
              {i < steps.length - 1 && (
                <div
                  className={`w-4 h-px mx-1 ${
                    i < stepIndex
                      ? "bg-[var(--accent-primary)]"
                      : "bg-[var(--border-primary)]"
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Step 1: Choose Connector */}
          {step === "choose" && (
            <div>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Choose your MT5 connection method. Each has different trade-offs.
              </p>
              <ConnectorComparisonCard
                connectors={connectors}
                selectedType={selectedType}
                onSelect={setSelectedType}
              />
            </div>
          )}

          {/* Step 2: Credentials */}
          {step === "credentials" && selectedType === "metaapi" && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">MetaApi.cloud Credentials</h3>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  API Token
                </label>
                <input
                  type="password"
                  value={metaApiToken}
                  onChange={(e) => setMetaApiToken(e.target.value)}
                  placeholder="Enter your MetaApi token"
                  className="w-full px-3 py-2 text-sm rounded border border-[var(--border-primary)] bg-[var(--bg-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                  Find this in your MetaApi dashboard under API Access
                </p>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Account ID
                </label>
                <input
                  type="text"
                  value={metaApiAccountId}
                  onChange={(e) => setMetaApiAccountId(e.target.value)}
                  placeholder="e.g., 1234abcd-5678-efgh"
                  className="w-full px-3 py-2 text-sm rounded border border-[var(--border-primary)] bg-[var(--bg-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                  The MetaApi account ID for your MT5 account
                </p>
              </div>
            </div>
          )}

          {step === "credentials" && selectedType === "rest_bridge" && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">REST Bridge Configuration</h3>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Bridge URL
                </label>
                <input
                  type="text"
                  value={restBridgeUrl}
                  onChange={(e) => setRestBridgeUrl(e.target.value)}
                  placeholder="http://your-vps:8080"
                  className="w-full px-3 py-2 text-sm rounded border border-[var(--border-primary)] bg-[var(--bg-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                  URL of your self-hosted MT5 REST bridge
                </p>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-secondary)] mb-1">
                  Auth Token (optional)
                </label>
                <input
                  type="password"
                  value={restBridgeAuthToken}
                  onChange={(e) => setRestBridgeAuthToken(e.target.value)}
                  placeholder="Bearer token for authentication"
                  className="w-full px-3 py-2 text-sm rounded border border-[var(--border-primary)] bg-[var(--bg-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Step 3: Test Connection */}
          {step === "test" && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Test Connection</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Verify your{" "}
                {selectedType === "metaapi" ? "MetaApi.cloud" : "REST Bridge"}{" "}
                connection before proceeding.
              </p>

              <button
                onClick={handleTestConnection}
                disabled={testing}
                className="px-4 py-2 text-sm font-medium rounded bg-[var(--accent-primary)] text-white hover:opacity-90 disabled:opacity-50"
              >
                {testing ? "Testing..." : "Test Connection"}
              </button>

              {testResult && (
                <div
                  className={`p-3 rounded border text-sm ${
                    testResult.ok
                      ? "bg-[var(--accent-success)]/10 border-[var(--accent-success)]/30 text-[var(--accent-success)]"
                      : "bg-[var(--accent-error)]/10 border-[var(--accent-error)]/30 text-[var(--accent-error)]"
                  }`}
                >
                  <div className="font-semibold text-xs mb-1">
                    {testResult.ok ? "Connection Successful" : "Connection Failed"}
                  </div>
                  <div className="text-xs opacity-80">{testResult.detail}</div>
                </div>
              )}
            </div>
          )}

          {/* Step 4: Risk Controls */}
          {step === "risk" && (
            <div className="space-y-5">
              <h3 className="text-sm font-semibold">Risk Controls</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Set automated risk limits. Trading will halt if any limit is
                breached.
              </p>

              <div>
                <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-2">
                  <span>Max Daily Loss</span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {maxDailyLossPercent}%
                  </span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  step="0.5"
                  value={maxDailyLossPercent}
                  onChange={(e) =>
                    setMaxDailyLossPercent(Number(e.target.value))
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-tertiary)]">
                  <span>1%</span>
                  <span>10%</span>
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-2">
                  <span>Max Drawdown</span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {maxDrawdownPercent}%
                  </span>
                </label>
                <input
                  type="range"
                  min="5"
                  max="20"
                  step="1"
                  value={maxDrawdownPercent}
                  onChange={(e) =>
                    setMaxDrawdownPercent(Number(e.target.value))
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-tertiary)]">
                  <span>5%</span>
                  <span>20%</span>
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-2">
                  <span>Max Open Positions</span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {maxOpenPositions}
                  </span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  step="1"
                  value={maxOpenPositions}
                  onChange={(e) =>
                    setMaxOpenPositions(Number(e.target.value))
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-tertiary)]">
                  <span>1</span>
                  <span>5</span>
                </div>
              </div>
            </div>
          )}

          {/* Step 5: Review */}
          {step === "review" && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Review Configuration</h3>

              <div className="rounded border border-[var(--border-primary)] divide-y divide-[var(--border-primary)]">
                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
                    Connector
                  </div>
                  <div className="text-sm font-medium">
                    {selectedType === "metaapi"
                      ? "MetaApi.cloud"
                      : "REST Bridge (Self-Hosted)"}
                  </div>
                </div>

                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
                    Connection
                  </div>
                  <div className="text-sm">
                    {selectedType === "metaapi"
                      ? `Account: ${metaApiAccountId.slice(0, 8)}...`
                      : restBridgeUrl}
                  </div>
                </div>

                <div className="p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
                    Risk Controls
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[var(--text-tertiary)]">
                        Daily Loss:
                      </span>{" "}
                      <span className="font-mono">{maxDailyLossPercent}%</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-tertiary)]">
                        Drawdown:
                      </span>{" "}
                      <span className="font-mono">{maxDrawdownPercent}%</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-tertiary)]">
                        Max Pos:
                      </span>{" "}
                      <span className="font-mono">{maxOpenPositions}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/30 text-xs text-[var(--accent-warning)]">
                This will deploy a live trading strategy that executes real trades
                with real money. Ensure your risk controls are appropriate.
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--border-primary)]">
          <button
            onClick={step === "choose" ? onCancel : () => {
              const idx = steps.findIndex((s) => s.key === step);
              if (idx > 0) setStep(steps[idx - 1].key);
            }}
            className="px-4 py-2 text-sm rounded border border-[var(--border-primary)] hover:bg-[var(--bg-secondary)]"
          >
            {step === "choose" ? "Cancel" : "Back"}
          </button>

          {step === "review" ? (
            <button
              onClick={handleComplete}
              className="px-4 py-2 text-sm font-medium rounded bg-[var(--accent-error)] text-white hover:opacity-90"
            >
              Deploy Live
            </button>
          ) : (
            <button
              onClick={() => {
                const idx = steps.findIndex((s) => s.key === step);
                if (idx < steps.length - 1) setStep(steps[idx + 1].key);
              }}
              disabled={
                (step === "choose" && !selectedType) ||
                (step === "credentials" && !canProceedFromCredentials()) ||
                (step === "test" && !testResult?.ok)
              }
              className="px-4 py-2 text-sm font-medium rounded bg-[var(--accent-primary)] text-white hover:opacity-90 disabled:opacity-50"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
