"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/Modal";
import { WeightChart } from "./WeightChart";
import { apiFetch } from "@/lib/api";

type PortfolioItem = {
  id: string;
  weight: number;
  rules?: Record<string, unknown>;
  isActive: boolean;
  strategyVersionId: string;
  strategyVersion: {
    version: number;
    label?: string | null;
    strategy: { name: string };
  };
};

type StrategySummary = {
  id: string;
  name: string;
  lane: string;
  versions?: Array<{ id: string; version: number; label?: string | null }>;
};

interface PortfolioItemListProps {
  portfolioId: string;
  portfolioLane: string;
  items: PortfolioItem[];
  token: string;
  strategies: StrategySummary[];
  strategiesLoading: boolean;
  onReload: () => Promise<void>;
}

export function PortfolioItemList({
  portfolioId,
  portfolioLane,
  items,
  token,
  strategies,
  strategiesLoading,
  onReload,
}: PortfolioItemListProps) {
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const [editWeight, setEditWeight] = useState<{ id: string; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [itemForm, setItemForm] = useState({
    strategyId: "",
    strategyVersionId: "",
    weight: 1,
  });
  const [tradingRules, setTradingRules] = useState({
    session: "all",
    maxSpreadPips: "",
    maxLots: "",
  });
  const [sportsRules, setSportsRules] = useState({
    league: "",
    minOdds: "",
    maxOdds: "",
  });
  const [savingItem, setSavingItem] = useState(false);

  const filteredStrategies = useMemo(
    () => strategies.filter((s) => s.lane === portfolioLane),
    [strategies, portfolioLane],
  );

  const selectedStrategy = filteredStrategies.find((s) => s.id === itemForm.strategyId);
  const versionOptions =
    selectedStrategy?.versions?.map((v) => ({
      value: v.id,
      label: v.label || `v${v.version}`,
    })) ?? [];

  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);

  const chartSegments = items.map((item) => ({
    label: `${item.strategyVersion.strategy.name} ${item.strategyVersion.label || `v${item.strategyVersion.version}`}`,
    weight: item.weight,
    isActive: item.isActive,
  }));

  const updateItem = async (item: PortfolioItem, updates: Partial<PortfolioItem>) => {
    setError(null);
    try {
      await apiFetch(`/api/v1/portfolios/${portfolioId}/items/${item.id}`, {
        token,
        method: "PATCH",
        body: JSON.stringify({
          weight: updates.weight ?? item.weight,
          rules: updates.rules ?? item.rules,
          isActive: updates.isActive ?? item.isActive,
        }),
      });
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item");
    }
  };

  const removeItem = async () => {
    if (!removeTarget) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/portfolios/${portfolioId}/items/${removeTarget}`, {
        token,
        method: "DELETE",
      });
      setRemoveTarget(null);
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove item");
    }
  };

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.strategyVersionId.trim()) return;
    setSavingItem(true);
    setError(null);
    let rulesPayload: Record<string, unknown> | undefined;
    if (portfolioLane === "trading") {
      const rules: Record<string, unknown> = {};
      if (tradingRules.session && tradingRules.session !== "all") rules.session = tradingRules.session;
      if (tradingRules.maxSpreadPips) rules.maxSpreadPips = Number(tradingRules.maxSpreadPips);
      if (tradingRules.maxLots) rules.maxLots = Number(tradingRules.maxLots);
      if (Object.keys(rules).length > 0) rulesPayload = rules;
    } else {
      const rules: Record<string, unknown> = {};
      if (sportsRules.league) rules.league = sportsRules.league;
      if (sportsRules.minOdds) rules.minOdds = Number(sportsRules.minOdds);
      if (sportsRules.maxOdds) rules.maxOdds = Number(sportsRules.maxOdds);
      if (Object.keys(rules).length > 0) rulesPayload = rules;
    }
    try {
      await apiFetch(`/api/v1/portfolios/${portfolioId}/items`, {
        token,
        method: "POST",
        body: JSON.stringify({
          strategyVersionId: itemForm.strategyVersionId.trim(),
          weight: Number(itemForm.weight) || 1,
          rules: rulesPayload,
          isActive: true,
        }),
      });
      setItemForm({ strategyId: "", strategyVersionId: "", weight: 1 });
      setTradingRules({ session: "all", maxSpreadPips: "", maxLots: "" });
      setSportsRules({ league: "", minOdds: "", maxOdds: "" });
      await onReload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setSavingItem(false);
    }
  };

  return (
    <>
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Weight Visualization */}
      {items.length > 0 && (
        <div className="mb-6">
          <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 uppercase tracking-wider">
            Weight Distribution
          </p>
          <WeightChart segments={chartSegments} />
        </div>
      )}

      {/* Items Table */}
      {items.length === 0 ? (
        <div className="py-6 text-center">
          <p className="text-sm text-[var(--text-tertiary)]">No strategies in this portfolio yet.</p>
          <p className="text-xs text-[var(--text-tertiary)] mt-1">Add your first strategy below.</p>
        </div>
      ) : (
        <div className="space-y-2 mb-6">
          {items.map((item) => (
            <div
              key={item.id}
              className={`rounded-lg border p-3 transition-colors ${
                item.isActive
                  ? "border-[var(--border-subtle)] bg-[var(--bg-tertiary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-tertiary)] opacity-60"
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {item.strategyVersion.strategy.name}
                      </p>
                      <Badge variant="default" size="sm">
                        {item.strategyVersion.label || `v${item.strategyVersion.version}`}
                      </Badge>
                      {!item.isActive && (
                        <Badge variant="warning" size="sm">Inactive</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-[var(--text-tertiary)]">
                      <span>
                        Weight: <strong className="text-[var(--text-primary)]">{item.weight}</strong>
                      </span>
                      {totalWeight > 0 && (
                        <span>({((item.weight / totalWeight) * 100).toFixed(1)}%)</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {/* Inline weight edit */}
                  {editWeight?.id === item.id ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        className="w-16 px-2 py-1 text-xs rounded border border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
                        value={editWeight.value}
                        onChange={(e) => setEditWeight({ id: item.id, value: e.target.value })}
                        min={0}
                        step={0.1}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          updateItem(item, { weight: Number(editWeight.value) || item.weight });
                          setEditWeight(null);
                        }}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditWeight(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditWeight({ id: item.id, value: String(item.weight) })}
                    >
                      Edit
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={item.isActive ? "secondary" : "ghost"}
                    onClick={() => updateItem(item, { isActive: !item.isActive })}
                  >
                    {item.isActive ? "Deactivate" : "Activate"}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setRemoveTarget(item.id)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Strategy Form */}
      <div className="border-t border-[var(--border-subtle)] pt-6">
        <p className="text-sm font-medium text-[var(--text-primary)] mb-3">Add Strategy</p>
        <form onSubmit={addItem} className="space-y-3">
          {strategiesLoading ? (
            <p className="text-xs text-[var(--text-tertiary)]">Loading strategies...</p>
          ) : filteredStrategies.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Strategy"
                value={itemForm.strategyId}
                onChange={(e) =>
                  setItemForm((prev) => ({
                    ...prev,
                    strategyId: e.target.value,
                    strategyVersionId: "",
                  }))
                }
                options={[
                  { value: "", label: "Select strategy" },
                  ...filteredStrategies.map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
              <Select
                label="Version"
                value={itemForm.strategyVersionId}
                onChange={(e) => setItemForm((prev) => ({ ...prev, strategyVersionId: e.target.value }))}
                options={[
                  { value: "", label: itemForm.strategyId ? "Select version" : "Select strategy first" },
                  ...versionOptions,
                ]}
              />
            </div>
          ) : (
            <Input
              label="Strategy Version ID"
              value={itemForm.strategyVersionId}
              onChange={(e) => setItemForm((prev) => ({ ...prev, strategyVersionId: e.target.value }))}
              required
            />
          )}
          <Input
            label="Weight"
            type="number"
            value={itemForm.weight}
            onChange={(e) => setItemForm((prev) => ({ ...prev, weight: Number(e.target.value) }))}
            min={0}
            step={0.1}
          />
          {/* Lane-specific allocation rules */}
          {portfolioLane === "trading" ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
                Allocation Rules (optional)
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  label="Session"
                  value={tradingRules.session}
                  onChange={(e) => setTradingRules((prev) => ({ ...prev, session: e.target.value }))}
                  options={[
                    { value: "all", label: "All Sessions" },
                    { value: "london", label: "London" },
                    { value: "new_york", label: "New York" },
                    { value: "tokyo", label: "Tokyo" },
                    { value: "sydney", label: "Sydney" },
                  ]}
                />
                <Input
                  label="Max Spread (pips)"
                  type="number"
                  min={0}
                  step={0.1}
                  value={tradingRules.maxSpreadPips}
                  onChange={(e) => setTradingRules((prev) => ({ ...prev, maxSpreadPips: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Max Lots"
                  type="number"
                  min={0}
                  step={0.01}
                  value={tradingRules.maxLots}
                  onChange={(e) => setTradingRules((prev) => ({ ...prev, maxLots: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">
                Allocation Rules (optional)
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="League"
                  value={sportsRules.league}
                  onChange={(e) => setSportsRules((prev) => ({ ...prev, league: e.target.value }))}
                  placeholder="e.g. Premier League"
                />
                <Input
                  label="Min Odds"
                  type="number"
                  min={1}
                  step={0.01}
                  value={sportsRules.minOdds}
                  onChange={(e) => setSportsRules((prev) => ({ ...prev, minOdds: e.target.value }))}
                  placeholder="Optional"
                />
                <Input
                  label="Max Odds"
                  type="number"
                  min={1}
                  step={0.01}
                  value={sportsRules.maxOdds}
                  onChange={(e) => setSportsRules((prev) => ({ ...prev, maxOdds: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
            </div>
          )}
          <Button type="submit" variant="primary" loading={savingItem}>
            Add to Portfolio
          </Button>
        </form>
      </div>

      {/* Remove Confirm */}
      <ConfirmModal
        isOpen={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={removeItem}
        title="Remove strategy"
        message="Remove this strategy from the portfolio?"
        confirmLabel="Remove"
        variant="danger"
      />
    </>
  );
}
