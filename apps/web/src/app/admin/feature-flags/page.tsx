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
  getFeatureFlags,
  createFeatureFlag,
  updateFeatureFlag,
  deleteFeatureFlag,
  FeatureFlag,
  FeatureFlagStatus,
  Plan,
} from "@/lib/admin-api";

export default function FeatureFlagsPage() {
  const { token, user, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingFlag, setEditingFlag] = useState<FeatureFlag | null>(null);

  // Form state
  const [formKey, setFormKey] = useState("");
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStatus, setFormStatus] = useState<FeatureFlagStatus>("disabled");
  const [formPercentage, setFormPercentage] = useState(50);
  const [formPlans, setFormPlans] = useState<Plan[]>([]);

  const isSuperAdmin = user?.role === "super_admin";

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadFlags = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      const data = await getFeatureFlags(token);
      setFlags(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load feature flags");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token || !isAdmin) return;
    loadFlags();
  }, [token, isAdmin]);

  const resetForm = () => {
    setFormKey("");
    setFormName("");
    setFormDescription("");
    setFormStatus("disabled");
    setFormPercentage(50);
    setFormPlans([]);
    setEditingFlag(null);
    setShowCreateForm(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await createFeatureFlag(token, {
        key: formKey,
        name: formName,
        description: formDescription || undefined,
        status: formStatus,
        percentage: formStatus === "percentage" ? formPercentage : undefined,
        enabledForPlans: formPlans.length > 0 ? formPlans : undefined,
      });
      setSuccess("Feature flag created successfully");
      resetForm();
      loadFlags();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create feature flag");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !isSuperAdmin || !editingFlag) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await updateFeatureFlag(token, editingFlag.id, {
        name: formName,
        description: formDescription || undefined,
        status: formStatus,
        percentage: formStatus === "percentage" ? formPercentage : undefined,
        enabledForPlans: formPlans,
      });
      setSuccess("Feature flag updated successfully");
      resetForm();
      loadFlags();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update feature flag");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (flagId: string) => {
    if (!token || !isSuperAdmin) return;
    if (!confirm("Are you sure you want to delete this feature flag?")) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await deleteFeatureFlag(token, flagId);
      setSuccess("Feature flag deleted");
      loadFlags();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete feature flag");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (flag: FeatureFlag) => {
    if (!token || !isSuperAdmin) return;
    setSaving(true);
    setError(null);
    try {
      const newStatus: FeatureFlagStatus = flag.status === "enabled" ? "disabled" : "enabled";
      await updateFeatureFlag(token, flag.id, { status: newStatus });
      loadFlags();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle flag");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (flag: FeatureFlag) => {
    setEditingFlag(flag);
    setFormKey(flag.key);
    setFormName(flag.name);
    setFormDescription(flag.description || "");
    setFormStatus(flag.status);
    setFormPercentage(flag.percentage || 50);
    setFormPlans(flag.enabledForPlans);
    setShowCreateForm(false);
  };

  const togglePlan = (plan: Plan) => {
    if (formPlans.includes(plan)) {
      setFormPlans(formPlans.filter((p) => p !== plan));
    } else {
      setFormPlans([...formPlans, plan]);
    }
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  const allPlans: Plan[] = ["free", "starter", "pro", "enterprise"];

  return (
    <AppLayout>
      <PageHeader
        title="Feature Flags"
        description="Manage feature rollouts and A/B testing"
        action={
          isSuperAdmin && !showCreateForm && !editingFlag ? (
            <Button variant="primary" onClick={() => setShowCreateForm(true)}>
              Create Flag
            </Button>
          ) : undefined
        }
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

      {/* Create/Edit Form */}
      {(showCreateForm || editingFlag) && isSuperAdmin && (
        <Card padding="lg" className="mb-6">
          <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
            {editingFlag ? "Edit Feature Flag" : "Create Feature Flag"}
          </h2>
          <form onSubmit={editingFlag ? handleUpdate : handleCreate} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  Key *
                </label>
                <input
                  type="text"
                  value={formKey}
                  onChange={(e) => setFormKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
                  placeholder="my_feature_flag"
                  disabled={!!editingFlag}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] disabled:opacity-50"
                />
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  Lowercase letters, numbers, and underscores only
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  Name *
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="My Feature Flag"
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                Description
              </label>
              <textarea
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="What does this feature flag control?"
                rows={2}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                  Status
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as FeatureFlagStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                >
                  <option value="disabled">Disabled</option>
                  <option value="enabled">Enabled (Global)</option>
                  <option value="percentage">Percentage Rollout</option>
                </select>
              </div>

              {formStatus === "percentage" && (
                <div>
                  <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                    Rollout Percentage: {formPercentage}%
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={formPercentage}
                    onChange={(e) => setFormPercentage(Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
                Enable for Plans
              </label>
              <div className="flex flex-wrap gap-2">
                {allPlans.map((plan) => (
                  <button
                    key={plan}
                    type="button"
                    onClick={() => togglePlan(plan)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      formPlans.includes(plan)
                        ? "bg-[var(--accent-primary)] text-white"
                        : "bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]"
                    }`}
                  >
                    {plan}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                Leave empty for no plan-specific targeting
              </p>
            </div>

            <div className="flex gap-3 pt-2">
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Saving..." : editingFlag ? "Update Flag" : "Create Flag"}
              </Button>
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Flags List */}
      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : flags.length === 0 ? (
        <Card padding="lg" className="text-center">
          <div className="py-8">
            <svg
              className="w-12 h-12 mx-auto text-[var(--text-tertiary)] mb-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9"
              />
            </svg>
            <p className="text-[var(--text-secondary)]">No feature flags yet</p>
            {isSuperAdmin && (
              <Button
                variant="primary"
                className="mt-4"
                onClick={() => setShowCreateForm(true)}
              >
                Create Your First Flag
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {flags.map((flag) => (
            <Card key={flag.id} padding="md" hover>
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3">
                    <code className="px-2 py-1 rounded bg-[var(--bg-secondary)] text-sm font-mono text-[var(--text-primary)]">
                      {flag.key}
                    </code>
                    <Badge
                      variant={
                        flag.status === "enabled"
                          ? "success"
                          : flag.status === "percentage"
                          ? "warning"
                          : "default"
                      }
                    >
                      {flag.status === "percentage"
                        ? `${flag.percentage}% rollout`
                        : flag.status}
                    </Badge>
                  </div>
                  <h3 className="font-medium text-[var(--text-primary)] mt-2">
                    {flag.name}
                  </h3>
                  {flag.description && (
                    <p className="text-sm text-[var(--text-secondary)] mt-1">
                      {flag.description}
                    </p>
                  )}
                  {flag.enabledForPlans.length > 0 && (
                    <div className="flex gap-2 mt-2">
                      <span className="text-xs text-[var(--text-tertiary)]">Plans:</span>
                      {flag.enabledForPlans.map((plan) => (
                        <Badge key={plan} variant="default" className="text-xs">
                          {plan}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                {isSuperAdmin && (
                  <div className="flex items-center gap-2">
                    {/* Quick Toggle */}
                    <button
                      onClick={() => handleQuickToggle(flag)}
                      disabled={saving || flag.status === "percentage"}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${
                        flag.status === "enabled"
                          ? "bg-[var(--accent-success)]"
                          : "bg-[var(--border-primary)]"
                      }`}
                      title={flag.status === "percentage" ? "Cannot quick toggle percentage rollouts" : "Toggle flag"}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          flag.status === "enabled" ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => startEdit(flag)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDelete(flag.id)}
                      className="text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10"
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {!isSuperAdmin && (
        <p className="text-sm text-[var(--text-tertiary)] italic mt-6">
          Only super admins can create, edit, or delete feature flags.
        </p>
      )}
    </AppLayout>
  );
}
