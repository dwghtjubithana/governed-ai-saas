'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { AppLayout, PageHeader } from '@/components/AppLayout';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Input } from '@/components/ui/Input';
import { SkeletonCard } from '@/components/ui/Skeleton';
import {
  getAgents,
  getAgentSummary,
  getAgentDetails,
  updateAgentConfidence,
  getLLMSettings,
  getUsageByProvider,
  getProviderKeys,
  getProviderHealthStatus,
  setProviderKey,
  deleteProviderKey,
  toggleProvider,
  getLoadBalancerWeights,
  updateLoadBalancerWeights,
  toggleLoadBalancing,
  migrateEnvKeysToDb,
  getProviderPerformance,
  getProviderUsage,
  testProviderKey,
  AgentStats,
  AgentDetails,
  AgentPerformanceSummary,
  LLMProviderConfig,
  ProviderKeyStatus,
  ProviderUsageSummary,
  ProviderHealthResponse,
  LoadBalancerWeights,
  ProviderWeight,
  ProviderPerformanceResponse,
  ProviderUsageResponse,
  ProviderKeyTestResult,
} from '@/lib/admin-api';

// ============================================================================
// Types
// ============================================================================

type TabId = 'overview' | 'agents' | 'providers' | 'performance';

interface TabConfig {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

// ============================================================================
// Tab Configuration
// ============================================================================

const tabs: TabConfig[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    id: 'agents',
    label: 'Agents',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
      </svg>
    ),
  },
  {
    id: 'providers',
    label: 'Providers & Keys',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
      </svg>
    ),
  },
  {
    id: 'performance',
    label: 'Performance',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
];

// ============================================================================
// Helper to get weight from ProviderWeight array
// ============================================================================

function getWeightForProvider(weights: ProviderWeight[], provider: string): number {
  const found = weights.find((w) => w.provider === provider);
  return found?.weight ?? 0;
}

// ============================================================================
// Main Page Component
// ============================================================================

export default function AIManagementPage() {
  const { token, isAdmin, isSuperAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Agent state
  const [agents, setAgents] = useState<AgentStats[]>([]);
  const [agentSummary, setAgentSummary] = useState<AgentPerformanceSummary | null>(null);
  const [llmSettings, setLlmSettings] = useState<LLMProviderConfig[]>([]);
  const [providerUsage, setProviderUsage] = useState<ProviderUsageResponse | null>(null);
  const [providerUsageSummary, setProviderUsageSummary] = useState<ProviderUsageSummary[]>([]);
  const [usageDays, setUsageDays] = useState<number>(7);

  // Provider state
  const [providerKeys, setProviderKeys] = useState<ProviderKeyStatus[]>([]);
  const [loadBalancerWeights, setLoadBalancerWeights] = useState<LoadBalancerWeights | null>(null);
  const [providerHealth, setProviderHealth] = useState<ProviderHealthResponse | null>(null);

  // Performance state
  const [performanceData, setPerformanceData] = useState<ProviderPerformanceResponse | null>(null);
  const [performancePeriod, setPerformancePeriod] = useState<number>(7);

  // Modal state
  const [selectedAgent, setSelectedAgent] = useState<AgentDetails | null>(null);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [editingProvider, setEditingProvider] = useState<string | null>(null);
  const [newApiKey, setNewApiKey] = useState('');
  const [editingWeight, setEditingWeight] = useState<boolean>(false);
  const [newWeights, setNewWeights] = useState<{ anthropic: number; openai: number; gemini: number }>({
    anthropic: 50,
    openai: 40,
    gemini: 10,
  });
  const [editingConfidence, setEditingConfidence] = useState<string | null>(null);
  const [editingConfidenceDomain, setEditingConfidenceDomain] = useState<string>('default');
  const [newConfidence, setNewConfidence] = useState('');

  // Provider key testing state
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ProviderKeyTestResult>>({});

  // Redirect if not admin
  useEffect(() => {
    if (!authLoading && !isAdmin && !isSuperAdmin) {
      router.push('/dashboard');
    }
  }, [authLoading, isAdmin, isSuperAdmin, router]);

  const loadAgentData = useCallback(async () => {
    if (!token) return;
    const [agentsRes, summaryRes, settingsRes, usageRes, usageSummaryRes] = await Promise.all([
      getAgents(token),
      getAgentSummary(token),
      getLLMSettings(token),
      getProviderUsage(token, usageDays),
      getUsageByProvider(token, usageDays),
    ]);
    setAgents(agentsRes);
    setAgentSummary(summaryRes);
    setLlmSettings(settingsRes);
    setProviderUsage(usageRes);
    setProviderUsageSummary(usageSummaryRes);
  }, [token, usageDays]);

  const loadProviderData = useCallback(async () => {
    if (!token) return;
    const [keysRes, weightsRes, healthRes] = await Promise.all([
      getProviderKeys(token),
      getLoadBalancerWeights(token),
      getProviderHealthStatus(token),
    ]);
    setProviderKeys(keysRes);
    setLoadBalancerWeights(weightsRes);
    setProviderHealth(healthRes);

    // Initialize weight editor with current values
    if (weightsRes?.baseWeights) {
      setNewWeights({
        anthropic: getWeightForProvider(weightsRes.baseWeights, 'anthropic'),
        openai: getWeightForProvider(weightsRes.baseWeights, 'openai'),
        gemini: getWeightForProvider(weightsRes.baseWeights, 'gemini'),
      });
    }
  }, [token]);

  const loadPerformanceData = useCallback(async () => {
    if (!token) return;
    const perfRes = await getProviderPerformance(token, performancePeriod);
    setPerformanceData(perfRes);
  }, [token, performancePeriod]);

  // Load all data on mount
  const loadAllData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        loadAgentData(),
        loadProviderData(),
        loadPerformanceData(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [token, loadAgentData, loadProviderData, loadPerformanceData]);

  useEffect(() => {
    if (token) {
      loadAllData();
    }
  }, [token, loadAllData]);

  useEffect(() => {
    if (token) {
      loadAgentData();
    }
  }, [token, usageDays, loadAgentData]);

  // Reload performance data when period changes
  useEffect(() => {
    if (token) {
      loadPerformanceData();
    }
  }, [performancePeriod, loadPerformanceData, token]);

  const handleViewAgentDetails = async (agentName: string) => {
    if (!token) return;
    try {
      const details = await getAgentDetails(token, agentName);
      setSelectedAgent(details);
      setShowAgentModal(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agent details');
    }
  };

  const handleUpdateConfidence = async (agentName: string, domain: string, confidence: number) => {
    if (!token) return;
    try {
      await updateAgentConfidence(token, agentName, domain, confidence);
      await loadAgentData();
      setEditingConfidence(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update confidence');
    }
  };

  const handleSetApiKey = async (provider: string) => {
    if (!token || !newApiKey.trim()) return;
    try {
      await setProviderKey(token, provider, newApiKey);
      await loadProviderData();
      setShowKeyModal(false);
      setEditingProvider(null);
      setNewApiKey('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set API key');
    }
  };

  const handleDeleteApiKey = async (provider: string) => {
    if (!token) return;
    if (!confirm(`Are you sure you want to delete the API key for ${provider}?`)) return;
    try {
      await deleteProviderKey(token, provider);
      await loadProviderData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete API key');
    }
  };

  const handleToggleProvider = async (provider: string, enabled: boolean) => {
    if (!token) return;
    try {
      await toggleProvider(token, provider, enabled);
      await loadProviderData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle provider');
    }
  };

  const handleUpdateWeights = async () => {
    if (!token) return;
    try {
      await updateLoadBalancerWeights(token, newWeights);
      await loadProviderData();
      setEditingWeight(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update weights');
    }
  };

  const handleToggleLoadBalancer = async (enabled: boolean) => {
    if (!token) return;
    try {
      await toggleLoadBalancing(token, enabled);
      await loadProviderData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle load balancer');
    }
  };

  const handleMigrateKeys = async () => {
    if (!token) return;
    try {
      await migrateEnvKeysToDb(token);
      await loadProviderData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to migrate keys');
    }
  };

  const handleTestKey = async (provider: string) => {
    if (!token) return;
    setTestingProvider(provider);
    try {
      const result = await testProviderKey(token, provider);
      setTestResults((prev) => ({ ...prev, [provider]: result }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          provider,
          success: false,
          message: err instanceof Error ? err.message : 'Test failed',
          latencyMs: 0,
          testedAt: new Date().toISOString(),
        },
      }));
    } finally {
      setTestingProvider(null);
    }
  };

  if (authLoading || loading) {
    return (
      <AppLayout>
        <PageHeader
          title="AI Management"
          description="Manage agents, providers, and monitor AI system performance"
        />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
        <Card className="h-64 animate-pulse" padding="lg">
          <div className="space-y-4">
            <div className="h-4 bg-[var(--bg-tertiary)] rounded w-1/4" />
            <div className="h-32 bg-[var(--bg-tertiary)] rounded" />
          </div>
        </Card>
      </AppLayout>
    );
  }

  if (!isAdmin && !isSuperAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="AI Management"
        description="Manage agents, providers, and monitor AI system performance"
      />

      {/* Error Alert */}
      {error && (
        <Card className="mb-6 border-[var(--accent-error)]/30 bg-[var(--accent-error)]/5">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-[var(--accent-error)]/10">
              <svg className="w-5 h-5 text-[var(--accent-error)]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <span className="flex-1 text-[var(--accent-error)]">{error}</span>
            <Button variant="ghost" size="sm" onClick={() => setError(null)}>
              Dismiss
            </Button>
          </div>
        </Card>
      )}

      {/* Tab Navigation */}
      <div className="border-b border-[var(--border-subtle)] mb-6">
        <nav className="-mb-px flex space-x-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`
                flex items-center gap-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors
                ${activeTab === tab.id
                  ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-default)]'
                }
              `}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="min-h-[600px]">
        {activeTab === 'overview' && (
          <OverviewTab
            agentSummary={agentSummary}
            providerKeys={providerKeys}
            loadBalancerWeights={loadBalancerWeights}
            performanceData={performanceData}
            providerUsage={providerUsage}
            providerUsageSummary={providerUsageSummary}
            usageDays={usageDays}
            onUsageDaysChange={setUsageDays}
            onRefresh={loadAllData}
          />
        )}
        {activeTab === 'agents' && (
          <AgentsTab
            agents={agents}
            agentSummary={agentSummary}
            llmSettings={llmSettings}
            providerUsage={providerUsage}
            editingConfidence={editingConfidence}
            editingConfidenceDomain={editingConfidenceDomain}
            newConfidence={newConfidence}
            onViewDetails={handleViewAgentDetails}
            onEditConfidence={(name, domain) => {
              setEditingConfidence(name);
              setEditingConfidenceDomain(domain);
            }}
            onConfidenceChange={setNewConfidence}
            onUpdateConfidence={handleUpdateConfidence}
            onCancelEdit={() => setEditingConfidence(null)}
            onRefresh={loadAgentData}
          />
        )}
        {activeTab === 'providers' && (
          <ProvidersTab
            providerKeys={providerKeys}
            loadBalancerWeights={loadBalancerWeights}
            providerHealth={providerHealth}
            editingWeight={editingWeight}
            newWeights={newWeights}
            testingProvider={testingProvider}
            testResults={testResults}
            onToggleProvider={handleToggleProvider}
            onDeleteKey={handleDeleteApiKey}
            onMigrateKeys={handleMigrateKeys}
            onSetKey={(provider) => {
              setEditingProvider(provider);
              setShowKeyModal(true);
            }}
            onTestKey={handleTestKey}
            onEditWeights={() => setEditingWeight(true)}
            onWeightsChange={setNewWeights}
            onUpdateWeights={handleUpdateWeights}
            onCancelWeightEdit={() => setEditingWeight(false)}
            onToggleLoadBalancer={handleToggleLoadBalancer}
            onRefresh={loadProviderData}
          />
        )}
        {activeTab === 'performance' && (
          <PerformanceTab
            performanceData={performanceData}
            period={performancePeriod}
            onPeriodChange={setPerformancePeriod}
            onRefresh={loadPerformanceData}
          />
        )}
      </div>

      {/* Agent Details Modal */}
      <Modal
        isOpen={showAgentModal && selectedAgent !== null}
        onClose={() => {
          setShowAgentModal(false);
          setSelectedAgent(null);
        }}
        title={selectedAgent?.name || 'Agent Details'}
        size="lg"
      >
        {selectedAgent && <AgentDetailsContent agent={selectedAgent} />}
      </Modal>

      {/* Set API Key Modal */}
      <Modal
        isOpen={showKeyModal && editingProvider !== null}
        onClose={() => {
          setShowKeyModal(false);
          setEditingProvider(null);
          setNewApiKey('');
        }}
        title={`Set ${editingProvider || ''} API Key`}
        size="sm"
      >
        <div className="space-y-4">
          <Input
            type="password"
            label="API Key"
            value={newApiKey}
            onChange={(e) => setNewApiKey(e.target.value)}
            placeholder="sk-..."
          />
          <p className="text-sm text-[var(--text-tertiary)]">
            The key will be encrypted before storage.
          </p>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setShowKeyModal(false);
                setEditingProvider(null);
                setNewApiKey('');
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => editingProvider && handleSetApiKey(editingProvider)}
              disabled={!newApiKey.trim()}
            >
              Save Key
            </Button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  );
}

// ============================================================================
// Overview Tab Component
// ============================================================================

interface OverviewTabProps {
  agentSummary: AgentPerformanceSummary | null;
  providerKeys: ProviderKeyStatus[];
  loadBalancerWeights: LoadBalancerWeights | null;
  performanceData: ProviderPerformanceResponse | null;
  providerUsage: ProviderUsageResponse | null;
  providerUsageSummary: ProviderUsageSummary[];
  usageDays: number;
  onUsageDaysChange: (days: number) => void;
  onRefresh: () => void;
}

function OverviewTab({
  agentSummary,
  providerKeys,
  loadBalancerWeights,
  performanceData,
  providerUsage,
  providerUsageSummary,
  usageDays,
  onUsageDaysChange,
  onRefresh,
}: OverviewTabProps) {
  const enabledProviders = providerKeys.filter((p) => p.enabled && p.isConfigured).length;
  const totalProviders = providerKeys.length;

  const usageProviders = providerUsage?.providers ?? [];
  const maxTokens = usageProviders.length > 0
    ? Math.max(...usageProviders.map((u) => u.tokens))
    : 0;
  const providerColors: Record<string, string> = {
    anthropic: 'bg-orange-500',
    openai: 'bg-green-500',
    gemini: 'bg-blue-500',
  };
  const totalCostUsd = providerUsageSummary.reduce((sum, u) => sum + (u.estimatedCostUsd || 0), 0);

  // Calculate overall success rate from performance data
  const overallSuccessRate = performanceData?.providers && performanceData.providers.length > 0
    ? performanceData.providers.reduce((acc, s) => acc + s.successRate, 0) / performanceData.providers.length
    : 0;

  // Calculate overall average latency
  const avgLatency = performanceData?.providers && performanceData.providers.length > 0
    ? performanceData.providers.reduce((acc, s) => acc + s.avgLatencyMs, 0) / performanceData.providers.length
    : 0;

  return (
    <div className="space-y-6">
      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Agents Card */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Total Turns</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {agentSummary?.totalTurns?.toLocaleString() ?? '-'}
              </p>
            </div>
            <div className="p-3 bg-indigo-100 dark:bg-indigo-900/30 rounded-full">
              <svg className="w-6 h-6 text-indigo-600 dark:text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
          </div>
          <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {agentSummary?.totalTokensUsed?.toLocaleString() ?? 0} total tokens
          </div>
        </div>

        {/* Providers Card */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Active Providers</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {enabledProviders} / {totalProviders}
              </p>
            </div>
            <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-full">
              <svg className="w-6 h-6 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2" />
              </svg>
            </div>
          </div>
          <div className="mt-2 text-sm">
            {loadBalancerWeights?.enabled ? (
              <span className="text-green-600 dark:text-green-400">Load balancing enabled</span>
            ) : (
              <span className="text-yellow-600 dark:text-yellow-400">Load balancing disabled</span>
            )}
          </div>
        </div>

        {/* Success Rate Card */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Success Rate (7d)</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {overallSuccessRate > 0 ? `${overallSuccessRate.toFixed(1)}%` : '-'}
              </p>
            </div>
            <div className={`p-3 rounded-full ${overallSuccessRate >= 95 ? 'bg-green-100 dark:bg-green-900/30' : overallSuccessRate >= 80 ? 'bg-yellow-100 dark:bg-yellow-900/30' : 'bg-red-100 dark:bg-red-900/30'}`}>
              <svg className={`w-6 h-6 ${overallSuccessRate >= 95 ? 'text-green-600 dark:text-green-400' : overallSuccessRate >= 80 ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-600 dark:text-red-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Based on all providers
          </div>
        </div>

        {/* Avg Response Time Card */}
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">Avg Response Time</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {avgLatency > 0 ? `${Math.round(avgLatency)}ms` : '-'}
              </p>
            </div>
            <div className="p-3 bg-blue-100 dark:bg-blue-900/30 rounded-full">
              <svg className="w-6 h-6 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
          </div>
          <div className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Across all providers
          </div>
        </div>
      </div>

      {/* Provider Status Overview */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Provider Status</h3>
          <button
            onClick={onRefresh}
            className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Refresh
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {providerKeys.map((provider) => {
            const baseWeight = getWeightForProvider(loadBalancerWeights?.baseWeights ?? [], provider.provider);
            const effectiveWeight = getWeightForProvider(loadBalancerWeights?.effectiveWeights ?? [], provider.provider);

            return (
              <div
                key={provider.provider}
                className={`p-4 rounded-lg border ${
                  provider.enabled && provider.isConfigured
                    ? 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/10'
                    : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-medium text-gray-900 dark:text-white capitalize">
                    {provider.provider}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full ${
                      provider.enabled && provider.isConfigured
                        ? 'bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300'
                        : !provider.isConfigured
                        ? 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                        : 'bg-yellow-100 dark:bg-yellow-900/50 text-yellow-700 dark:text-yellow-300'
                    }`}
                  >
                    {provider.enabled && provider.isConfigured ? 'Active' : !provider.isConfigured ? 'No Key' : 'Disabled'}
                  </span>
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  <div className="flex justify-between">
                    <span>Base Weight:</span>
                    <span>{baseWeight}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Effective:</span>
                    <span>{effectiveWeight.toFixed(1)}%</span>
                  </div>
                </div>
                {loadBalancerWeights?.enabled && (
                  <div className="mt-2 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 dark:bg-indigo-400 transition-all duration-300"
                      style={{ width: `${effectiveWeight}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Provider Usage */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Provider Usage</h3>
          <div className="flex gap-1">
            {[1, 7, 30].map((days) => (
              <button
                key={days}
                onClick={() => onUsageDaysChange(days)}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${
                  usageDays === days
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
                }`}
              >
                {days === 1 ? '24h' : `${days}d`}
              </button>
            ))}
          </div>
        </div>
        {usageProviders.length > 0 ? (
          <div className="space-y-4">
            {usageProviders.map((usage) => {
              const barWidth = maxTokens > 0 ? (usage.tokens / maxTokens) * 100 : 0;
              const barColor = providerColors[usage.provider] ?? 'bg-gray-500';
              return (
                <div key={usage.provider} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${barColor}`} />
                      <span className="text-sm font-medium text-gray-900 dark:text-white capitalize">
                        {usage.provider}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-400">
                      <span>{usage.requests.toLocaleString()} requests</span>
                      <span>{usage.tokens.toLocaleString()} tokens</span>
                      <span className="font-medium text-gray-900 dark:text-white">
                        {usage.percentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor} transition-all duration-300`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <div className="pt-2 border-t border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-gray-500 dark:text-gray-400">
                Total tokens: {providerUsage?.totalTokens.toLocaleString() ?? 0}
              </span>
              <span className="text-gray-500 dark:text-gray-400">
                Total requests: {providerUsage?.totalRequests.toLocaleString() ?? 0}
              </span>
              <span className="font-medium text-gray-900 dark:text-white">
                Estimated cost: ${totalCostUsd.toFixed(2)}
              </span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
            No provider usage data for this period
          </p>
        )}
      </div>

      {/* Agent Activity Summary */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
          Agent Activity Summary
        </h3>
        {agentSummary ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-gray-500 dark:text-gray-400">Total Turns</p>
              <p className="text-xl font-semibold text-gray-900 dark:text-white">{agentSummary.totalTurns?.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-gray-400">Total Tokens Used</p>
              <p className="text-xl font-semibold text-gray-900 dark:text-white">{agentSummary.totalTokensUsed?.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-gray-400">Avg Duration</p>
              <p className="text-xl font-semibold text-gray-900 dark:text-white">{agentSummary.averages?.durationMs?.toFixed(0)}ms</p>
            </div>
            <div>
              <p className="text-gray-500 dark:text-gray-400">Avg Tokens/Turn</p>
              <p className="text-xl font-semibold text-gray-900 dark:text-white">{agentSummary.averages?.tokensPerTurn?.toFixed(0)}</p>
            </div>
          </div>
        ) : (
          <p className="text-gray-500 dark:text-gray-400">No agent data available</p>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// Agents Tab Component
// ============================================================================

interface AgentsTabProps {
  agents: AgentStats[];
  agentSummary: AgentPerformanceSummary | null;
  llmSettings: LLMProviderConfig[];
  providerUsage: ProviderUsageResponse | null;
  editingConfidence: string | null;
  editingConfidenceDomain: string;
  newConfidence: string;
  onViewDetails: (name: string) => void;
  onEditConfidence: (name: string, domain: string) => void;
  onConfidenceChange: (value: string) => void;
  onUpdateConfidence: (name: string, domain: string, confidence: number) => void;
  onCancelEdit: () => void;
  onRefresh: () => void;
}

function AgentsTab({
  agents,
  agentSummary,
  llmSettings,
  providerUsage,
  editingConfidence,
  editingConfidenceDomain,
  newConfidence,
  onViewDetails,
  onEditConfidence,
  onConfidenceChange,
  onUpdateConfidence,
  onCancelEdit,
  onRefresh,
}: AgentsTabProps) {
  return (
    <div className="space-y-6">
      {/* Summary Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Active Agents</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{agents.length}</p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Total Turns</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{agentSummary?.totalTurns?.toLocaleString() ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Total Tokens Used</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{agentSummary?.totalTokensUsed?.toLocaleString() ?? 0}</p>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">Avg Duration</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{agentSummary?.averages?.durationMs?.toFixed(0) ?? 0}ms</p>
        </div>
      </div>

      {/* Provider Usage */}
      {providerUsage && providerUsage.providers.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Provider Usage Distribution</h3>
          <div className="space-y-3">
            {providerUsage.providers.map((usage) => (
              <div key={usage.provider} className="flex items-center gap-4">
                <span className="w-24 text-sm font-medium text-gray-700 dark:text-gray-300 capitalize">{usage.provider}</span>
                <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 dark:bg-indigo-400"
                    style={{ width: `${usage.percentage}%` }}
                  />
                </div>
                <span className="w-32 text-sm text-gray-600 dark:text-gray-400 text-right">
                  {usage.requests.toLocaleString()} ({usage.percentage.toFixed(1)}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* LLM Settings */}
      {llmSettings.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">LLM Configuration</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {llmSettings.filter((s) => s.enabled).map((setting) => (
              <div key={setting.provider} className="p-3 bg-gray-50 dark:bg-gray-900/50 rounded-lg">
                <p className="font-medium text-gray-900 dark:text-white capitalize">{setting.provider}</p>
                <p className="text-sm text-gray-600 dark:text-gray-400">Model: {setting.defaultModel}</p>
                <p className="text-sm text-gray-600 dark:text-gray-400">Max Tokens: {setting.maxTokensPerRequest?.toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Agents List */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">All Agents</h3>
          <button
            onClick={onRefresh}
            className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Refresh
          </button>
        </div>
        <div className="divide-y divide-gray-200 dark:divide-gray-700">
          {agents.map((agent) => (
            <div key={agent.name} className="p-4 hover:bg-gray-50 dark:hover:bg-gray-750">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <h4 className="font-medium text-gray-900 dark:text-white">{agent.name}</h4>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{agent.description}</p>
                  <div className="flex items-center gap-4 mt-2 text-sm text-gray-600 dark:text-gray-400">
                    <span>Turns: {agent.totalTurns?.toLocaleString()}</span>
                    <span>Success: {agent.successfulTurns} / {agent.totalTurns}</span>
                    <span>Avg Time: {agent.avgResponseTimeMs?.toFixed(0)}ms</span>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {/* Confidence Editor */}
                  {agent.confidenceStats && agent.confidenceStats.length > 0 && (
                    <div className="text-center">
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Confidence</p>
                      {editingConfidence === agent.name ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            max="1"
                            step="0.05"
                            value={newConfidence}
                            onChange={(e) => onConfidenceChange(e.target.value)}
                            className="w-16 px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                          />
                          <button
                            onClick={() => onUpdateConfidence(agent.name, editingConfidenceDomain, parseFloat(newConfidence))}
                            className="text-green-600 hover:text-green-700"
                          >
                            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          </button>
                          <button onClick={onCancelEdit} className="text-gray-400 hover:text-gray-600">
                            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                            </svg>
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            const defaultStat = agent.confidenceStats.find((c) => c.domain === 'default') || agent.confidenceStats[0];
                            onEditConfidence(agent.name, defaultStat.domain);
                            onConfidenceChange(String(defaultStat.confidence));
                          }}
                          className="px-3 py-1 text-sm font-medium bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white rounded hover:bg-gray-200 dark:hover:bg-gray-600"
                        >
                          {(agent.confidenceStats.find((c) => c.domain === 'default') || agent.confidenceStats[0])?.confidence?.toFixed(2)}
                        </button>
                      )}
                    </div>
                  )}
                  {/* View Details Button */}
                  <button
                    onClick={() => onViewDetails(agent.name)}
                    className="px-3 py-1.5 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700"
                  >
                    Details
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Providers Tab Component
// ============================================================================

interface ProvidersTabProps {
  providerKeys: ProviderKeyStatus[];
  loadBalancerWeights: LoadBalancerWeights | null;
  providerHealth: ProviderHealthResponse | null;
  editingWeight: boolean;
  newWeights: { anthropic: number; openai: number; gemini: number };
  testingProvider: string | null;
  testResults: Record<string, ProviderKeyTestResult>;
  onToggleProvider: (provider: string, enabled: boolean) => void;
  onDeleteKey: (provider: string) => void;
  onMigrateKeys: () => void;
  onSetKey: (provider: string) => void;
  onTestKey: (provider: string) => void;
  onEditWeights: () => void;
  onWeightsChange: (weights: { anthropic: number; openai: number; gemini: number }) => void;
  onUpdateWeights: () => void;
  onCancelWeightEdit: () => void;
  onToggleLoadBalancer: (enabled: boolean) => void;
  onRefresh: () => void;
}

function ProvidersTab({
  providerKeys,
  loadBalancerWeights,
  providerHealth,
  editingWeight,
  newWeights,
  testingProvider,
  testResults,
  onToggleProvider,
  onDeleteKey,
  onMigrateKeys,
  onSetKey,
  onTestKey,
  onEditWeights,
  onWeightsChange,
  onUpdateWeights,
  onCancelWeightEdit,
  onToggleLoadBalancer,
  onRefresh,
}: ProvidersTabProps) {
  const hasLegacyEnvKeys =
    providerHealth?.migrationRequired ?? providerKeys.some((p) => p.hasEnvKey);
  const getProviderWarning = (provider: string): string | undefined => {
    const ph = providerHealth?.providers.find((p) => p.provider === provider);
    return ph?.warning;
  };

  return (
    <div className="space-y-6">
      {/* Migration Warning */}
      {hasLegacyEnvKeys && (
        <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
          <div className="flex items-start gap-3">
            <svg className="w-5 h-5 text-yellow-600 dark:text-yellow-400 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            <div>
              <h4 className="font-medium text-yellow-800 dark:text-yellow-200">Legacy Environment Keys Detected</h4>
              <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
                Some provider keys are configured via environment variables. Migrate them to encrypted database storage for better security.
              </p>
              <button
                onClick={onMigrateKeys}
                className="mt-2 px-3 py-1.5 text-sm bg-yellow-600 text-white rounded hover:bg-yellow-700"
              >
                Migrate All Keys to Database
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Load Balancer Controls */}
      <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Load Balancer</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Distribute requests across providers based on weights
            </p>
          </div>
          <button
            onClick={() => onToggleLoadBalancer(!loadBalancerWeights?.enabled)}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              loadBalancerWeights?.enabled
                ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 hover:bg-green-200'
                : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
            }`}
          >
            {loadBalancerWeights?.enabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {loadBalancerWeights?.enabled && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-medium text-gray-900 dark:text-white">Weight Distribution</h4>
              {!editingWeight && (
                <button
                  onClick={onEditWeights}
                  className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Edit Weights
                </button>
              )}
            </div>

            {editingWeight ? (
              <div className="space-y-4">
                {(['anthropic', 'openai', 'gemini'] as const).map((provider) => (
                  <div key={provider} className="flex items-center gap-4">
                    <span className="w-24 text-sm font-medium text-gray-700 dark:text-gray-300 capitalize">{provider}</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={newWeights[provider]}
                      onChange={(e) => onWeightsChange({ ...newWeights, [provider]: parseInt(e.target.value) })}
                      className="flex-1"
                    />
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={newWeights[provider]}
                      onChange={(e) => onWeightsChange({ ...newWeights, [provider]: parseInt(e.target.value) })}
                      className="w-16 px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                    <span className="text-gray-500">%</span>
                  </div>
                ))}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    onClick={onCancelWeightEdit}
                    className="px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={onUpdateWeights}
                    className="px-4 py-2 text-sm bg-indigo-600 text-white rounded hover:bg-indigo-700"
                  >
                    Save Weights
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {loadBalancerWeights?.baseWeights?.map((pw) => {
                  const effectiveWeight = getWeightForProvider(loadBalancerWeights.effectiveWeights ?? [], pw.provider);
                  return (
                    <div key={pw.provider} className="flex items-center gap-4">
                      <span className="w-24 text-sm font-medium text-gray-700 dark:text-gray-300 capitalize">{pw.provider}</span>
                      <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden relative">
                        <div
                          className="h-full bg-gray-400 dark:bg-gray-500 absolute"
                          style={{ width: `${pw.weight}%` }}
                        />
                        <div
                          className="h-full bg-indigo-500 dark:bg-indigo-400 absolute"
                          style={{ width: `${effectiveWeight}%` }}
                        />
                      </div>
                      <span className="w-32 text-sm text-gray-600 dark:text-gray-400 text-right">
                        {pw.weight}% → {effectiveWeight.toFixed(1)}%
                      </span>
                    </div>
                  );
                })}
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Gray bar = base weight, Blue bar = effective weight (after health adjustments)
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Provider Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {providerKeys.map((provider) => (
          <div
            key={provider.provider}
            className={`bg-white dark:bg-gray-800 rounded-lg border ${
              provider.enabled && provider.isConfigured
                ? 'border-green-200 dark:border-green-800'
                : 'border-gray-200 dark:border-gray-700'
            } p-6`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white capitalize">
                {provider.provider}
              </h3>
              <span
                className={`px-2 py-1 text-xs rounded-full ${
                  provider.enabled && provider.isConfigured
                    ? 'bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300'
                    : !provider.isConfigured
                    ? 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'
                    : 'bg-yellow-100 dark:bg-yellow-900/50 text-yellow-700 dark:text-yellow-300'
                }`}
              >
                {provider.enabled && provider.isConfigured ? 'Active' : !provider.isConfigured ? 'No Key' : 'Disabled'}
              </span>
            </div>

            <div className="space-y-2 text-sm mb-4">
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">Configured:</span>
                <span className="text-gray-900 dark:text-white">{provider.isConfigured ? 'Yes' : 'No'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">Has Env Key:</span>
                <span className="text-gray-900 dark:text-white">{provider.hasEnvKey ? 'Yes' : 'No'}</span>
              </div>
              {getProviderWarning(provider.provider) && (
                <div className="text-xs text-yellow-600 dark:text-yellow-400 pt-1">
                  {getProviderWarning(provider.provider)}
                </div>
              )}
            </div>

            {/* Test Results Display */}
            {testResults[provider.provider] && (
              <div
                className={`mb-4 p-3 rounded-lg text-sm ${
                  testResults[provider.provider].success
                    ? 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800'
                    : 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {testResults[provider.provider].success ? (
                    <svg className="w-4 h-4 text-green-600 dark:text-green-400" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4 text-red-600 dark:text-red-400" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  )}
                  <span className={testResults[provider.provider].success ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}>
                    {testResults[provider.provider].message}
                  </span>
                </div>
                {testResults[provider.provider].latencyMs > 0 && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Response time: {testResults[provider.provider].latencyMs}ms
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {/* Toggle Enable/Disable */}
              {provider.isConfigured && (
                <button
                  onClick={() => onToggleProvider(provider.provider, !provider.enabled)}
                  className={`px-3 py-1.5 text-sm rounded ${
                    provider.enabled
                      ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300 hover:bg-yellow-200'
                      : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 hover:bg-green-200'
                  }`}
                >
                  {provider.enabled ? 'Disable' : 'Enable'}
                </button>
              )}

              {/* Set/Update Key */}
              <button
                onClick={() => onSetKey(provider.provider)}
                className="px-3 py-1.5 text-sm bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded hover:bg-indigo-200"
              >
                {provider.isConfigured ? 'Update Key' : 'Set Key'}
              </button>

              {/* Test Key */}
              <button
                onClick={() => onTestKey(provider.provider)}
                disabled={testingProvider === provider.provider}
                className="px-3 py-1.5 text-sm bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded hover:bg-purple-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testingProvider === provider.provider ? 'Testing...' : 'Test Key'}
              </button>

              {/* Delete Key */}
              {provider.isConfigured && !provider.hasEnvKey && (
                <button
                  onClick={() => onDeleteKey(provider.provider)}
                  className="px-3 py-1.5 text-sm bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 rounded hover:bg-red-200"
                >
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Refresh Button */}
      <div className="flex justify-end">
        <button
          onClick={onRefresh}
          className="px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
        >
          Refresh Status
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Performance Tab Component
// ============================================================================

interface PerformanceTabProps {
  performanceData: ProviderPerformanceResponse | null;
  period: number;
  onPeriodChange: (days: number) => void;
  onRefresh: () => void;
}

function PerformanceTab({ performanceData, period, onPeriodChange, onRefresh }: PerformanceTabProps) {
  const periods = [
    { value: 1, label: '1 Day' },
    { value: 7, label: '7 Days' },
    { value: 30, label: '30 Days' },
  ];

  return (
    <div className="space-y-6">
      {/* Period Selector */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {periods.map((p) => (
            <button
              key={p.value}
              onClick={() => onPeriodChange(p.value)}
              className={`px-4 py-2 text-sm rounded-lg transition-colors ${
                period === p.value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          onClick={onRefresh}
          className="px-4 py-2 text-sm bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded hover:bg-gray-200"
        >
          Refresh
        </button>
      </div>

      {/* Provider Summary Cards */}
      {performanceData?.providers && performanceData.providers.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {performanceData.providers.map((provider) => (
            <div
              key={provider.provider}
              className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-gray-900 dark:text-white capitalize">{provider.provider}</h3>
                <span
                  className={`px-2 py-1 text-xs rounded-full ${
                    provider.successRate >= 95
                      ? 'bg-green-100 dark:bg-green-900/50 text-green-700 dark:text-green-300'
                      : provider.successRate >= 80
                      ? 'bg-yellow-100 dark:bg-yellow-900/50 text-yellow-700 dark:text-yellow-300'
                      : 'bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300'
                  }`}
                >
                  {provider.successRate.toFixed(1)}% success
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-500 dark:text-gray-400">Requests</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{provider.totalRequests.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-gray-400">Avg Latency</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{provider.avgLatencyMs.toFixed(0)}ms</p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-gray-400">Tokens Used</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{provider.totalTokens?.toLocaleString() ?? '-'}</p>
                </div>
                <div>
                  <p className="text-gray-500 dark:text-gray-400">Fallback Rate</p>
                  <p className="font-semibold text-gray-900 dark:text-white">{provider.fallbackRate?.toFixed(1) ?? 0}%</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Agent-Provider Breakdown Table */}
      {performanceData?.byAgent && performanceData.byAgent.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="font-semibold text-gray-900 dark:text-white">Agent-Provider Breakdown</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900/50">
                <tr>
                  <th className="px-4 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">Agent</th>
                  <th className="px-4 py-3 text-left text-gray-500 dark:text-gray-400 font-medium">Provider</th>
                  <th className="px-4 py-3 text-right text-gray-500 dark:text-gray-400 font-medium">Requests</th>
                  <th className="px-4 py-3 text-right text-gray-500 dark:text-gray-400 font-medium">Avg Latency</th>
                  <th className="px-4 py-3 text-right text-gray-500 dark:text-gray-400 font-medium">Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {performanceData.byAgent.map((row, idx) => (
                  <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-750">
                    <td className="px-4 py-3 text-gray-900 dark:text-white">{row.agentName}</td>
                    <td className="px-4 py-3 text-gray-900 dark:text-white capitalize">{row.provider}</td>
                    <td className="px-4 py-3 text-right text-gray-900 dark:text-white">{row.requestCount.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-gray-900 dark:text-white">{row.avgLatencyMs.toFixed(0)}ms</td>
                    <td className="px-4 py-3 text-right text-gray-900 dark:text-white">{row.totalTokens?.toLocaleString() ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty State */}
      {(!performanceData?.providers || performanceData.providers.length === 0) && (
        <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-12 text-center">
          <svg className="w-12 h-12 text-gray-400 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          <p className="text-gray-500 dark:text-gray-400">No performance data available for this period</p>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Agent Details Content (for Modal)
// ============================================================================

interface AgentDetailsContentProps {
  agent: AgentDetails;
}

function AgentDetailsContent({ agent }: AgentDetailsContentProps) {
  const successRate = agent.totalTurns > 0 ? (agent.successfulTurns / agent.totalTurns) * 100 : 0;

  return (
    <div className="space-y-6">
      <p className="text-[var(--text-secondary)]">{agent.description}</p>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-[var(--bg-tertiary)] rounded-lg p-4">
          <p className="text-sm text-[var(--text-tertiary)]">Total Turns</p>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{agent.totalTurns?.toLocaleString()}</p>
        </div>
        <div className="bg-[var(--bg-tertiary)] rounded-lg p-4">
          <p className="text-sm text-[var(--text-tertiary)]">Success Rate</p>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{successRate.toFixed(1)}%</p>
        </div>
        <div className="bg-[var(--bg-tertiary)] rounded-lg p-4">
          <p className="text-sm text-[var(--text-tertiary)]">Avg Response Time</p>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{agent.avgResponseTimeMs?.toFixed(0)}ms</p>
        </div>
        <div className="bg-[var(--bg-tertiary)] rounded-lg p-4">
          <p className="text-sm text-[var(--text-tertiary)]">Total Tokens</p>
          <p className="text-2xl font-bold text-[var(--text-primary)]">{agent.totalTokensUsed?.toLocaleString()}</p>
        </div>
      </div>

      <div>
        <p className="text-sm text-[var(--text-tertiary)] mb-2">Configuration</p>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-[var(--text-tertiary)]">Provider:</span>{' '}
            <span className="text-[var(--text-primary)] capitalize">{agent.provider}</span>
          </div>
          <div>
            <span className="text-[var(--text-tertiary)]">Model:</span>{' '}
            <span className="text-[var(--text-primary)]">{agent.model}</span>
          </div>
          <div>
            <span className="text-[var(--text-tertiary)]">Temperature:</span>{' '}
            <span className="text-[var(--text-primary)]">{agent.temperature}</span>
          </div>
          <div>
            <span className="text-[var(--text-tertiary)]">Role:</span>{' '}
            <span className="text-[var(--text-primary)]">{agent.role}</span>
          </div>
        </div>
      </div>

      {agent.confidenceStats && agent.confidenceStats.length > 0 && (
        <div>
          <p className="text-sm text-[var(--text-tertiary)] mb-2">Confidence by Domain</p>
          <div className="space-y-2">
            {agent.confidenceStats.map((stat) => (
              <div key={stat.domain} className="flex items-center justify-between p-2 bg-[var(--bg-tertiary)] rounded">
                <span className="text-[var(--text-primary)]">{stat.domain}</span>
                <Badge variant="default">{stat.confidence.toFixed(2)}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {agent.recentTurns && agent.recentTurns.length > 0 && (
        <div>
          <p className="text-sm text-[var(--text-tertiary)] mb-2">Recent Turns</p>
          <div className="space-y-2">
            {agent.recentTurns.slice(0, 5).map((turn) => (
              <div
                key={turn.id}
                className="flex items-center justify-between p-3 bg-[var(--bg-tertiary)] rounded-lg text-sm"
              >
                <div className="flex items-center gap-2">
                  <Badge
                    variant={turn.status === 'completed' ? 'success' : turn.status === 'failed' ? 'error' : 'warning'}
                    size="sm"
                  >
                    {turn.status}
                  </Badge>
                  <span className="text-[var(--text-primary)]">{turn.id.slice(0, 8)}</span>
                </div>
                <div className="flex items-center gap-4 text-[var(--text-tertiary)]">
                  <span>{turn.durationMs?.toFixed(0)}ms</span>
                  <span>{new Date(turn.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
