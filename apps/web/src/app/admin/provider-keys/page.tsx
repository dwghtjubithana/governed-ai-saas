"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  getProviderKeys,
  setProviderKey,
  deleteProviderKey,
  toggleProvider,
  getLoadBalancerWeights,
  toggleLoadBalancing,
  updateLoadBalancerWeights,
  ProviderKeyStatus,
  LoadBalancerWeights,
} from "@/lib/admin-api";

const PROVIDER_INFO: Record<string, { name: string; color: string; description: string }> = {
  anthropic: {
    name: "Anthropic (Claude)",
    color: "bg-orange-500",
    description: "Claude models - primary provider for code generation and analysis",
  },
  openai: {
    name: "OpenAI (GPT)",
    color: "bg-green-500",
    description: "GPT-4o models - secondary provider for diverse AI tasks",
  },
  gemini: {
    name: "Google (Gemini)",
    color: "bg-blue-500",
    description: "Gemini models - tertiary provider for additional capacity",
  },
};

export default function AdminProviderKeysPage() {
  const { token, isAdmin, isSuperAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [providers, setProviders] = useState<ProviderKeyStatus[]>([]);
  const [lbWeights, setLbWeights] = useState<LoadBalancerWeights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Set key modal
  const [settingKey, setSettingKey] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [saving, setSaving] = useState(false);

  // Toggling state
  const [toggling, setToggling] = useState<string | null>(null);
  const [togglingLB, setTogglingLB] = useState(false);

  // Weight editing
  const [editingWeights, setEditingWeights] = useState(false);
  const [weightInputs, setWeightInputs] = useState({ anthropic: 34, openai: 33, gemini: 33 });
  const [savingWeights, setSavingWeights] = useState(false);

  const fetchData = useCallback(async () => {
    if (!token) return;
    try {
      const [providerData, weightsData] = await Promise.all([
        getProviderKeys(token),
        getLoadBalancerWeights(token),
      ]);
      setProviders(providerData);
      setLbWeights(weightsData);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load provider data");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
    if (token) {
      fetchData();
      // Auto-refresh every 30s
      const interval = setInterval(fetchData, 30000);
      return () => clearInterval(interval);
    }
  }, [token, authLoading, isAdmin, router, fetchData]);

  const handleSetKey = async () => {
    if (!token || !settingKey || !keyInput.trim()) return;
    setSaving(true);
    try {
      await setProviderKey(token, settingKey, keyInput.trim());
      setSettingKey(null);
      setKeyInput("");
      await fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to set key");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteKey = async (provider: string) => {
    if (!token) return;
    if (!confirm(`Remove the stored API key for ${PROVIDER_INFO[provider]?.name || provider}? The provider will fall back to environment variables if configured.`)) return;
    try {
      await deleteProviderKey(token, provider);
      await fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete key");
    }
  };

  const handleToggle = async (provider: string, enabled: boolean) => {
    if (!token) return;
    setToggling(provider);
    try {
      await toggleProvider(token, provider, enabled);
      await fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to toggle provider");
    } finally {
      setToggling(null);
    }
  };

  const handleToggleLB = async () => {
    if (!token || !lbWeights) return;
    setTogglingLB(true);
    try {
      await toggleLoadBalancing(token, !lbWeights.enabled);
      await fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to toggle load balancing");
    } finally {
      setTogglingLB(false);
    }
  };

  const handleStartEditWeights = () => {
    if (!lbWeights) return;
    const bw = lbWeights.baseWeights;
    setWeightInputs({
      anthropic: bw.find((w) => w.provider === "anthropic")?.weight ?? 34,
      openai: bw.find((w) => w.provider === "openai")?.weight ?? 33,
      gemini: bw.find((w) => w.provider === "gemini")?.weight ?? 33,
    });
    setEditingWeights(true);
  };

  const handleSaveWeights = async () => {
    if (!token) return;
    setSavingWeights(true);
    try {
      await updateLoadBalancerWeights(token, weightInputs);
      setEditingWeights(false);
      await fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update weights");
    } finally {
      setSavingWeights(false);
    }
  };

  const getStatusBadge = (p: ProviderKeyStatus) => {
    if (!p.isConfigured && !p.hasEnvKey) {
      return <Badge variant="error">No Key</Badge>;
    }
    if (!p.enabled) {
      return <Badge variant="warning">Disabled</Badge>;
    }
    return <Badge variant="success">Enabled</Badge>;
  };

  const getKeySource = (p: ProviderKeyStatus) => {
    if (p.isConfigured) return "DB key configured (encrypted)";
    if (p.hasEnvKey) return "Environment variable active";
    return "No key configured";
  };

  const getEffectiveWeight = (provider: string): number => {
    if (!lbWeights) return 0;
    const ew = lbWeights.effectiveWeights.find((w) => w.provider === provider);
    return ew ? Math.round(ew.weight) : 0;
  };

  const getBaseWeight = (provider: string): number => {
    if (!lbWeights) return 0;
    const bw = lbWeights.baseWeights.find((w) => w.provider === provider);
    return bw ? Math.round(bw.weight) : 0;
  };

  const getHealthScore = (provider: string): number => {
    if (!lbWeights) return 1;
    const a = lbWeights.availability.find((av) => av.provider === provider);
    return a ? a.healthScore : 1;
  };

  const getConsecutiveErrors = (provider: string): number => {
    if (!lbWeights) return 0;
    const s = lbWeights.usageStats.find((u) => u.provider === provider);
    return s ? s.consecutiveErrors : 0;
  };

  if (authLoading || loading) {
    return (
      <AppLayout>
        <PageHeader
          title="Provider Keys & Load Distribution"
          description="Manage LLM provider API keys and view load distribution"
        />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <PageHeader
        title="Provider Keys & Load Distribution"
        description="Manage LLM provider API keys and monitor dynamic load balancing"
      />

      {error && (
        <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-300 text-sm">
          {error}
          <button onClick={() => setError(null)} className="ml-2 underline">Dismiss</button>
        </div>
      )}

      {/* Provider Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {["anthropic", "openai", "gemini"].map((providerName) => {
          const p = providers.find((pr) => pr.provider === providerName);
          const info = PROVIDER_INFO[providerName];
          if (!p || !info) return null;

          const effectiveWeight = getEffectiveWeight(providerName);
          const baseWeight = getBaseWeight(providerName);
          const healthScore = getHealthScore(providerName);
          const errors = getConsecutiveErrors(providerName);

          return (
            <Card key={providerName} className="p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-3 h-3 rounded-full ${info.color}`} />
                  <h3 className="font-semibold text-gray-900 dark:text-white">
                    {info.name}
                  </h3>
                </div>
                {getStatusBadge(p)}
              </div>

              {/* Description */}
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                {info.description}
              </p>

              {/* Key Status */}
              <div className="mb-4 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">
                  Key Source
                </div>
                <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {getKeySource(p)}
                </div>
              </div>

              {/* Weight Distribution */}
              {lbWeights?.enabled && (
                <div className="mb-4">
                  <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                    <span>Weight: {effectiveWeight}%</span>
                    <span className="text-gray-400">base: {baseWeight}%</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2.5">
                    <div
                      className={`h-2.5 rounded-full transition-all duration-500 ${info.color}`}
                      style={{ width: `${Math.min(100, effectiveWeight)}%` }}
                    />
                  </div>
                  {healthScore < 1 && (
                    <div className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                      Health: {Math.round(healthScore * 100)}% ({errors} consecutive error{errors !== 1 ? "s" : ""})
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                {/* Toggle */}
                <Button
                  size="sm"
                  variant={p.enabled ? "secondary" : "primary"}
                  onClick={() => handleToggle(providerName, !p.enabled)}
                  disabled={toggling === providerName || !isSuperAdmin}
                >
                  {toggling === providerName ? "..." : p.enabled ? "Disable" : "Enable"}
                </Button>

                {/* Set Key */}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => { setSettingKey(providerName); setKeyInput(""); }}
                  disabled={!isSuperAdmin}
                >
                  Set Key
                </Button>

                {/* Remove Key */}
                {p.isConfigured && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleDeleteKey(providerName)}
                    disabled={!isSuperAdmin}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Load Distribution Overview */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <h3 className="font-semibold text-gray-900 dark:text-white">
              Load Distribution
            </h3>
            <Badge variant={lbWeights?.enabled ? "success" : "warning"}>
              {lbWeights?.enabled ? "Active" : "Disabled"}
            </Badge>
          </div>
          {isSuperAdmin && (
            <Button
              size="sm"
              variant={lbWeights?.enabled ? "secondary" : "primary"}
              onClick={handleToggleLB}
              disabled={togglingLB}
            >
              {togglingLB ? "..." : lbWeights?.enabled ? "Disable" : "Enable"}
            </Button>
          )}
        </div>

        {!lbWeights?.enabled && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
            Load balancing is disabled. Enable it to dynamically distribute requests across providers based on health and availability.
          </p>
        )}

        {lbWeights?.enabled && (
          <div className="space-y-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Weights are dynamically adjusted based on provider health. When a provider encounters errors, its weight is redistributed to healthy providers.
            </p>

            {/* Weight comparison table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 dark:text-gray-400 border-b dark:border-gray-700">
                    <th className="pb-2">Provider</th>
                    <th className="pb-2">Base</th>
                    <th className="pb-2">Effective</th>
                    <th className="pb-2">Health</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {["anthropic", "openai", "gemini"].map((pName) => {
                    const info = PROVIDER_INFO[pName];
                    const avail = lbWeights.availability.find((a) => a.provider === pName);
                    const isEnabled = lbWeights.enabledProviders.includes(pName);
                    return (
                      <tr key={pName} className="border-b dark:border-gray-800">
                        <td className="py-2 flex items-center gap-2">
                          <div className={`w-2 h-2 rounded-full ${info?.color}`} />
                          {info?.name || pName}
                        </td>
                        <td className="py-2">{getBaseWeight(pName)}%</td>
                        <td className="py-2 font-medium">{getEffectiveWeight(pName)}%</td>
                        <td className="py-2">
                          {avail ? `${Math.round(avail.healthScore * 100)}%` : "N/A"}
                        </td>
                        <td className="py-2">
                          {!isEnabled ? (
                            <Badge variant="error">No Key</Badge>
                          ) : avail?.available ? (
                            <Badge variant="success">OK</Badge>
                          ) : (
                            <Badge variant="error">Down</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Visual weight bars */}
            <div className="mt-4">
              <div className="text-xs text-gray-500 dark:text-gray-400 mb-2">Effective Distribution</div>
              <div className="flex h-6 rounded-lg overflow-hidden">
                {["anthropic", "openai", "gemini"].map((pName) => {
                  const ew = getEffectiveWeight(pName);
                  const totalEffective = ["anthropic", "openai", "gemini"].reduce(
                    (sum, p) => sum + getEffectiveWeight(p), 0
                  );
                  const pct = totalEffective > 0 ? (ew / totalEffective) * 100 : 0;
                  if (pct <= 0) return null;
                  const info = PROVIDER_INFO[pName];
                  return (
                    <div
                      key={pName}
                      className={`${info?.color} flex items-center justify-center text-white text-xs font-medium transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                      title={`${info?.name}: ${Math.round(pct)}%`}
                    >
                      {pct > 15 ? `${Math.round(pct)}%` : ""}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Base Weight Editing */}
            {isSuperAdmin && (
              <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
                {!editingWeights ? (
                  <Button size="sm" variant="secondary" onClick={handleStartEditWeights}>
                    Edit Base Weights
                  </Button>
                ) : (
                  <div className="space-y-3">
                    <div className="text-sm font-medium text-gray-700 dark:text-gray-300">
                      Set Base Weights (%)
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {(["anthropic", "openai", "gemini"] as const).map((p) => (
                        <div key={p}>
                          <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">
                            {PROVIDER_INFO[p]?.name.split(" ")[0]}
                          </label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={weightInputs[p]}
                            onChange={(e) =>
                              setWeightInputs((prev) => ({
                                ...prev,
                                [p]: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)),
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      Total: {weightInputs.anthropic + weightInputs.openai + weightInputs.gemini}%
                      {weightInputs.anthropic + weightInputs.openai + weightInputs.gemini === 0 && (
                        <span className="text-red-500 ml-2">At least one must be &gt; 0</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={handleSaveWeights}
                        disabled={savingWeights || (weightInputs.anthropic + weightInputs.openai + weightInputs.gemini === 0)}
                      >
                        {savingWeights ? "Saving..." : "Save Weights"}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditingWeights(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Set Key Modal */}
      <Modal
        isOpen={!!settingKey}
        title={`Set API Key - ${PROVIDER_INFO[settingKey || ""]?.name || settingKey}`}
        onClose={() => { setSettingKey(null); setKeyInput(""); }}
      >
          <div className="space-y-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Enter the API key for {PROVIDER_INFO[settingKey || ""]?.name || settingKey}.
              The key will be encrypted with AES-256-GCM before storage.
            </p>
            <Input
              type="password"
              placeholder="sk-... or AIza..."
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => { setSettingKey(null); setKeyInput(""); }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSetKey}
                disabled={!keyInput.trim() || saving}
              >
                {saving ? "Saving..." : "Save Key"}
              </Button>
            </div>
          </div>
        </Modal>
    </AppLayout>
  );
}
