"use client";

import { useEffect, useState } from "react";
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
  getAgents,
  getAgentSummary,
  getAgentDetails,
  updateAgentConfidence,
  getLLMSettings,
  getProviderUsage,
  AgentStats,
  AgentDetails,
  AgentPerformanceSummary,
  LLMProviderConfig,
  AgentConfidenceInfo,
  ProviderUsageResponse,
} from "@/lib/admin-api";

export default function AdminAgentsPage() {
  const { token, isAdmin, isSuperAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [agents, setAgents] = useState<AgentStats[]>([]);
  const [summary, setSummary] = useState<AgentPerformanceSummary | null>(null);
  const [llmSettings, setLlmSettings] = useState<LLMProviderConfig[]>([]);
  const [providerUsage, setProviderUsage] = useState<ProviderUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail modal
  const [selectedAgent, setSelectedAgent] = useState<AgentDetails | null>(null);
  const [loadingAgent, setLoadingAgent] = useState(false);

  // Confidence edit modal
  const [editingConfidence, setEditingConfidence] = useState<{
    agentName: string;
    domain: string;
    confidence: number;
  } | null>(null);
  const [savingConfidence, setSavingConfidence] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadData = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      const [agentsData, summaryData, llmData, usageData] = await Promise.all([
        getAgents(token),
        getAgentSummary(token),
        getLLMSettings(token),
        getProviderUsage(token, 7),
      ]);
      setAgents(agentsData);
      setSummary(summaryData);
      setLlmSettings(llmData);
      setProviderUsage(usageData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && isAdmin) {
      loadData();
    }
  }, [token, isAdmin]);

  const openAgentDetail = async (agentName: string) => {
    if (!token) return;
    setLoadingAgent(true);
    try {
      const data = await getAgentDetails(token, agentName);
      setSelectedAgent(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agent details");
    } finally {
      setLoadingAgent(false);
    }
  };

  const handleSaveConfidence = async () => {
    if (!token || !editingConfidence) return;
    setSavingConfidence(true);
    try {
      await updateAgentConfidence(
        token,
        editingConfidence.agentName,
        editingConfidence.domain,
        editingConfidence.confidence
      );
      // Refresh data
      await loadData();
      if (selectedAgent) {
        const data = await getAgentDetails(token, selectedAgent.name);
        setSelectedAgent(data);
      }
      setEditingConfidence(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update confidence");
    } finally {
      setSavingConfidence(false);
    }
  };

  const getProviderBadge = (provider: string) => {
    switch (provider) {
      case "anthropic":
        return <Badge variant="primary">Anthropic</Badge>;
      case "openai":
        return <Badge variant="success">OpenAI</Badge>;
      case "gemini":
        return <Badge variant="warning">Gemini</Badge>;
      default:
        return <Badge variant="default">{provider}</Badge>;
    }
  };

  const getRoleBadge = (role: string) => {
    const roleColors: Record<string, "primary" | "success" | "warning" | "error" | "default"> = {
      design: "primary",
      frontend: "success",
      backend: "success",
      research: "warning",
      delivery: "default",
      review: "error",
      validation: "warning",
      testing: "default",
    };
    return <Badge variant={roleColors[role] || "default"}>{role}</Badge>;
  };

  const getSuccessRate = (agent: AgentStats) => {
    if (agent.totalTurns === 0) return "N/A";
    const rate = (agent.successfulTurns / agent.totalTurns) * 100;
    return `${rate.toFixed(1)}%`;
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="AI Agents"
        description="Manage AI agent configurations and performance"
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Summary Stats */}
          {summary && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card padding="md" className="border-l-4 border-l-[var(--accent-primary)]">
                <p className="text-sm text-[var(--text-secondary)]">Total Turns</p>
                <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                  {summary.totalTurns.toLocaleString()}
                </p>
              </Card>
              <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
                <p className="text-sm text-[var(--text-secondary)]">Completed</p>
                <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                  {(summary.statusSummary.completed || 0).toLocaleString()}
                </p>
              </Card>
              <Card padding="md" className="border-l-4 border-l-[var(--accent-tertiary)]">
                <p className="text-sm text-[var(--text-secondary)]">Total Tokens Used</p>
                <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                  {summary.totalTokensUsed.toLocaleString()}
                </p>
              </Card>
              <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
                <p className="text-sm text-[var(--text-secondary)]">Avg Duration</p>
                <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                  {summary.averages.durationMs > 1000
                    ? `${(summary.averages.durationMs / 1000).toFixed(1)}s`
                    : `${summary.averages.durationMs}ms`}
                </p>
              </Card>
            </div>
          )}

          {/* Actual Provider Usage */}
          {providerUsage && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                  Actual Provider Usage (Last {providerUsage.period.days} Days)
                </h2>
                <span className="text-xs text-[var(--text-tertiary)]">
                  {providerUsage.totalRequests.toLocaleString()} requests / {providerUsage.totalTokens.toLocaleString()} tokens
                </span>
              </div>
              {providerUsage.note && (
                <div className="mb-4 p-3 rounded-lg bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/20">
                  <p className="text-sm text-[var(--accent-warning)]">{providerUsage.note}</p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                {providerUsage.providers.map((provider) => (
                  <Card key={provider.provider} padding="md" className="border-t-4" style={{
                    borderTopColor: provider.provider === 'anthropic'
                      ? 'var(--accent-primary)'
                      : provider.provider === 'openai'
                        ? 'var(--accent-success)'
                        : 'var(--accent-tertiary)'
                  }}>
                    <div className="flex items-center justify-between mb-3">
                      {getProviderBadge(provider.provider)}
                      <span className="text-2xl font-bold text-[var(--text-primary)]">
                        {provider.percentage.toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-3 bg-[var(--bg-tertiary)] rounded-full overflow-hidden mb-3">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${provider.percentage}%`,
                          backgroundColor: provider.provider === 'anthropic'
                            ? 'var(--accent-primary)'
                            : provider.provider === 'openai'
                              ? 'var(--accent-success)'
                              : 'var(--accent-tertiary)'
                        }}
                      />
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[var(--text-tertiary)]">Requests:</span>
                        <span className="text-[var(--text-primary)] font-semibold">
                          {provider.requests.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--text-tertiary)]">Tokens:</span>
                        <span className="text-[var(--text-primary)] font-semibold">
                          {provider.tokens.toLocaleString()}
                        </span>
                      </div>
                      {provider.models.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[var(--border-subtle)]">
                          <p className="text-xs text-[var(--text-tertiary)] mb-1">Models Used:</p>
                          <div className="space-y-1">
                            {provider.models.slice(0, 3).map((model) => (
                              <div key={model.model} className="flex justify-between text-xs">
                                <span className="font-mono text-[var(--text-secondary)] truncate max-w-[120px]">
                                  {model.model}
                                </span>
                                <span className="text-[var(--text-tertiary)]">
                                  {model.requests} req
                                </span>
                              </div>
                            ))}
                            {provider.models.length > 3 && (
                              <span className="text-xs text-[var(--text-tertiary)]">
                                +{provider.models.length - 3} more
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* LLM Providers (Configured) */}
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">LLM Provider Configuration</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {llmSettings.map((provider) => (
                <Card key={provider.provider} padding="md">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      {getProviderBadge(provider.provider)}
                      <Badge variant={provider.enabled ? "success" : "default"}>
                        {provider.enabled ? "Enabled" : "Disabled"}
                      </Badge>
                    </div>
                  </div>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-tertiary)]">Default Model:</span>
                      <span className="text-[var(--text-primary)] font-mono text-xs">
                        {provider.defaultModel}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-tertiary)]">Max Tokens:</span>
                      <span className="text-[var(--text-primary)]">
                        {provider.maxTokensPerRequest.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-tertiary)]">Rate Limit:</span>
                      <span className="text-[var(--text-primary)]">{provider.rateLimit}/min</span>
                    </div>
                    <div className="mt-2 pt-2 border-t border-[var(--border-subtle)]">
                      <p className="text-xs text-[var(--text-tertiary)] mb-1">Available Models:</p>
                      <div className="flex flex-wrap gap-1">
                        {provider.models.map((model) => (
                          <span
                            key={model}
                            className="px-2 py-0.5 rounded bg-[var(--bg-tertiary)] text-xs font-mono"
                          >
                            {model}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {/* Agent Cards */}
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
              AI Agents ({agents.length})
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {agents.map((agent) => (
                <Card
                  key={agent.name}
                  padding="md"
                  hover
                  className="cursor-pointer"
                  onClick={() => openAgentDetail(agent.name)}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h3 className="font-semibold text-[var(--text-primary)]">{agent.name}</h3>
                      <div className="flex items-center gap-2 mt-1">
                        {getRoleBadge(agent.role)}
                        {getProviderBadge(agent.provider)}
                      </div>
                    </div>
                    <span className="text-xs font-mono text-[var(--text-tertiary)]">
                      T={agent.temperature}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] mb-3 line-clamp-2">
                    {agent.description}
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-[var(--border-subtle)]">
                    <div>
                      <p className="text-lg font-semibold text-[var(--text-primary)]">
                        {agent.totalTurns}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">Turns</p>
                    </div>
                    <div>
                      <p className="text-lg font-semibold text-[var(--accent-success)]">
                        {getSuccessRate(agent)}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">Success</p>
                    </div>
                    <div>
                      <p className="text-lg font-semibold text-[var(--text-primary)]">
                        {agent.avgResponseTimeMs > 1000
                          ? `${(agent.avgResponseTimeMs / 1000).toFixed(1)}s`
                          : `${agent.avgResponseTimeMs}ms`}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">Avg Time</p>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
                    <p className="text-xs text-[var(--text-tertiary)]">
                      Model: <span className="font-mono">{agent.model}</span>
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      Tokens Used: {agent.totalTokensUsed.toLocaleString()}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Agent Detail Modal */}
      <Modal
        isOpen={!!selectedAgent || loadingAgent}
        onClose={() => setSelectedAgent(null)}
        title={selectedAgent ? `Agent: ${selectedAgent.name}` : "Loading..."}
        size="lg"
      >
        {loadingAgent ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : selectedAgent ? (
          <div className="space-y-6">
            {/* Agent Info */}
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-xl font-medium">
                {selectedAgent.name.charAt(0)}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                    {selectedAgent.name}
                  </h3>
                  {getRoleBadge(selectedAgent.role)}
                  {getProviderBadge(selectedAgent.provider)}
                </div>
                <p className="text-sm text-[var(--text-secondary)]">{selectedAgent.description}</p>
              </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedAgent.totalTurns}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Total Turns</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <p className="text-2xl font-semibold text-[var(--accent-success)]">
                  {selectedAgent.successfulTurns}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Successful</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <p className="text-2xl font-semibold text-[var(--accent-error)]">
                  {selectedAgent.failedTurns}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Failed</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedAgent.totalTokensUsed.toLocaleString()}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Tokens</p>
              </div>
            </div>

            {/* Configuration */}
            <div>
              <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">Configuration</h4>
              <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-[var(--bg-tertiary)]">
                <div>
                  <p className="text-xs text-[var(--text-tertiary)]">Model</p>
                  <p className="font-mono text-sm text-[var(--text-primary)]">{selectedAgent.model}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-tertiary)]">Temperature</p>
                  <p className="font-mono text-sm text-[var(--text-primary)]">{selectedAgent.temperature}</p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-tertiary)]">Avg Response Time</p>
                  <p className="font-mono text-sm text-[var(--text-primary)]">
                    {selectedAgent.avgResponseTimeMs}ms
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-tertiary)]">Success Rate</p>
                  <p className="font-mono text-sm text-[var(--text-primary)]">
                    {getSuccessRate(selectedAgent)}
                  </p>
                </div>
              </div>
            </div>

            {/* Confidence Stats */}
            {selectedAgent.confidenceStats.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-sm font-medium text-[var(--text-primary)]">
                    Confidence by Domain
                  </h4>
                  {isSuperAdmin && (
                    <span className="text-xs text-[var(--text-tertiary)]">Click to edit</span>
                  )}
                </div>
                <div className="space-y-2">
                  {selectedAgent.confidenceStats.map((stat) => (
                    <div
                      key={stat.domain}
                      className={`flex items-center justify-between p-3 rounded-lg bg-[var(--bg-tertiary)] ${
                        isSuperAdmin ? "cursor-pointer hover:bg-[var(--bg-secondary)]" : ""
                      }`}
                      onClick={() =>
                        isSuperAdmin &&
                        setEditingConfidence({
                          agentName: selectedAgent.name,
                          domain: stat.domain,
                          confidence: stat.confidence,
                        })
                      }
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">{stat.domain}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {stat.successCount} success / {stat.failureCount} failures
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-semibold text-[var(--text-primary)]">
                          {(stat.confidence * 100).toFixed(0)}%
                        </p>
                        <div className="w-24 h-2 bg-[var(--bg-secondary)] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent-primary)] rounded-full transition-all"
                            style={{ width: `${stat.confidence * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Turns */}
            {selectedAgent.recentTurns.length > 0 && (
              <div>
                <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">
                  Recent Activity
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedAgent.recentTurns.map((turn) => (
                    <div
                      key={turn.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-tertiary)] text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            turn.status === "completed"
                              ? "success"
                              : turn.status === "failed"
                              ? "error"
                              : "default"
                          }
                        >
                          {turn.status}
                        </Badge>
                        <span className="text-[var(--text-secondary)]">
                          {turn.id.slice(0, 8)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-[var(--text-tertiary)]">
                          {turn.durationMs ? `${turn.durationMs}ms` : "-"}
                        </span>
                        <span className="text-xs text-[var(--text-tertiary)] ml-2">
                          {new Date(turn.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Edit Confidence Modal */}
      <Modal
        isOpen={!!editingConfidence}
        onClose={() => setEditingConfidence(null)}
        title="Edit Confidence"
        size="sm"
      >
        {editingConfidence && (
          <div className="space-y-4">
            <div>
              <p className="text-sm text-[var(--text-secondary)] mb-1">Agent</p>
              <p className="font-medium text-[var(--text-primary)]">{editingConfidence.agentName}</p>
            </div>
            <div>
              <p className="text-sm text-[var(--text-secondary)] mb-1">Domain</p>
              <p className="font-medium text-[var(--text-primary)]">{editingConfidence.domain}</p>
            </div>
            <div>
              <label className="text-sm text-[var(--text-secondary)] mb-1 block">
                Confidence (0-100%)
              </label>
              <Input
                type="number"
                min="0"
                max="100"
                value={Math.round(editingConfidence.confidence * 100)}
                onChange={(e) =>
                  setEditingConfidence({
                    ...editingConfidence,
                    confidence: Math.min(100, Math.max(0, Number(e.target.value))) / 100,
                  })
                }
              />
              <div className="mt-2 w-full h-2 bg-[var(--bg-tertiary)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)] rounded-full transition-all"
                  style={{ width: `${editingConfidence.confidence * 100}%` }}
                />
              </div>
            </div>
            <div className="flex gap-2 pt-4">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => setEditingConfidence(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                className="flex-1"
                onClick={handleSaveConfidence}
                disabled={savingConfidence}
              >
                {savingConfidence ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AppLayout>
  );
}
