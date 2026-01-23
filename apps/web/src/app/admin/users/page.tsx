"use client";

import { useEffect, useState } from "react";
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
  listUsers,
  getUser,
  updateUserRole,
  toggleUserStatus,
  startImpersonation,
  endImpersonation,
  getImpersonationSessions,
  AdminUser,
  AdminUserDetail,
  ImpersonationSession,
} from "@/lib/admin-api";

export default function AdminUsersPage() {
  const { token, isAdmin, isSuperAdmin, user: currentUser, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // User detail modal
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);
  const [loadingUser, setLoadingUser] = useState(false);

  // Role change
  const [changingRole, setChangingRole] = useState(false);

  // Impersonation
  const [showImpersonateForm, setShowImpersonateForm] = useState(false);
  const [impersonationReason, setImpersonationReason] = useState("");
  const [impersonating, setImpersonating] = useState(false);
  const [activeSessions, setActiveSessions] = useState<ImpersonationSession[]>([]);
  const [showSessions, setShowSessions] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      router.push("/dashboard");
      return;
    }
  }, [authLoading, isAdmin, router]);

  const loadUsers = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      const data = await listUsers(token, { page, search, limit: 20 });
      setUsers(data.users);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && isAdmin) {
      loadUsers();
    }
  }, [token, isAdmin, page]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (token && isAdmin) {
        setPage(1);
        loadUsers();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const openUserDetail = async (userId: string) => {
    if (!token) return;
    setLoadingUser(true);
    try {
      const userData = await getUser(token, userId);
      setSelectedUser(userData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load user details");
    } finally {
      setLoadingUser(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: "user" | "admin" | "super_admin") => {
    if (!token || !isSuperAdmin) return;
    setChangingRole(true);
    try {
      await updateUserRole(token, userId, newRole);
      // Refresh user list and detail
      await loadUsers();
      if (selectedUser?.id === userId) {
        const userData = await getUser(token, userId);
        setSelectedUser(userData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role");
    } finally {
      setChangingRole(false);
    }
  };

  const handleToggleStatus = async (userId: string, disable: boolean) => {
    if (!token) return;
    try {
      await toggleUserStatus(token, userId, disable);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user status");
    }
  };

  const handleStartImpersonation = async () => {
    if (!token || !selectedUser || !impersonationReason.trim()) return;
    setImpersonating(true);
    setError(null);
    try {
      const result = await startImpersonation(token, selectedUser.id, impersonationReason);
      // Store original token for returning
      localStorage.setItem("originalAdminToken", token);
      localStorage.setItem("impersonationSessionId", result.session.id);
      // Set the impersonation token
      localStorage.setItem("token", result.accessToken);
      setSuccess(`Now impersonating ${selectedUser.name}. Redirecting to dashboard...`);
      setShowImpersonateForm(false);
      setImpersonationReason("");
      // Redirect to dashboard after a short delay
      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start impersonation");
    } finally {
      setImpersonating(false);
    }
  };

  const handleEndImpersonation = async (sessionId: string) => {
    if (!token) return;
    try {
      await endImpersonation(token, sessionId);
      setSuccess("Impersonation session ended");
      loadActiveSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to end impersonation");
    }
  };

  const loadActiveSessions = async () => {
    if (!token || !isSuperAdmin) return;
    try {
      const data = await getImpersonationSessions(token, { active: true });
      setActiveSessions(data.sessions);
    } catch (err) {
      // Silently fail - not critical
    }
  };

  useEffect(() => {
    if (token && isSuperAdmin) {
      loadActiveSessions();
    }
  }, [token, isSuperAdmin]);

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case "super_admin":
        return "error";
      case "admin":
        return "warning";
      default:
        return "default";
    }
  };

  if (authLoading || !isAdmin) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="User Management"
        description="Manage users and their roles"
        action={
          isSuperAdmin && activeSessions.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() => setShowSessions(true)}
            >
              Active Sessions ({activeSessions.length})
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

      {/* Search */}
      <div className="mb-6">
        <Input
          placeholder="Search by email or name..."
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
          {/* Users Table */}
          <Card padding="none" className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)]">
                    <th className="text-left p-4 text-sm font-medium text-[var(--text-secondary)]">
                      User
                    </th>
                    <th className="text-left p-4 text-sm font-medium text-[var(--text-secondary)]">
                      Role
                    </th>
                    <th className="text-left p-4 text-sm font-medium text-[var(--text-secondary)]">
                      Organizations
                    </th>
                    <th className="text-left p-4 text-sm font-medium text-[var(--text-secondary)]">
                      Projects
                    </th>
                    <th className="text-left p-4 text-sm font-medium text-[var(--text-secondary)]">
                      Joined
                    </th>
                    <th className="text-right p-4 text-sm font-medium text-[var(--text-secondary)]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr
                      key={user.id}
                      className="border-b border-[var(--border-subtle)] hover:bg-[var(--bg-tertiary)] transition-colors"
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-sm font-medium">
                            {user.name?.charAt(0).toUpperCase() || user.email.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-medium text-[var(--text-primary)]">{user.name}</p>
                            <p className="text-xs text-[var(--text-tertiary)]">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        <Badge variant={getRoleBadgeVariant(user.role)}>
                          {user.role.replace("_", " ")}
                        </Badge>
                      </td>
                      <td className="p-4 text-[var(--text-secondary)]">
                        {user._count.memberships}
                      </td>
                      <td className="p-4 text-[var(--text-secondary)]">
                        {user._count.createdProjects}
                      </td>
                      <td className="p-4 text-[var(--text-tertiary)] text-sm">
                        {new Date(user.createdAt).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openUserDetail(user.id)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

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

      {/* User Detail Modal */}
      <Modal
        isOpen={!!selectedUser || loadingUser}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `User: ${selectedUser.name}` : "Loading..."}
        size="lg"
      >
        {loadingUser ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : selectedUser ? (
          <div className="space-y-6">
            {/* User Info */}
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-2xl font-medium">
                {selectedUser.name?.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                  {selectedUser.name}
                </h3>
                <p className="text-[var(--text-secondary)]">{selectedUser.email}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant={getRoleBadgeVariant(selectedUser.role)}>
                    {selectedUser.role.replace("_", " ")}
                  </Badge>
                  <span className="text-xs text-[var(--text-tertiary)]">
                    Joined {new Date(selectedUser.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Role Management (Super Admin only) */}
            {isSuperAdmin && selectedUser.id !== currentUser?.id && (
              <div>
                <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">
                  Change Role
                </h4>
                <div className="flex gap-2">
                  {(["user", "admin", "super_admin"] as const).map((role) => (
                    <Button
                      key={role}
                      variant={selectedUser.role === role ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => handleRoleChange(selectedUser.id, role)}
                      disabled={changingRole || selectedUser.role === role}
                    >
                      {role.replace("_", " ")}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* Organizations */}
            <div>
              <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">
                Organizations ({selectedUser.memberships.length})
              </h4>
              {selectedUser.memberships.length > 0 ? (
                <div className="space-y-2">
                  {selectedUser.memberships.map((m) => (
                    <div
                      key={m.organization.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-tertiary)]"
                    >
                      <div>
                        <p className="font-medium text-[var(--text-primary)]">
                          {m.organization.name}
                        </p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {m.organization.slug}
                        </p>
                      </div>
                      <Badge variant="default">{m.organization.plan}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-tertiary)]">
                  No organizations
                </p>
              )}
            </div>

            {/* Recent Activity */}
            <div>
              <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">
                Recent Activity
              </h4>
              {selectedUser.recentActivity.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedUser.recentActivity.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-tertiary)] text-sm"
                    >
                      <span className="text-[var(--text-secondary)]">{event.action}</span>
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {new Date(event.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-tertiary)]">No recent activity</p>
              )}
            </div>

            {/* Impersonation Form */}
            {showImpersonateForm && isSuperAdmin && selectedUser.id !== currentUser?.id && (
              <div className="p-4 rounded-lg border border-[var(--accent-warning)]/30 bg-[var(--accent-warning)]/5">
                <h4 className="text-sm font-medium text-[var(--text-primary)] mb-2">
                  Impersonate User
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mb-3">
                  You will be logged in as this user. This action is logged for security purposes.
                </p>
                <textarea
                  value={impersonationReason}
                  onChange={(e) => setImpersonationReason(e.target.value)}
                  placeholder="Reason for impersonation (required)..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                  rows={2}
                />
                <div className="flex gap-2 mt-3">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleStartImpersonation}
                    disabled={impersonating || !impersonationReason.trim()}
                    className="bg-[var(--accent-warning)] hover:bg-[var(--accent-warning)]/90"
                  >
                    {impersonating ? "Starting..." : "Start Impersonation"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowImpersonateForm(false);
                      setImpersonationReason("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {/* Actions */}
            {selectedUser.id !== currentUser?.id && (
              <div className="flex justify-between gap-2 pt-4 border-t border-[var(--border-subtle)]">
                <div className="flex gap-2">
                  {isSuperAdmin && !showImpersonateForm && (
                    <Button
                      variant="secondary"
                      onClick={() => setShowImpersonateForm(true)}
                    >
                      Impersonate
                    </Button>
                  )}
                </div>
                <Button
                  variant="secondary"
                  onClick={() => handleToggleStatus(selectedUser.id, true)}
                  className="text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10"
                >
                  Disable Account
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Active Impersonation Sessions Modal */}
      <Modal
        isOpen={showSessions}
        onClose={() => setShowSessions(false)}
        title="Active Impersonation Sessions"
        size="lg"
      >
        <div className="space-y-4">
          {activeSessions.length === 0 ? (
            <p className="text-sm text-[var(--text-tertiary)] text-center py-4">
              No active impersonation sessions
            </p>
          ) : (
            activeSessions.map((session) => (
              <div
                key={session.id}
                className="flex items-center justify-between p-4 rounded-lg bg-[var(--bg-tertiary)]"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium text-[var(--text-primary)]">
                      {session.admin.name}
                    </span>
                    <span className="text-[var(--text-tertiary)]">→</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {session.targetUser.name}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {session.reason}
                  </p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">
                    Started: {new Date(session.startedAt).toLocaleString()}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleEndImpersonation(session.id)}
                  className="text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10"
                >
                  End Session
                </Button>
              </div>
            ))
          )}
        </div>
      </Modal>
    </AppLayout>
  );
}
