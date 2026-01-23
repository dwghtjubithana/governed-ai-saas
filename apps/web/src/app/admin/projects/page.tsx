"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCard } from "@/components/ui/Skeleton";
import {
  listProjects,
  getProjectDetails,
  archiveProject,
  restoreProject,
  AdminProject,
  AdminProjectDetail,
} from "@/lib/admin-api";

export default function AdminProjectsPage() {
  const { token, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();

  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");

  // Modal state
  const [selectedProject, setSelectedProject] = useState<AdminProjectDetail | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
    }
  }, [authLoading, isAdmin, router]);

  const loadProjects = useCallback(async () => {
    if (!token || !isAdmin) return;

    setError(null);
    setLoading(true);
    try {
      const data = await listProjects(token, {
        page,
        limit: 20,
        search: search || undefined,
        status: statusFilter || undefined,
      });
      setProjects(data.projects);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, [token, isAdmin, page, search, statusFilter]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, statusFilter]);

  const handleViewProject = async (projectId: string) => {
    if (!token) return;

    setModalLoading(true);
    try {
      const details = await getProjectDetails(token, projectId);
      setSelectedProject(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project details");
    } finally {
      setModalLoading(false);
    }
  };

  const handleArchiveProject = async (projectId: string) => {
    if (!token) return;

    try {
      await archiveProject(token, projectId);
      setSelectedProject(null);
      loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to archive project");
    }
  };

  const handleRestoreProject = async (projectId: string) => {
    if (!token) return;

    try {
      await restoreProject(token, projectId);
      setSelectedProject(null);
      loadProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore project");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge variant="success">Active</Badge>;
      case "archived":
        return <Badge variant="default">Archived</Badge>;
      case "completed":
        return <Badge variant="info">Completed</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="Projects"
        description="View and manage all projects across the system"
      />

      {error && (
        <div className="mb-6 p-4 rounded-lg bg-[var(--accent-error)]/10 border border-[var(--accent-error)]/20">
          <p className="text-sm text-[var(--accent-error)]">{error}</p>
        </div>
      )}

      {/* Filters */}
      <div className="mb-6 flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          <Input
            placeholder="Search by name or intent..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
        <Button variant="secondary" onClick={loadProjects}>
          Refresh
        </Button>
      </div>

      {/* Projects List */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : projects.length === 0 ? (
        <Card padding="lg" className="text-center">
          <p className="text-[var(--text-secondary)]">No projects found</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {projects.map((project) => (
            <Card key={project.id} padding="md" hover className="cursor-pointer" onClick={() => handleViewProject(project.id)}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-medium text-[var(--text-primary)] truncate">
                      {project.name}
                    </h3>
                    {getStatusBadge(project.status)}
                    {project.projectType && (
                      <Badge variant="info" className="text-xs">
                        {project.projectType.replace("_", " ")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] truncate mb-2">
                    {project.intent}
                  </p>
                  <div className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
                    <span>
                      Org: <Link href={`/admin/organizations?search=${project.organization.slug}`} className="text-[var(--accent-primary)] hover:underline" onClick={(e) => e.stopPropagation()}>
                        {project.organization.name}
                      </Link>
                    </span>
                    <span>By: {project.createdBy.name}</span>
                    <span>Created: {new Date(project.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-sm">
                  <div className="text-center">
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {project._count.workflows}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Workflows</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {project._count.turns}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Turns</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {project._count.artifacts}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Artifacts</p>
                  </div>
                </div>
              </div>
            </Card>
          ))}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <Button
                variant="secondary"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-sm text-[var(--text-secondary)]">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Project Details Modal */}
      <Modal
        isOpen={!!selectedProject || modalLoading}
        onClose={() => setSelectedProject(null)}
        title={selectedProject?.name ?? "Loading..."}
        size="lg"
      >
        {modalLoading ? (
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : selectedProject ? (
          <div className="space-y-6">
            {/* Project Info */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Status</p>
                {getStatusBadge(selectedProject.status)}
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Type</p>
                <Badge variant="info">
                  {selectedProject.projectType?.replace("_", " ") ?? "Unknown"}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Organization</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {selectedProject.organization.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Plan</p>
                <Badge variant="default">{selectedProject.organization.plan}</Badge>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Created By</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {selectedProject.createdBy.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Created</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {new Date(selectedProject.createdAt).toLocaleString()}
                </p>
              </div>
            </div>

            {/* Intent */}
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-1">Intent</p>
              <p className="text-sm text-[var(--text-secondary)] bg-[var(--bg-tertiary)] p-3 rounded-lg">
                {selectedProject.intent}
              </p>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-4 gap-4">
              <Card padding="sm" className="text-center">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedProject._count.workflows}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Workflows</p>
              </Card>
              <Card padding="sm" className="text-center">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedProject._count.turns}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Turns</p>
              </Card>
              <Card padding="sm" className="text-center">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedProject._count.artifacts}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Artifacts</p>
              </Card>
              <Card padding="sm" className="text-center">
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {selectedProject.totalTokensUsed.toLocaleString()}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Tokens Used</p>
              </Card>
            </div>

            {/* Recent Workflows */}
            {selectedProject.workflows.length > 0 && (
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)] mb-2">
                  Recent Workflows
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedProject.workflows.map((wf) => (
                    <div
                      key={wf.id}
                      className="flex items-center justify-between p-2 bg-[var(--bg-tertiary)] rounded-lg text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            wf.completedAt
                              ? "success"
                              : wf.failedAt
                              ? "error"
                              : "warning"
                          }
                          className="text-xs"
                        >
                          {wf.completedAt
                            ? "Completed"
                            : wf.failedAt
                            ? "Failed"
                            : "Active"}
                        </Badge>
                        <span className="text-[var(--text-secondary)]">
                          Phase: {wf.currentPhase}
                        </span>
                      </div>
                      <span className="text-[var(--text-tertiary)]">
                        {wf.tokensUsed.toLocaleString()} / {wf.tokenBudget.toLocaleString()} tokens
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-between pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex gap-2">
                {selectedProject.status === "archived" ? (
                  <Button
                    variant="primary"
                    onClick={() => handleRestoreProject(selectedProject.id)}
                  >
                    Restore Project
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => handleArchiveProject(selectedProject.id)}
                  >
                    Archive Project
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Link href={`/workflows/${selectedProject.workflows[0]?.id ?? ""}/studio`}>
                  <Button
                    variant="secondary"
                    disabled={!selectedProject.workflows[0]}
                  >
                    Open Studio
                  </Button>
                </Link>
                <Button variant="secondary" onClick={() => setSelectedProject(null)}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </AppLayout>
  );
}
