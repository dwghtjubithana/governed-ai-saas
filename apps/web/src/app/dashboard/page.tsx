"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiBaseUrl, apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader, EmptyState } from "@/components/AppLayout";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Input, Textarea, Select } from "@/components/ui/Input";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Modal, ConfirmModal } from "@/components/ui/Modal";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { io, Socket } from "socket.io-client";

type Organization = { id: string; name: string; slug: string };
type Project = { id: string; name: string; intent: string; organizationId: string };
type Workflow = {
  id: string;
  projectId: string;
  status: string;
  currentPhase: string;
  progress: number;
  createdAt: string;
  project?: { name: string };
};

export default function DashboardPage() {
  const { token } = useAuth();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<"connected" | "connecting" | "offline">("offline");

  // Form states
  const [showNewOrg, setShowNewOrg] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);

  // Delete project states
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deletingProject, setDeletingProject] = useState(false);

  useEffect(() => {
    if (!token) return;

    const load = async () => {
      setError(null);
      setLoading(true);
      try {
        const [orgsData, projectsData] = await Promise.all([
          apiFetch<Organization[]>("/api/v1/organizations", { token }),
          apiFetch<Project[]>("/api/v1/projects", { token }),
        ]);
        setOrgs(orgsData);
        setProjects(projectsData);

        // Get recent workflows for each project
        const workflowPromises = projectsData.slice(0, 5).map(async (proj) => {
          try {
            const workflows = await apiFetch<Workflow[]>(
              `/api/v1/projects/${proj.id}/turns?limit=1`,
              { token }
            );
            return workflows.map((w) => ({ ...w, project: { name: proj.name } }));
          } catch {
            return [];
          }
        });
        const allWorkflows = (await Promise.all(workflowPromises)).flat();
        setWorkflows(allWorkflows);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load data");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token]);

  // WebSocket connection
  useEffect(() => {
    if (!token) return;

    setWsStatus("connecting");
    const socket: Socket = io(`${apiBaseUrl}/ws`, {
      transports: ["websocket", "polling"], // Allow fallback to polling
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });

    socket.on("connect", () => {
      console.log("[WS Dashboard] Connected");
      setWsStatus("connected");
    });
    socket.on("connect_error", (err) => {
      console.error("[WS Dashboard] Connection error:", err.message);
      setWsStatus("offline");
    });
    socket.on("disconnect", (reason) => {
      console.log("[WS Dashboard] Disconnected:", reason);
      setWsStatus("offline");
    });

    return () => {
      socket.disconnect();
    };
  }, [token]);

  const createOrg = async () => {
    if (!token || !orgName) return;
    setCreatingOrg(true);
    try {
      const org = await apiFetch<Organization>("/api/v1/organizations", {
        token,
        method: "POST",
        body: JSON.stringify({ name: orgName }),
      });
      setOrgs((prev) => [org, ...prev]);
      setOrgName("");
      setShowNewOrg(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create organization");
    } finally {
      setCreatingOrg(false);
    }
  };

  const deleteProject = async () => {
    if (!token || !projectToDelete) return;
    setDeletingProject(true);
    try {
      await apiFetch(`/api/v1/projects/${projectToDelete.id}`, {
        token,
        method: "DELETE",
      });
      setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id));
      setProjectToDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project");
    } finally {
      setDeletingProject(false);
    }
  };

  return (
    <AppLayout>
      <PageHeader
        title="Dashboard"
        description="Overview of your AI teams and projects"
        action={
          <div className="flex items-center gap-3">
            <Badge variant={wsStatus === "connected" ? "success" : wsStatus === "connecting" ? "warning" : "default"}>
              <span className={`status-dot ${wsStatus === "connected" ? "status-dot-success" : wsStatus === "connecting" ? "status-dot-warning status-dot-pulse" : ""}`} />
              {wsStatus === "connected" ? "Live" : wsStatus === "connecting" ? "Connecting" : "Offline"}
            </Badge>
            <Link href="/new">
              <Button variant="primary" shimmer>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                New Project
              </Button>
            </Link>
          </div>
        }
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="space-y-8 stagger">
          {/* Quick Stats */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="md" className="border-l-4 border-l-[var(--accent-primary)]">
              <p className="text-sm text-[var(--text-secondary)]">Organizations</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">{orgs.length}</p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-secondary)]">
              <p className="text-sm text-[var(--text-secondary)]">Projects</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">{projects.length}</p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-success)]">
              <p className="text-sm text-[var(--text-secondary)]">Active Workflows</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {workflows.filter((w) => w.status === "running").length}
              </p>
            </Card>
            <Card padding="md" className="border-l-4 border-l-[var(--accent-tertiary)]">
              <p className="text-sm text-[var(--text-secondary)]">Completed</p>
              <p className="text-3xl font-semibold text-[var(--text-primary)] mt-1">
                {workflows.filter((w) => w.status === "completed").length}
              </p>
            </Card>
          </div>

          {/* Recent Projects */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Recent Projects</h2>
              <Link href="/new" className="text-sm text-[var(--accent-primary)] hover:underline">
                View all
              </Link>
            </div>

            {projects.length === 0 ? (
              <EmptyState
                title="No projects yet"
                description="Start your first autonomous AI project to see it here"
                icon={
                  <svg className="w-8 h-8 text-[var(--text-tertiary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                }
                action={
                  <Link href="/new">
                    <Button variant="primary">Create First Project</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {projects.slice(0, 6).map((proj) => (
                  <Card key={proj.id} hover padding="md" className="h-full group">
                    <div className="flex items-start justify-between">
                      <Link href={`/workflows/${proj.id}`} className="flex-1 min-w-0">
                        <h3 className="font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-primary)] transition-colors">{proj.name}</h3>
                        <p className="mt-1 text-sm text-[var(--text-secondary)] line-clamp-2">{proj.intent}</p>
                      </Link>
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setProjectToDelete(proj);
                        }}
                        className="p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10 transition-colors opacity-0 group-hover:opacity-100"
                        title="Delete project"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                    <Link href={`/workflows/${proj.id}`}>
                      <div className="mt-4 flex items-center justify-between">
                        <Badge variant="primary">
                          {orgs.find((o) => o.id === proj.organizationId)?.name || "Unknown"}
                        </Badge>
                        <svg className="w-5 h-5 text-[var(--text-tertiary)] group-hover:text-[var(--accent-primary)] transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </Link>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Organizations */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Organizations</h2>
              <Button variant="ghost" size="sm" onClick={() => setShowNewOrg(true)}>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add
              </Button>
            </div>

            {orgs.length === 0 ? (
              <Card padding="md">
                <p className="text-[var(--text-secondary)] text-center py-4">
                  No organizations yet. Create one to get started.
                </p>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {orgs.map((org) => (
                  <Card key={org.id} padding="md" className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{org.name}</p>
                      <p className="text-xs text-[var(--text-tertiary)]">{org.slug}</p>
                    </div>
                    <Badge variant="success">Active</Badge>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Organization Modal */}
      <Modal
        isOpen={showNewOrg}
        onClose={() => setShowNewOrg(false)}
        title="Create Organization"
        description="Organizations help you group related projects together"
      >
        <div className="space-y-4">
          <Input
            label="Organization Name"
            placeholder="Enter organization name"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setShowNewOrg(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={createOrg} loading={creatingOrg}>
              Create
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Project Confirmation Modal */}
      <ConfirmModal
        isOpen={!!projectToDelete}
        onClose={() => setProjectToDelete(null)}
        onConfirm={deleteProject}
        title="Delete Project"
        message={`Are you sure you want to delete "${projectToDelete?.name}"? This will also delete all associated workflows and cannot be undone.`}
        confirmLabel="Delete Project"
        variant="danger"
        loading={deletingProject}
      />
    </AppLayout>
  );
}
