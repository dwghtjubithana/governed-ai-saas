"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { AppLayout, PageHeader, EmptyState } from "@/components/AppLayout";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";

type Organization = { id: string; name: string; slug: string };
type Portfolio = {
  id: string;
  name: string;
  description?: string | null;
  lane: string;
  createdAt: string;
  updatedAt: string;
  items?: Array<{ id: string; weight: number; isActive: boolean }>;
};

const LANE_TABS = [
  { value: "all", label: "All" },
  { value: "trading", label: "Trading" },
  { value: "sports", label: "Sports" },
] as const;

function PortfoliosContent() {
  const { token } = useAuth();
  const searchParams = useSearchParams();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [portfolios, setPortfolios] = useState<Portfolio[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [laneFilter, setLaneFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    description: "",
    lane: "trading",
  });

  // Auto-open create modal from query param
  useEffect(() => {
    if (searchParams?.get("action") === "create") {
      setShowCreate(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!token) return;
    const loadOrgs = async () => {
      try {
        const data = await apiFetch<Organization[]>("/api/v1/organizations", { token });
        setOrgs(data);
        if (data.length > 0) {
          setSelectedOrgId(data[0].id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load organizations");
      }
    };
    loadOrgs();
  }, [token]);

  useEffect(() => {
    if (!token || !selectedOrgId) return;
    const loadPortfolios = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<Portfolio[]>(
          `/api/v1/portfolios?organizationId=${selectedOrgId}`,
          { token },
        );
        setPortfolios(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load portfolios");
      } finally {
        setLoading(false);
      }
    };
    loadPortfolios();
  }, [token, selectedOrgId]);

  const createPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !selectedOrgId || !createForm.name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const portfolio = await apiFetch<Portfolio>("/api/v1/portfolios", {
        token,
        method: "POST",
        body: JSON.stringify({
          organizationId: selectedOrgId,
          name: createForm.name.trim(),
          description: createForm.description.trim() || undefined,
          lane: createForm.lane,
        }),
      });
      setPortfolios((prev) => [portfolio, ...prev]);
      setCreateForm({ name: "", description: "", lane: "trading" });
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create portfolio");
    } finally {
      setCreating(false);
    }
  };

  const filtered = portfolios.filter((p) => {
    if (laneFilter !== "all" && p.lane !== laneFilter) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const laneCounts = {
    all: portfolios.length,
    trading: portfolios.filter((p) => p.lane === "trading").length,
    sports: portfolios.filter((p) => p.lane === "sports").length,
  };

  return (
    <AppLayout>
      <PageHeader
        title="Portfolios"
        description="Combine multiple strategies with allocation weights"
        action={
          <Button variant="primary" onClick={() => setShowCreate(true)}>
            New Portfolio
          </Button>
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Org Selector */}
      <div className="mb-6 max-w-xs">
        <Select
          label="Organization"
          value={selectedOrgId}
          onChange={(e) => setSelectedOrgId(e.target.value)}
          options={[
            { value: "", label: orgs.length === 0 ? "No organizations" : "Select organization" },
            ...orgs.map((org) => ({ value: org.id, label: org.name })),
          ]}
        />
      </div>

      {/* Lane Tabs + Search */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)]">
          {LANE_TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setLaneFilter(tab.value)}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                laneFilter === tab.value
                  ? "bg-[var(--accent-primary)] text-white font-medium"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
              }`}
            >
              {tab.label}
              <span className="ml-1.5 text-xs opacity-70">
                {laneCounts[tab.value as keyof typeof laneCounts]}
              </span>
            </button>
          ))}
        </div>
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search portfolios..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Portfolio Grid */}
      {loading ? (
        <Card padding="lg">
          <p className="text-sm text-[var(--text-tertiary)]">Loading portfolios...</p>
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search ? "No matching portfolios" : "No portfolios yet"}
          description={
            search
              ? "Try a different search term or clear the filter."
              : "A portfolio bundles multiple promoted strategy versions with allocation weights. Deploy a diversified mix instead of a single strategy."
          }
          action={
            !search ? (
              <Button variant="primary" onClick={() => setShowCreate(true)}>
                Create Portfolio
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((portfolio) => {
            const itemCount = portfolio.items?.length ?? 0;
            const activeCount = portfolio.items?.filter((i) => i.isActive).length ?? 0;
            const totalWeight = portfolio.items?.reduce((s, i) => s + i.weight, 0) ?? 0;

            return (
              <Link key={portfolio.id} href={`/portfolios/${portfolio.id}`}>
                <Card hover className="h-full">
                  <CardContent className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {portfolio.name}
                        </p>
                        {portfolio.description && (
                          <p className="text-xs text-[var(--text-tertiary)] mt-0.5 line-clamp-2">
                            {portfolio.description}
                          </p>
                        )}
                      </div>
                      <Badge variant={portfolio.lane === "trading" ? "info" : "success"} size="sm">
                        {portfolio.lane}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
                      <span>
                        <strong className="text-[var(--text-secondary)]">{itemCount}</strong> strateg{itemCount !== 1 ? "ies" : "y"}
                      </span>
                      {itemCount > 0 && (
                        <>
                          <span>{activeCount} active</span>
                          <span>Total weight: {totalWeight}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-tertiary)]">
                        {new Date(portfolio.updatedAt ?? portfolio.createdAt).toLocaleDateString()}
                      </span>
                      <svg
                        className="w-4 h-4 text-[var(--text-tertiary)]"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Portfolio"
        description="A portfolio groups promoted strategy versions with allocation weights so you can deploy a diversified mix instead of a single strategy."
      >
        <form onSubmit={createPortfolio} className="space-y-4">
          <div className="p-3 rounded-lg bg-[var(--accent-secondary)]/5 border border-[var(--accent-secondary)]/10">
            <p className="text-xs text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Prerequisite:</strong>{" "}
              You&apos;ll need at least one promoted strategy version to add to this portfolio.
            </p>
          </div>
          <Input
            label="Name"
            value={createForm.name}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="My Trading Portfolio"
            required
          />
          <Textarea
            label="Description"
            value={createForm.description}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="Brief description of this portfolio"
          />
          <Select
            label="Lane"
            value={createForm.lane}
            onChange={(e) => setCreateForm((prev) => ({ ...prev, lane: e.target.value }))}
            options={[
              { value: "trading", label: "Trading" },
              { value: "sports", label: "Sports Betting" },
            ]}
          />
          <div className="flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={creating}>
              Create Portfolio
            </Button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}

export default function PortfoliosPage() {
  return (
    <Suspense>
      <PortfoliosContent />
    </Suspense>
  );
}
