"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { Modal } from "@/components/ui/Modal";
import {
  listOrganizations,
  getOrganizationDetails,
  createOrganization,
  suspendOrganization,
  banOrganization,
  reactivateOrganization,
  AdminOrganization,
  AdminOrganizationDetail,
  CreateOrganizationData,
} from "@/lib/admin-api";

function AdminOrganizationsContent() {
  const { token, user, isAdmin, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [organizations, setOrganizations] = useState<AdminOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Detail view state
  const [selectedOrg, setSelectedOrg] = useState<AdminOrganizationDetail | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showReasonForm, setShowReasonForm] = useState<"suspend" | "ban" | null>(null);
  const [reason, setReason] = useState("");

  // Create organization modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newOrg, setNewOrg] = useState<CreateOrganizationData>({
    name: "",
    slug: "",
    plan: "free",
  });

  const isSuperAdmin = user?.role === "super_admin";

  // Check URL for action=create
  useEffect(() => {
    if (searchParams.get("action") === "create") {
      setShowCreateModal(true);
      // Clean up the URL
      router.replace("/admin/organizations");
    }
  }, [searchParams, router]);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadOrganizations = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      const data = await listOrganizations(token, { page, search, limit: 20 });
      setOrganizations(data.organizations);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organizations");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && isAdmin) {
      loadOrganizations();
    }
  }, [token, isAdmin, page]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (token && isAdmin) {
        setPage(1);
        loadOrganizations();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const handleViewDetails = async (orgId: string) => {
    if (!token) return;
    setLoadingDetails(true);
    setError(null);
    try {
      const details = await getOrganizationDetails(token, orgId);
      setSelectedOrg(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organization details");
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleSuspend = async () => {
    if (!token || !selectedOrg || !reason.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      const updated = await suspendOrganization(token, selectedOrg.id, reason);
      setSelectedOrg(updated);
      setSuccess("Organization suspended successfully");
      setShowReasonForm(null);
      setReason("");
      loadOrganizations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to suspend organization");
    } finally {
      setActionLoading(false);
    }
  };

  const handleBan = async () => {
    if (!token || !selectedOrg || !reason.trim()) return;
    setActionLoading(true);
    setError(null);
    try {
      const updated = await banOrganization(token, selectedOrg.id, reason);
      setSelectedOrg(updated);
      setSuccess("Organization banned successfully");
      setShowReasonForm(null);
      setReason("");
      loadOrganizations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to ban organization");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReactivate = async () => {
    if (!token || !selectedOrg) return;
    if (!confirm("Are you sure you want to reactivate this organization?")) return;
    setActionLoading(true);
    setError(null);
    try {
      const updated = await reactivateOrganization(token, selectedOrg.id);
      setSelectedOrg(updated);
      setSuccess("Organization reactivated successfully");
      loadOrganizations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reactivate organization");
    } finally {
      setActionLoading(false);
    }
  };

  const closeDetails = () => {
    setSelectedOrg(null);
    setShowReasonForm(null);
    setReason("");
  };

  const handleCreateOrganization = async () => {
    if (!token || !newOrg.name || !newOrg.slug) return;
    setCreating(true);
    setError(null);
    try {
      const result = await createOrganization(token, newOrg);
      setSuccess(`Organization "${result.name}" created successfully`);
      setShowCreateModal(false);
      setNewOrg({ name: "", slug: "", plan: "free" });
      await loadOrganizations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create organization");
    } finally {
      setCreating(false);
    }
  };

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "suspended":
        return <Badge variant="warning">Suspended</Badge>;
      case "banned":
        return <Badge variant="error">Banned</Badge>;
      default:
        return <Badge variant="success">Active</Badge>;
    }
  };

  const getPlanBadge = (plan: string) => {
    switch (plan) {
      case "enterprise":
        return <Badge variant="primary">Enterprise</Badge>;
      case "pro":
        return <Badge variant="success">Pro</Badge>;
      case "starter":
        return <Badge variant="warning">Starter</Badge>;
      default:
        return <Badge variant="default">Free</Badge>;
    }
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="Organizations"
        description="Manage all organizations"
        action={
          <Button
            variant="primary"
            onClick={() => setShowCreateModal(true)}
          >
            Create Organization
          </Button>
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

      {/* Organization Detail Modal */}
      {selectedOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card padding="lg" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-xl font-semibold text-[var(--text-primary)]">
                  {selectedOrg.name}
                </h2>
                <p className="text-sm text-[var(--text-tertiary)]">{selectedOrg.slug}</p>
              </div>
              <div className="flex items-center gap-2">
                {getStatusBadge(selectedOrg.status)}
                {getPlanBadge(selectedOrg.plan)}
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 gap-4 mb-6 p-4 rounded-lg bg-[var(--bg-secondary)]">
              <div className="text-center">
                <p className="text-2xl font-bold text-[var(--text-primary)]">
                  {selectedOrg._count.members}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Members</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-[var(--text-primary)]">
                  {selectedOrg._count.auditEvents}
                </p>
                <p className="text-xs text-[var(--text-tertiary)]">Events</p>
              </div>
            </div>

            {/* Suspension Info */}
            {selectedOrg.status !== "active" && selectedOrg.suspensionReason && (
              <div className="mb-6 p-4 rounded-lg bg-[var(--accent-warning)]/10 border border-[var(--accent-warning)]/20">
                <p className="text-sm font-medium text-[var(--accent-warning)]">
                  {selectedOrg.status === "banned" ? "Ban" : "Suspension"} Reason:
                </p>
                <p className="text-sm text-[var(--text-secondary)] mt-1">
                  {selectedOrg.suspensionReason}
                </p>
                {selectedOrg.suspendedAt && (
                  <p className="text-xs text-[var(--text-tertiary)] mt-2">
                    Since: {new Date(selectedOrg.suspendedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            {/* Members List */}
            <div className="mb-6">
              <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">Members</h3>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {selectedOrg.members.map((m) => (
                  <div
                    key={m.user.id}
                    className="flex items-center justify-between p-2 rounded bg-[var(--bg-secondary)]"
                  >
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {m.user.name}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">{m.user.email}</p>
                    </div>
                    <Badge variant="default" className="text-xs">
                      {m.user.role}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>

            {/* Reason Form */}
            {showReasonForm && isSuperAdmin && (
              <div className="mb-6 p-4 rounded-lg border border-[var(--border-primary)]">
                <h3 className="text-sm font-medium text-[var(--text-primary)] mb-3">
                  {showReasonForm === "suspend" ? "Suspend" : "Ban"} Organization
                </h3>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={`Reason for ${showReasonForm === "suspend" ? "suspension" : "ban"}...`}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  rows={3}
                />
                <div className="flex gap-2 mt-3">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={showReasonForm === "suspend" ? handleSuspend : handleBan}
                    disabled={actionLoading || !reason.trim()}
                    className={showReasonForm === "ban" ? "bg-[var(--accent-error)] hover:bg-[var(--accent-error)]/90" : ""}
                  >
                    {actionLoading ? "Processing..." : showReasonForm === "suspend" ? "Confirm Suspend" : "Confirm Ban"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowReasonForm(null);
                      setReason("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex gap-2">
                {isSuperAdmin && selectedOrg.status === "active" && !showReasonForm && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowReasonForm("suspend")}
                      disabled={actionLoading}
                    >
                      Suspend
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowReasonForm("ban")}
                      disabled={actionLoading}
                      className="text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10"
                    >
                      Ban
                    </Button>
                  </>
                )}
                {isSuperAdmin && selectedOrg.status !== "active" && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleReactivate}
                    disabled={actionLoading}
                  >
                    {actionLoading ? "Reactivating..." : "Reactivate"}
                  </Button>
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={closeDetails}>
                Close
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Search */}
      <div className="mb-6">
        <Input
          placeholder="Search by name or slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
      </div>

      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <>
          {/* Organizations Grid */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {organizations.map((org) => (
              <Card key={org.id} padding="md" hover>
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-[var(--text-primary)]">{org.name}</h3>
                    <p className="text-xs text-[var(--text-tertiary)]">{org.slug}</p>
                  </div>
                  {getPlanBadge(org.plan)}
                </div>
                <div className="grid grid-cols-2 gap-4 text-center pt-3 border-t border-[var(--border-subtle)]">
                  <div>
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {org._count.members}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Members</p>
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {org._count.auditEvents}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Events</p>
                  </div>
                </div>
                <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <p className="text-xs text-[var(--text-tertiary)]">
                    Created {new Date(org.createdAt).toLocaleDateString()}
                  </p>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleViewDetails(org.id)}
                    disabled={loadingDetails}
                  >
                    {loadingDetails ? "Loading..." : "View Details"}
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          {organizations.length === 0 && (
            <Card padding="lg" className="text-center">
              <p className="text-[var(--text-secondary)]">No organizations found</p>
            </Card>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-6">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Previous
              </Button>
              <span className="text-sm text-[var(--text-secondary)]">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      {/* Create Organization Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setNewOrg({ name: "", slug: "", plan: "free" });
        }}
        title="Create New Organization"
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">
              Organization Name
            </label>
            <Input
              type="text"
              placeholder="Acme Corporation"
              value={newOrg.name}
              onChange={(e) => {
                const name = e.target.value;
                setNewOrg({
                  ...newOrg,
                  name,
                  slug: newOrg.slug || generateSlug(name),
                });
              }}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">
              URL Slug
            </label>
            <Input
              type="text"
              placeholder="acme-corp"
              value={newOrg.slug}
              onChange={(e) => setNewOrg({ ...newOrg, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
            />
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              Only lowercase letters, numbers, and hyphens
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-secondary)] mb-1">
              Plan
            </label>
            <select
              value={newOrg.plan}
              onChange={(e) => setNewOrg({ ...newOrg, plan: e.target.value as "free" | "starter" | "pro" | "enterprise" })}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            >
              <option value="free">Free</option>
              <option value="starter">Starter</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          <p className="text-xs text-[var(--text-tertiary)]">
            You can add members to this organization after creation.
          </p>

          <div className="flex gap-2 pt-4">
            <Button
              variant="primary"
              onClick={handleCreateOrganization}
              disabled={creating || !newOrg.name || !newOrg.slug || newOrg.slug.length < 2}
              className="flex-1"
            >
              {creating ? "Creating..." : "Create Organization"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setShowCreateModal(false);
                setNewOrg({ name: "", slug: "", plan: "free" });
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  );
}

export default function AdminOrganizationsPage() {
  return (
    <Suspense
      fallback={
        <AppLayout>
          <PageHeader
            title="Organizations"
            description="Manage all organizations"
          />
          <div className="space-y-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        </AppLayout>
      }
    >
      <AdminOrganizationsContent />
    </Suspense>
  );
}
