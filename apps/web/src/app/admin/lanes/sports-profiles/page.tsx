"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  createSportsBookmakerProfile,
  deleteSportsBookmakerProfile,
  LaneProfile,
  LaneProfileVersion,
  listOrganizations,
  listSportsBookmakerProfileVersions,
  listSportsBookmakerProfiles,
  rollbackSportsBookmakerProfileVersion,
  toggleSportsBookmakerProfile,
  updateSportsBookmakerProfile,
} from "@/lib/admin-api";

// ─── Field helpers ───────────────────────────────────────────────────────────

interface SportsFields {
  odds: string;
  oddsFormat: "decimal" | "american";
  modelProbability: string;
  stake: string;
  bankroll: string;
  minEdgePercent: string;
  maxStakePercentBankroll: string;
}

const DEFAULT_FIELDS: SportsFields = {
  odds: "2.0",
  oddsFormat: "decimal",
  modelProbability: "0.56",
  stake: "20",
  bankroll: "1000",
  minEdgePercent: "1",
  maxStakePercentBankroll: "2",
};

function fieldsToProfile(fields: SportsFields): Record<string, unknown> {
  return {
    betSpec: {
      odds: Number(fields.odds),
      oddsFormat: fields.oddsFormat,
      modelProbability: Number(fields.modelProbability),
      stake: Number(fields.stake),
      bankroll: Number(fields.bankroll),
    },
    riskPolicy: {
      minEdgePercent: Number(fields.minEdgePercent),
      maxStakePercentBankroll: Number(fields.maxStakePercentBankroll),
    },
  };
}

function profileToFields(profile: Record<string, unknown>): SportsFields {
  const bet = (profile.betSpec ?? {}) as Record<string, unknown>;
  const risk = (profile.riskPolicy ?? {}) as Record<string, unknown>;
  return {
    odds: String(bet.odds ?? "2.0"),
    oddsFormat: (bet.oddsFormat === "american" ? "american" : "decimal") as "decimal" | "american",
    modelProbability: String(bet.modelProbability ?? "0.56"),
    stake: String(bet.stake ?? "20"),
    bankroll: String(bet.bankroll ?? "1000"),
    minEdgePercent: String(risk.minEdgePercent ?? "1"),
    maxStakePercentBankroll: String(risk.maxStakePercentBankroll ?? "2"),
  };
}

function validateFields(fields: SportsFields): string[] {
  const errors: string[] = [];
  const odds = Number(fields.odds);
  const modelProbability = Number(fields.modelProbability);
  const stake = Number(fields.stake);
  const bankroll = Number(fields.bankroll);
  const minEdgePercent = Number(fields.minEdgePercent);
  const maxStakePercentBankroll = Number(fields.maxStakePercentBankroll);

  if (!Number.isFinite(odds) || odds <= 0) errors.push("Odds must be > 0.");
  if (!["decimal", "american"].includes(fields.oddsFormat))
    errors.push("Odds Format must be decimal or american.");
  if (!Number.isFinite(modelProbability) || modelProbability <= 0 || modelProbability >= 1)
    errors.push("Model Probability must be between 0 and 1 (exclusive).");
  if (!Number.isFinite(stake) || stake <= 0) errors.push("Stake must be > 0.");
  if (!Number.isFinite(bankroll) || bankroll <= 0) errors.push("Bankroll must be > 0.");
  if (Number.isFinite(stake) && Number.isFinite(bankroll) && stake > bankroll)
    errors.push("Stake must be <= Bankroll.");
  if (!Number.isFinite(minEdgePercent) || minEdgePercent < 0)
    errors.push("Min Edge % must be >= 0.");
  if (!Number.isFinite(maxStakePercentBankroll) || maxStakePercentBankroll <= 0 || maxStakePercentBankroll > 100)
    errors.push("Max Stake % of Bankroll must be > 0 and <= 100.");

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

function SportsFieldsForm({
  fields,
  onChange,
  errors,
}: {
  fields: SportsFields;
  onChange: (fields: SportsFields) => void;
  errors: string[];
}) {
  const update = (key: keyof SportsFields, value: string) =>
    onChange({ ...fields, [key]: value });

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Bet Specification
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Input label="Odds" type="number" min={0} step={0.01} value={fields.odds} onChange={(e) => update("odds", e.target.value)} />
          <div>
            <label className="text-xs text-[var(--text-secondary)]">Odds Format</label>
            <select
              className="w-full mt-1 bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)]"
              value={fields.oddsFormat}
              onChange={(e) => update("oddsFormat", e.target.value)}
            >
              <option value="decimal">Decimal</option>
              <option value="american">American</option>
            </select>
          </div>
          <Input label="Model Probability" type="number" min={0} max={1} step={0.01} value={fields.modelProbability} onChange={(e) => update("modelProbability", e.target.value)} />
          <Input label="Stake" type="number" min={0} step={1} value={fields.stake} onChange={(e) => update("stake", e.target.value)} />
          <Input label="Bankroll" type="number" min={0} step={1} value={fields.bankroll} onChange={(e) => update("bankroll", e.target.value)} />
        </div>
      </div>
      <div>
        <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
          Risk Policy
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input label="Min Edge (%)" type="number" min={0} step={0.1} value={fields.minEdgePercent} onChange={(e) => update("minEdgePercent", e.target.value)} />
          <Input label="Max Stake (% of Bankroll)" type="number" min={0} max={100} step={0.1} value={fields.maxStakePercentBankroll} onChange={(e) => update("maxStakePercentBankroll", e.target.value)} />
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

export default function SportsProfilesPage() {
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
  const [createFields, setCreateFields] = useState<SportsFields>(DEFAULT_FIELDS);
  const [createErrors, setCreateErrors] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editIsDefault, setEditIsDefault] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editFields, setEditFields] = useState<SportsFields>(DEFAULT_FIELDS);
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
    const data = await listSportsBookmakerProfiles(token, organizationId);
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
      await createSportsBookmakerProfile(token, {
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
    await toggleSportsBookmakerProfile(token, id, !active);
    await loadProfiles();
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    await deleteSportsBookmakerProfile(token, id);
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
      await updateSportsBookmakerProfile(token, profileId, {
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
    const versions = await listSportsBookmakerProfileVersions(token, profileId);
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
    await rollbackSportsBookmakerProfileVersion(token, profileId, version);
    await loadProfiles();
    await handleLoadVersions(profileId);
  };

  return (
    <AppLayout>
      <PageHeader
        title="Sports Bookmaker Profiles"
        description="Manage reusable sports betting lane bookmaker and risk profiles"
      />
      <div className="p-6 space-y-6">
        {error && (
          <div className="p-3 rounded-lg border border-[var(--accent-error)]/40 bg-[var(--accent-error)]/10 text-[var(--accent-error)] text-sm">
            {error}
          </div>
        )}

        {/* Create Form */}
        <Card className="p-5 space-y-4">
          <p className="text-sm font-medium text-[var(--text-primary)]">Create Sports Profile</p>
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

          <SportsFieldsForm fields={createFields} onChange={setCreateFields} errors={createErrors} />

          <Button onClick={handleCreate} disabled={saving || loading}>
            {saving ? "Creating..." : "Create Sports Profile"}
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
                        const bet = (p.profile as Record<string, unknown>).betSpec as Record<string, unknown> | undefined;
                        const risk = (p.profile as Record<string, unknown>).riskPolicy as Record<string, unknown> | undefined;
                        return (
                          <>
                            {bet?.odds !== undefined && <span>Odds: <strong className="text-[var(--text-primary)]">{String(bet.odds)}</strong></span>}
                            {bet?.oddsFormat && <span>Format: {String(bet.oddsFormat)}</span>}
                            {bet?.modelProbability !== undefined && <span>Prob: {String(bet.modelProbability)}</span>}
                            {bet?.stake !== undefined && <span>Stake: {String(bet.stake)}</span>}
                            {bet?.bankroll !== undefined && <span>Bankroll: {String(bet.bankroll)}</span>}
                            {risk?.minEdgePercent !== undefined && <span>Min Edge: {String(risk.minEdgePercent)}%</span>}
                            {risk?.maxStakePercentBankroll !== undefined && <span>Max Stake: {String(risk.maxStakePercentBankroll)}%</span>}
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

                  <SportsFieldsForm fields={editFields} onChange={setEditFields} errors={editErrors} />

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
            <Card className="p-4 text-sm text-[var(--text-secondary)]">No sports profiles yet.</Card>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
