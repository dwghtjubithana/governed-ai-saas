"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  createTradingBrokerProfile,
  deleteTradingBrokerProfile,
  LaneProfile,
  LaneProfileVersion,
  listOrganizations,
  listTradingBrokerProfileVersions,
  listTradingBrokerProfiles,
  rollbackTradingBrokerProfileVersion,
  toggleTradingBrokerProfile,
  updateTradingBrokerProfile,
} from "@/lib/admin-api";

// ─── Field helpers ───────────────────────────────────────────────────────────

interface TradingFields {
  symbol: string;
  spreadPips: string;
  minLot: string;
  maxLot: string;
  lotStep: string;
  maxSpreadPips: string;
  maxSlippagePips: string;
}

const DEFAULT_FIELDS: TradingFields = {
  symbol: "EURUSD",
  spreadPips: "1.2",
  minLot: "0.01",
  maxLot: "10",
  lotStep: "0.01",
  maxSpreadPips: "2",
  maxSlippagePips: "1",
};

function fieldsToProfile(fields: TradingFields): Record<string, unknown> {
  return {
    brokerProfile: {
      symbol: fields.symbol,
      spreadPips: Number(fields.spreadPips),
      minLot: Number(fields.minLot),
      maxLot: Number(fields.maxLot),
      lotStep: Number(fields.lotStep),
    },
    riskPolicy: {
      maxSpreadPips: Number(fields.maxSpreadPips),
      maxSlippagePips: Number(fields.maxSlippagePips),
    },
  };
}

function profileToFields(profile: Record<string, unknown>): TradingFields {
  const broker = (profile.brokerProfile ?? {}) as Record<string, unknown>;
  const risk = (profile.riskPolicy ?? {}) as Record<string, unknown>;
  return {
    symbol: String(broker.symbol ?? "EURUSD"),
    spreadPips: String(broker.spreadPips ?? "1.2"),
    minLot: String(broker.minLot ?? "0.01"),
    maxLot: String(broker.maxLot ?? "10"),
    lotStep: String(broker.lotStep ?? "0.01"),
    maxSpreadPips: String(risk.maxSpreadPips ?? "2"),
    maxSlippagePips: String(risk.maxSlippagePips ?? "1"),
  };
}

function validateFields(fields: TradingFields): string[] {
  const errors: string[] = [];
  if (!fields.symbol.trim()) errors.push("Symbol is required.");
  const spreadPips = Number(fields.spreadPips);
  const minLot = Number(fields.minLot);
  const maxLot = Number(fields.maxLot);
  const lotStep = Number(fields.lotStep);
  const maxSpreadPips = Number(fields.maxSpreadPips);
  const maxSlippagePips = Number(fields.maxSlippagePips);

  if (!Number.isFinite(spreadPips) || spreadPips < 0) errors.push("Spread Pips must be >= 0.");
  if (!Number.isFinite(minLot) || minLot <= 0) errors.push("Min Lot must be > 0.");
  if (!Number.isFinite(maxLot) || maxLot <= 0) errors.push("Max Lot must be > 0.");
  if (Number.isFinite(minLot) && Number.isFinite(maxLot) && minLot > maxLot)
    errors.push("Min Lot must be <= Max Lot.");
  if (!Number.isFinite(lotStep) || lotStep <= 0) errors.push("Lot Step must be > 0.");
  if (!Number.isFinite(maxSpreadPips) || maxSpreadPips <= 0) errors.push("Max Spread Pips must be > 0.");
  if (!Number.isFinite(maxSlippagePips) || maxSlippagePips < 0) errors.push("Max Slippage Pips must be >= 0.");

  return errors;
}

// ─── Diff helpers ────────────────────────────────────────────────────────────

type DiffEntry = { path: string; from: string; to: string };

function stringifyValue(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (typeof value === "string") return `"${value}"`;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try { return JSON.stringify(value); } catch { return String(value); }
}

function collectJsonDiff(fromValue: unknown, toValue: unknown, basePath = ""): DiffEntry[] {
  const diffs: DiffEntry[] = [];
  const isFromObj = typeof fromValue === "object" && fromValue !== null && !Array.isArray(fromValue);
  const isToObj = typeof toValue === "object" && toValue !== null && !Array.isArray(toValue);
  if (isFromObj && isToObj) {
    const fromObj = fromValue as Record<string, unknown>;
    const toObj = toValue as Record<string, unknown>;
    const keys = Array.from(new Set([...Object.keys(fromObj), ...Object.keys(toObj)])).sort();
    for (const key of keys) {
      diffs.push(...collectJsonDiff(fromObj[key], toObj[key], basePath ? `${basePath}.${key}` : key));
    }
    return diffs;
  }
  const f = stringifyValue(fromValue);
  const t = stringifyValue(toValue);
  if (f !== t) diffs.push({ path: basePath || "root", from: f, to: t });
  return diffs;
}

function summarizeDiff(profile: LaneProfile, version: LaneProfileVersion): string[] {
  const snapshot = version.snapshot || {};
  const lines: string[] = [];
  if (snapshot.name !== undefined && String(snapshot.name) !== profile.name)
    lines.push(`name: "${String(snapshot.name)}" → "${profile.name}"`);
  if (snapshot.description !== undefined && String(snapshot.description ?? "") !== String(profile.description ?? ""))
    lines.push("description changed");
  if (snapshot.isDefault !== undefined && Boolean(snapshot.isDefault) !== profile.isDefault)
    lines.push(`isDefault: ${Boolean(snapshot.isDefault)} → ${profile.isDefault}`);
  if (snapshot.isActive !== undefined && Boolean(snapshot.isActive) !== profile.isActive)
    lines.push(`isActive: ${Boolean(snapshot.isActive)} → ${profile.isActive}`);
  if (JSON.stringify(snapshot.profile ?? {}) !== JSON.stringify(profile.profile ?? {}))
    lines.push("profile settings changed");
  return lines;
}

// ─── Field Form Component ────────────────────────────────────────────────────

function TradingFieldsForm({
  fields,
  onChange,
  errors,
}: {
  fields: TradingFields;
  onChange: (fields: TradingFields) => void;
  errors: string[];
}) {
  const update = (key: keyof TradingFields, value: string) =>
    onChange({ ...fields, [key]: value });

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Broker Profile
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Input label="Symbol" value={fields.symbol} onChange={(e) => update("symbol", e.target.value)} />
          <Input label="Spread (Pips)" type="number" min={0} step={0.1} value={fields.spreadPips} onChange={(e) => update("spreadPips", e.target.value)} />
          <Input label="Min Lot" type="number" min={0} step={0.01} value={fields.minLot} onChange={(e) => update("minLot", e.target.value)} />
          <Input label="Max Lot" type="number" min={0} step={0.01} value={fields.maxLot} onChange={(e) => update("maxLot", e.target.value)} />
          <Input label="Lot Step" type="number" min={0} step={0.01} value={fields.lotStep} onChange={(e) => update("lotStep", e.target.value)} />
        </div>
      </div>
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Risk Policy
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input label="Max Spread (Pips)" type="number" min={0} step={0.1} value={fields.maxSpreadPips} onChange={(e) => update("maxSpreadPips", e.target.value)} />
          <Input label="Max Slippage (Pips)" type="number" min={0} step={0.1} value={fields.maxSlippagePips} onChange={(e) => update("maxSlippagePips", e.target.value)} />
        </div>
      </div>
      {errors.length > 0 && (
        <div className="text-xs text-[var(--accent-error)] space-y-1">
          {errors.map((msg) => <div key={msg}>• {msg}</div>)}
        </div>
      )}
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function TradingProfilesPage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<LaneProfile[]>([]);
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string }>>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [createFields, setCreateFields] = useState<TradingFields>(DEFAULT_FIELDS);
  const [createErrors, setCreateErrors] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editIsDefault, setEditIsDefault] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editFields, setEditFields] = useState<TradingFields>(DEFAULT_FIELDS);
  const [editErrors, setEditErrors] = useState<string[]>([]);

  const [versionsByProfile, setVersionsByProfile] = useState<Record<string, LaneProfileVersion[]>>({});
  const [selectedVersionByProfile, setSelectedVersionByProfile] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!authLoading && !isAdmin) router.push("/dashboard");
  }, [authLoading, isAdmin, router]);

  const loadOrganizations = useCallback(async () => {
    if (!token) return;
    const res = await listOrganizations(token, { page: 1, limit: 100 });
    const orgs = res.organizations.map((o) => ({ id: o.id, name: o.name }));
    setOrganizations(orgs);
    if (!organizationId && orgs.length > 0) setOrganizationId(orgs[0].id);
  }, [token, organizationId]);

  const loadProfiles = useCallback(async () => {
    if (!token || !organizationId) return;
    setError(null);
    const data = await listTradingBrokerProfiles(token, organizationId);
    setProfiles(data);
  }, [token, organizationId]);

  useEffect(() => {
    if (token && isAdmin) {
      setLoading(true);
      loadOrganizations()
        .catch((e) => setError(e instanceof Error ? e.message : "Failed to load organizations"))
        .finally(() => setLoading(false));
    }
  }, [token, isAdmin, loadOrganizations]);

  useEffect(() => {
    if (token && organizationId) {
      loadProfiles().catch((e) => setError(e instanceof Error ? e.message : "Failed to load profiles"));
    }
  }, [token, organizationId, loadProfiles]);

  const handleCreate = async () => {
    if (!token || !organizationId || !name) return;
    const fieldErrors = validateFields(createFields);
    if (fieldErrors.length > 0) { setCreateErrors(fieldErrors); return; }
    setCreateErrors([]);
    setSaving(true);
    setError(null);
    try {
      await createTradingBrokerProfile(token, {
        organizationId,
        name,
        description: description || undefined,
        isDefault,
        profile: fieldsToProfile(createFields),
      });
      setName("");
      setDescription("");
      setIsDefault(false);
      setCreateFields(DEFAULT_FIELDS);
      await loadProfiles();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create profile");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: string, active: boolean) => {
    if (!token) return;
    await toggleTradingBrokerProfile(token, id, !active);
    await loadProfiles();
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    await deleteTradingBrokerProfile(token, id);
    await loadProfiles();
  };

  const handleStartEdit = (profile: LaneProfile) => {
    setEditingId(profile.id);
    setEditName(profile.name);
    setEditDescription(profile.description || "");
    setEditIsDefault(profile.isDefault);
    setEditIsActive(profile.isActive);
    setEditFields(profileToFields(profile.profile || {}));
    setEditErrors([]);
    setError(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditErrors([]);
  };

  const handleSaveEdit = async (profileId: string) => {
    if (!token) return;
    const fieldErrors = validateFields(editFields);
    if (fieldErrors.length > 0) { setEditErrors(fieldErrors); return; }
    setEditErrors([]);
    setEditSaving(true);
    setError(null);
    try {
      await updateTradingBrokerProfile(token, profileId, {
        name: editName,
        description: editDescription || undefined,
        isDefault: editIsDefault,
        isActive: editIsActive,
        profile: fieldsToProfile(editFields),
      });
      await loadProfiles();
      handleCancelEdit();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update profile");
    } finally {
      setEditSaving(false);
    }
  };

  const handleLoadVersions = async (profileId: string) => {
    if (!token) return;
    const versions = await listTradingBrokerProfileVersions(token, profileId);
    setVersionsByProfile((prev) => ({ ...prev, [profileId]: versions }));
    if (versions.length > 0) {
      setSelectedVersionByProfile((prev) => ({ ...prev, [profileId]: versions[0].version }));
    }
  };

  const handleRollback = async (profileId: string) => {
    if (!token) return;
    const versions = versionsByProfile[profileId] || [];
    if (versions.length === 0) { await handleLoadVersions(profileId); return; }
    const options = versions.map((v) => `${v.version} (${v.action})`).join(", ");
    const input = window.prompt(`Rollback to version (${options}):`);
    if (!input) return;
    const version = Number(input);
    if (!Number.isInteger(version) || version < 1) { setError("Invalid version number"); return; }
    await rollbackTradingBrokerProfileVersion(token, profileId, version);
    await loadProfiles();
    await handleLoadVersions(profileId);
  };

  return (
    <AppLayout>
      <PageHeader
        title="Trading Broker Profiles"
        description="Manage reusable trading lane broker and risk profiles"
      />
      <div className="p-6 space-y-6">
        {error && (
          <div className="p-3 rounded-lg border border-[var(--accent-error)]/40 bg-[var(--accent-error)]/10 text-[var(--accent-error)] text-sm">
            {error}
          </div>
        )}

        {/* Create Form */}
        <Card className="p-5 space-y-4">
          <p className="text-sm font-medium text-[var(--text-primary)]">Create Trading Profile</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--text-secondary)]">Organization</label>
              <select
                className="w-full mt-1 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 text-sm"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>{org.name}</option>
                ))}
              </select>
            </div>
            <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
            <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] pt-6">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
              Set as default
            </label>
          </div>

          <TradingFieldsForm fields={createFields} onChange={setCreateFields} errors={createErrors} />

          <Button onClick={handleCreate} disabled={saving || loading}>
            {saving ? "Creating..." : "Create Trading Profile"}
          </Button>
        </Card>

        {/* Profile List */}
        <div className="space-y-3">
          {profiles.map((p) => (
            <Card key={p.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{p.name}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {p.description || "No description"} · {p.isDefault ? "Default" : "Custom"} · {p.isActive ? "Active" : "Inactive"}
                  </div>
                  {/* Show current profile values inline */}
                  {p.profile && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-[var(--text-tertiary)]">
                      {(() => {
                        const broker = (p.profile as Record<string, unknown>).brokerProfile as Record<string, unknown> | undefined;
                        const risk = (p.profile as Record<string, unknown>).riskPolicy as Record<string, unknown> | undefined;
                        return (
                          <>
                            {broker?.symbol && <span>Symbol: <strong className="text-[var(--text-primary)]">{String(broker.symbol)}</strong></span>}
                            {broker?.spreadPips !== undefined && <span>Spread: {String(broker.spreadPips)} pips</span>}
                            {broker?.minLot !== undefined && <span>Lots: {String(broker.minLot)}–{String(broker?.maxLot)}</span>}
                            {risk?.maxSpreadPips !== undefined && <span>Max Spread: {String(risk.maxSpreadPips)} pips</span>}
                            {risk?.maxSlippagePips !== undefined && <span>Max Slippage: {String(risk.maxSlippagePips)} pips</span>}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => handleStartEdit(p)}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => handleLoadVersions(p.id)}>Versions</Button>
                  <Button size="sm" variant="secondary" onClick={() => handleRollback(p.id)}>Rollback</Button>
                  <Button size="sm" variant="secondary" onClick={() => handleToggle(p.id, p.isActive)}>
                    {p.isActive ? "Disable" : "Enable"}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => handleDelete(p.id)}>Delete</Button>
                </div>
              </div>

              {/* Edit Form */}
              {editingId === p.id && (
                <div className="space-y-4 border border-[var(--border-subtle)] rounded-lg p-4 bg-[var(--bg-secondary)]/40">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <Input label="Name" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <Input label="Description" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
                    <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] pt-6">
                      <input type="checkbox" checked={editIsDefault} onChange={(e) => setEditIsDefault(e.target.checked)} />
                      Set as default
                    </label>
                    <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)] pt-6">
                      <input type="checkbox" checked={editIsActive} onChange={(e) => setEditIsActive(e.target.checked)} />
                      Active
                    </label>
                  </div>

                  <TradingFieldsForm fields={editFields} onChange={setEditFields} errors={editErrors} />

                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => handleSaveEdit(p.id)} disabled={editSaving}>
                      {editSaving ? "Saving..." : "Save Changes"}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={handleCancelEdit} disabled={editSaving}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {/* Version History */}
              {versionsByProfile[p.id] && versionsByProfile[p.id].length > 0 && (
                <div className="text-xs text-[var(--text-secondary)] border-t border-[var(--border-subtle)] pt-2 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {versionsByProfile[p.id].slice(0, 8).map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVersionByProfile((prev) => ({ ...prev, [p.id]: v.version }))}
                        className={`px-2 py-1 rounded border ${
                          selectedVersionByProfile[p.id] === v.version
                            ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        v{v.version}:{v.action}
                      </button>
                    ))}
                  </div>
                  {(() => {
                    const sv = versionsByProfile[p.id].find((v) => v.version === selectedVersionByProfile[p.id]);
                    if (!sv) return null;
                    const current = { name: p.name, description: p.description, isDefault: p.isDefault, isActive: p.isActive, profile: p.profile };
                    const rawDiff = collectJsonDiff(sv.snapshot || {}, current);
                    const diff = rawDiff.slice(0, 20);
                    const lines = summarizeDiff(p, sv);
                    return (
                      <div className="rounded border border-[var(--border-subtle)] p-2">
                        <div className="text-[11px] mb-1">v{sv.version} ({sv.action})</div>
                        {lines.length === 0 ? (
                          <div className="text-[11px]">No differences from current.</div>
                        ) : (
                          <div className="space-y-1">{lines.map((l) => <div key={l}>• {l}</div>)}</div>
                        )}
                        {diff.length > 0 && (
                          <div className="mt-2 overflow-auto">
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr>
                                  <th className="text-left py-1 pr-2 border-b border-[var(--border-subtle)]">Path</th>
                                  <th className="text-left py-1 pr-2 border-b border-[var(--border-subtle)]">From</th>
                                  <th className="text-left py-1 border-b border-[var(--border-subtle)]">To</th>
                                </tr>
                              </thead>
                              <tbody>
                                {diff.map((e) => (
                                  <tr key={`${e.path}:${e.from}:${e.to}`}>
                                    <td className="py-1 pr-2 align-top">{e.path}</td>
                                    <td className="py-1 pr-2 align-top text-[var(--accent-error)]">{e.from}</td>
                                    <td className="py-1 align-top text-[var(--accent-success)]">{e.to}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {rawDiff.length > diff.length && (
                              <div className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                                Showing first {diff.length} of {rawDiff.length} differences.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </Card>
          ))}
          {!loading && profiles.length === 0 && (
            <Card className="p-4 text-sm text-[var(--text-secondary)]">No trading profiles yet.</Card>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
