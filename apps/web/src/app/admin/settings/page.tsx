"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  getSystemSettings,
  updateSystemSettings,
  enableMaintenanceMode,
  disableMaintenanceMode,
  getProviderKeys,
  setProviderKey,
  deleteProviderKey,
  toggleProvider,
  SystemSettings,
  ProviderKeyStatus,
} from "@/lib/admin-api";

export default function SystemSettingsPage() {
  const { token, user, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Maintenance mode form
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [maintenanceEndTime, setMaintenanceEndTime] = useState("");
  const [showMaintenanceForm, setShowMaintenanceForm] = useState(false);

  // Provider keys
  const [providerKeys, setProviderKeys] = useState<ProviderKeyStatus[]>([]);
  const [editingProvider, setEditingProvider] = useState<string | null>(null);
  const [newApiKey, setNewApiKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);

  const isSuperAdmin = user?.role === "super_admin";

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  useEffect(() => {
    if (!token || !isAdmin) return;

    const load = async () => {
      setError(null);
      setLoading(true);
      try {
        const [data, keys] = await Promise.all([
          getSystemSettings(token),
          getProviderKeys(token),
        ]);
        setSettings(data);
        setProviderKeys(keys);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load settings");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token, isAdmin]);

  const handleToggleRegistrations = async () => {
    if (!token || !settings || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateSystemSettings(token, {
        allowNewRegistrations: !settings.allowNewRegistrations,
      });
      setSettings(updated);
      setSuccess("Registration settings updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOrganizations = async () => {
    if (!token || !settings || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateSystemSettings(token, {
        allowNewOrganizations: !settings.allowNewOrganizations,
      });
      setSettings(updated);
      setSuccess("Organization settings updated");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update");
    } finally {
      setSaving(false);
    }
  };

  const handleEnableMaintenanceMode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await enableMaintenanceMode(
        token,
        maintenanceMessage || undefined,
        maintenanceEndTime || undefined
      );
      setSettings(updated);
      setSuccess("Maintenance mode enabled");
      setShowMaintenanceForm(false);
      setMaintenanceMessage("");
      setMaintenanceEndTime("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable maintenance mode");
    } finally {
      setSaving(false);
    }
  };

  const handleDisableMaintenanceMode = async () => {
    if (!token || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await disableMaintenanceMode(token);
      setSettings(updated);
      setSuccess("Maintenance mode disabled");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disable maintenance mode");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProviderKey = async (provider: string) => {
    if (!token || !isSuperAdmin || !newApiKey.trim()) return;
    setSavingKey(true);
    setError(null);
    setSuccess(null);
    try {
      await setProviderKey(token, provider, newApiKey.trim());
      setProviderKeys((prev) =>
        prev.map((p) => (p.provider === provider ? { ...p, isConfigured: true } : p))
      );
      setEditingProvider(null);
      setNewApiKey("");
      setSuccess(`${provider} API key updated successfully`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save API key");
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteProviderKey = async (provider: string) => {
    if (!token || !isSuperAdmin) return;
    if (!confirm(`Remove the ${provider} API key? The provider will fall back to environment variables.`)) return;
    setSavingKey(true);
    setError(null);
    try {
      await deleteProviderKey(token, provider);
      setProviderKeys((prev) =>
        prev.map((p) => (p.provider === provider ? { ...p, isConfigured: false } : p))
      );
      setSuccess(`${provider} API key removed`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove API key");
    } finally {
      setSavingKey(false);
    }
  };

  const handleToggleProvider = async (provider: string, enabled: boolean) => {
    if (!token || !isSuperAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await toggleProvider(token, provider, enabled);
      setProviderKeys((prev) =>
        prev.map((p) => (p.provider === provider ? { ...p, enabled } : p))
      );
      setSuccess(`${provider} ${enabled ? "enabled" : "disabled"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle provider");
    }
  };

  const providerLabels: Record<string, { name: string; color: string }> = {
    anthropic: { name: "Anthropic (Claude)", color: "var(--accent-warning)" },
    openai: { name: "OpenAI (GPT)", color: "var(--accent-success)" },
    gemini: { name: "Google (Gemini)", color: "var(--accent-primary)" },
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="System Settings"
        description="Configure system-wide settings and maintenance mode"
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {success && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-success)]/10 border border-[var(--accent-success)]/20">
          <p className="text-sm text-[var(--accent-success)]">{success}</p>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : settings ? (
        <div className="space-y-6">
          {/* Maintenance Mode */}
          <Card padding="lg">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  Maintenance Mode
                </h2>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  When enabled, users will see a maintenance message and cannot access the system.
                </p>
              </div>
              <Badge variant={settings.maintenanceMode ? "error" : "success"}>
                {settings.maintenanceMode ? "Active" : "Inactive"}
              </Badge>
            </div>

            {settings.maintenanceMode ? (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
                  <p className="text-sm font-medium text-[var(--accent-error)]">
                    Maintenance mode is currently active
                  </p>
                  {settings.maintenanceMessage && (
                    <p className="text-sm text-[var(--text-secondary)] mt-2">
                      Message: {settings.maintenanceMessage}
                    </p>
                  )}
                  {settings.maintenanceEndTime && (
                    <p className="text-sm text-[var(--text-secondary)] mt-1">
                      Expected end: {new Date(settings.maintenanceEndTime).toLocaleString()}
                    </p>
                  )}
                </div>
                {isSuperAdmin && (
                  <Button
                    variant="primary"
                    onClick={handleDisableMaintenanceMode}
                    disabled={saving}
                  >
                    {saving ? "Disabling..." : "Disable Maintenance Mode"}
                  </Button>
                )}
              </div>
            ) : showMaintenanceForm ? (
              <form onSubmit={handleEnableMaintenanceMode} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Maintenance Message (optional)
                  </label>
                  <textarea
                    value={maintenanceMessage}
                    onChange={(e) => setMaintenanceMessage(e.target.value)}
                    placeholder="System is under maintenance. Please try again later."
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                    rows={3}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Expected End Time (optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={maintenanceEndTime}
                    onChange={(e) => setMaintenanceEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>
                <div className="flex gap-3">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={saving}
                    className="bg-[var(--accent-error)] hover:bg-[var(--accent-error)]/90"
                  >
                    {saving ? "Enabling..." : "Enable Maintenance Mode"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setShowMaintenanceForm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              isSuperAdmin && (
                <Button
                  variant="secondary"
                  onClick={() => setShowMaintenanceForm(true)}
                >
                  Enable Maintenance Mode
                </Button>
              )
            )}

            {!isSuperAdmin && (
              <p className="text-sm text-[var(--text-tertiary)] italic">
                Only super admins can modify maintenance mode settings.
              </p>
            )}
          </Card>

          {/* Registration Settings */}
          <Card padding="lg">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-6">
              Registration Settings
            </h2>

            <div className="space-y-6">
              {/* Allow New Registrations */}
              <div className="flex items-center justify-between p-4 rounded-lg bg-[var(--bg-secondary)]">
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    Allow New User Registrations
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] mt-1">
                    When disabled, new users cannot create accounts.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={settings.allowNewRegistrations ? "success" : "warning"}>
                    {settings.allowNewRegistrations ? "Enabled" : "Disabled"}
                  </Badge>
                  {isSuperAdmin && (
                    <button
                      onClick={handleToggleRegistrations}
                      disabled={saving}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settings.allowNewRegistrations
                          ? "bg-[var(--accent-success)]"
                          : "bg-[var(--border-primary)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settings.allowNewRegistrations ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  )}
                </div>
              </div>

              {/* Allow New Organizations */}
              <div className="flex items-center justify-between p-4 rounded-lg bg-[var(--bg-secondary)]">
                <div>
                  <p className="font-medium text-[var(--text-primary)]">
                    Allow New Organization Creation
                  </p>
                  <p className="text-sm text-[var(--text-secondary)] mt-1">
                    When disabled, users cannot create new organizations.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={settings.allowNewOrganizations ? "success" : "warning"}>
                    {settings.allowNewOrganizations ? "Enabled" : "Disabled"}
                  </Badge>
                  {isSuperAdmin && (
                    <button
                      onClick={handleToggleOrganizations}
                      disabled={saving}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        settings.allowNewOrganizations
                          ? "bg-[var(--accent-success)]"
                          : "bg-[var(--border-primary)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          settings.allowNewOrganizations ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!isSuperAdmin && (
              <p className="text-sm text-[var(--text-tertiary)] italic mt-4">
                Only super admins can modify registration settings.
              </p>
            )}
          </Card>

          {/* LLM Provider Keys */}
          <Card className="p-6">
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-1">
              LLM Provider Keys
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              Manage API keys for LLM providers. Environment variables take priority over stored keys.
            </p>

            <div className="space-y-3">
              {providerKeys.map((pk) => {
                const label = providerLabels[pk.provider] || { name: pk.provider, color: "var(--text-secondary)" };
                const isEditing = editingProvider === pk.provider;

                return (
                  <div
                    key={pk.provider}
                    className={`p-4 rounded-lg border ${
                      pk.enabled && !pk.isConfigured && !pk.hasEnvKey
                        ? "bg-[var(--bg-secondary)] border-amber-500/50"
                        : "bg-[var(--bg-secondary)] border-[var(--border-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-3 h-3 rounded-full"
                          style={{
                            backgroundColor: pk.enabled
                              ? (pk.isConfigured || pk.hasEnvKey ? label.color : "#f59e0b")
                              : "var(--text-tertiary)",
                            opacity: pk.enabled ? 1 : 0.3,
                          }}
                        />
                        <div>
                          <span className={`font-medium ${pk.enabled ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"}`}>
                            {label.name}
                          </span>
                          <div className="flex items-center gap-2 mt-0.5">
                            {pk.hasEnvKey && (
                              <Badge variant="default">ENV</Badge>
                            )}
                            {pk.isConfigured && (
                              <Badge variant="success">DB Key Set</Badge>
                            )}
                            {pk.enabled ? (
                              <Badge variant="success">Enabled</Badge>
                            ) : (
                              <Badge variant="default">Disabled</Badge>
                            )}
                            {!pk.hasEnvKey && !pk.isConfigured && pk.enabled && (
                              <Badge variant="error">No Key</Badge>
                            )}
                          </div>
                        </div>
                      </div>

                      {isSuperAdmin && (
                        <div className="flex items-center gap-2">
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pk.enabled}
                              onChange={() => handleToggleProvider(pk.provider, !pk.enabled)}
                              className="sr-only peer"
                            />
                            <div className="w-9 h-5 bg-gray-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-green-500"></div>
                          </label>
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="password"
                                value={newApiKey}
                                onChange={(e) => setNewApiKey(e.target.value)}
                                placeholder="Paste API key..."
                                className="px-3 py-1.5 text-sm rounded-md border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] w-48"
                              />
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => handleSaveProviderKey(pk.provider)}
                                loading={savingKey}
                                disabled={!newApiKey.trim()}
                              >
                                Save
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setEditingProvider(null); setNewApiKey(""); }}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setEditingProvider(pk.provider); setNewApiKey(""); }}
                              >
                                {pk.isConfigured ? "Update" : "Set Key"}
                              </Button>
                              {pk.isConfigured && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteProviderKey(pk.provider)}
                                  disabled={savingKey}
                                >
                                  Remove
                                </Button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Warning when enabled but no key */}
                    {pk.enabled && !pk.isConfigured && !pk.hasEnvKey && (
                      <div className="mt-3 flex items-start gap-2 p-2 rounded bg-amber-500/10 text-amber-600 text-xs">
                        <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <span>
                          This provider is enabled but has no API key configured. It will fail when called and the system will attempt to use fallback providers.
                          {isSuperAdmin && " Set a key above or disable this provider."}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {!isSuperAdmin && (
              <p className="text-sm text-[var(--text-tertiary)] italic mt-4">
                Only super admins can manage provider keys.
              </p>
            )}
          </Card>
        </div>
      ) : null}
    </AppLayout>
  );
}
