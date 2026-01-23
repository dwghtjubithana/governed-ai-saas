"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCard } from "@/components/ui/Skeleton";

interface OrganizationMember {
  id: string;
  userId: string;
  role: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
  updatedAt: string;
  members?: OrganizationMember[];
  _count?: {
    members: number;
    projects: number;
  };
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";

export default function OrganizationDetailPage() {
  const { token, user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const params = useParams();
  const orgId = params.id as string;

  const [organization, setOrganization] = useState<Organization | null>(null);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);

  // Edit organization modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [saving, setSaving] = useState(false);

  // Add member modal
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("member");
  const [addingMember, setAddingMember] = useState(false);

  // Delete confirmation
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
      return;
    }
  }, [authLoading, user, router]);

  const loadOrganization = async () => {
    if (!token || !orgId) return;
    setError(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations/${orgId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("Organization not found");
        }
        throw new Error("Failed to load organization");
      }
      const data = await response.json();
      setOrganization(data);
      setEditName(data.name);

      // Load members
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organization");
    } finally {
      setLoading(false);
    }
  };

  const loadMembers = async () => {
    if (!token || !orgId) return;
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations/${orgId}/members`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        const data = await response.json();
        setMembers(data.members || data);
        // Find current user's role
        const currentMember = (data.members || data).find(
          (m: OrganizationMember) => m.user.id === user?.id || m.userId === user?.id
        );
        if (currentMember) {
          setUserRole(currentMember.role);
        }
      }
    } catch {
      // Members endpoint might not exist yet, silently fail
    }
  };

  useEffect(() => {
    if (token && orgId) {
      loadOrganization();
    }
  }, [token, orgId]);

  const handleUpdateOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editName.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations/${orgId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: editName }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Failed to update organization");
      }
      setSuccess("Organization updated successfully");
      setShowEditModal(false);
      loadOrganization();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update organization");
    } finally {
      setSaving(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newMemberEmail.trim()) return;
    setAddingMember(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations/${orgId}/members`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: newMemberEmail,
          role: newMemberRole,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Failed to add member");
      }
      setSuccess("Member added successfully");
      setShowAddMemberModal(false);
      setNewMemberEmail("");
      setNewMemberRole("member");
      loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member");
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!token) return;
    if (!confirm("Are you sure you want to remove this member?")) return;
    setError(null);
    try {
      const response = await fetch(
        `${API_URL}/api/v1/organizations/${orgId}/members/${userId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Failed to remove member");
      }
      setSuccess("Member removed successfully");
      loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member");
    }
  };

  const handleDeleteOrganization = async () => {
    if (!token) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations/${orgId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Failed to delete organization");
      }
      router.push("/organizations");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete organization");
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "owner":
        return <Badge variant="primary">Owner</Badge>;
      case "admin":
        return <Badge variant="warning">Admin</Badge>;
      default:
        return <Badge variant="default">Member</Badge>;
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

  const canManage = userRole === "owner" || userRole === "admin";
  const isOwner = userRole === "owner";

  if (authLoading || !user) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title={organization?.name || "Organization"}
        description={organization?.slug || "Loading..."}
        backLink={{ href: "/organizations", label: "Back to Organizations" }}
        action={
          canManage ? (
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setShowEditModal(true)}>
                Edit
              </Button>
              <Button variant="primary" onClick={() => setShowAddMemberModal(true)}>
                Add Member
              </Button>
            </div>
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

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonCard />
          <div className="lg:col-span-2">
            <SkeletonCard />
          </div>
        </div>
      ) : organization ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Organization Info */}
          <Card padding="lg">
            <div className="flex items-center gap-2 mb-4">
              {getPlanBadge(organization.plan)}
              {userRole && getRoleBadge(userRole)}
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Organization ID</p>
                <p className="text-sm text-[var(--text-secondary)] font-mono">{organization.id}</p>
              </div>

              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">URL Slug</p>
                <p className="text-sm text-[var(--text-primary)]">{organization.slug}</p>
              </div>

              <div>
                <p className="text-xs text-[var(--text-tertiary)] mb-1">Created</p>
                <p className="text-sm text-[var(--text-primary)]">
                  {new Date(organization.createdAt).toLocaleDateString()}
                </p>
              </div>

              {organization._count && (
                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[var(--border-subtle)]">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-[var(--text-primary)]">
                      {organization._count.members}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Members</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-[var(--text-primary)]">
                      {organization._count.projects}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Projects</p>
                  </div>
                </div>
              )}
            </div>

            {isOwner && (
              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                <Button
                  variant="secondary"
                  className="w-full text-[var(--accent-error)] hover:bg-[var(--accent-error)]/10"
                  onClick={() => setShowDeleteConfirm(true)}
                >
                  Delete Organization
                </Button>
              </div>
            )}
          </Card>

          {/* Members */}
          <div className="lg:col-span-2">
            <Card padding="lg">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">Members</h2>

              {members.length === 0 ? (
                <p className="text-sm text-[var(--text-tertiary)]">No members found</p>
              ) : (
                <div className="space-y-3">
                  {members.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-secondary)]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-sm font-medium">
                          {member.user.name?.charAt(0).toUpperCase() ||
                            member.user.email.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-[var(--text-primary)]">
                            {member.user.name}
                          </p>
                          <p className="text-sm text-[var(--text-tertiary)]">
                            {member.user.email}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {getRoleBadge(member.role)}
                        {canManage && member.role !== "owner" && member.user.id !== user?.id && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveMember(member.user.id)}
                            className="text-[var(--accent-error)]"
                          >
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : (
        <Card padding="lg" className="text-center">
          <p className="text-[var(--text-secondary)]">Organization not found</p>
          <Link href="/organizations">
            <Button variant="primary" className="mt-4">
              Back to Organizations
            </Button>
          </Link>
        </Card>
      )}

      {/* Edit Organization Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit Organization"
      >
        <form onSubmit={handleUpdateOrganization} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
              Organization Name
            </label>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Organization name"
              required
            />
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={saving || !editName.trim()}>
              {saving ? "Saving..." : "Save Changes"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setShowEditModal(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Member Modal */}
      <Modal
        isOpen={showAddMemberModal}
        onClose={() => {
          setShowAddMemberModal(false);
          setNewMemberEmail("");
          setNewMemberRole("member");
        }}
        title="Add Member"
      >
        <form onSubmit={handleAddMember} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
              Email Address
            </label>
            <Input
              type="email"
              value={newMemberEmail}
              onChange={(e) => setNewMemberEmail(e.target.value)}
              placeholder="user@example.com"
              required
            />
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              User must have an existing account
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
              Role
            </label>
            <select
              value={newMemberRole}
              onChange={(e) => setNewMemberRole(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="flex gap-3 pt-2">
            <Button
              type="submit"
              variant="primary"
              disabled={addingMember || !newMemberEmail.trim()}
            >
              {addingMember ? "Adding..." : "Add Member"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setShowAddMemberModal(false);
                setNewMemberEmail("");
                setNewMemberRole("member");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        title="Delete Organization"
      >
        <div className="space-y-4">
          <p className="text-[var(--text-secondary)]">
            Are you sure you want to delete <strong>{organization?.name}</strong>? This action
            cannot be undone.
          </p>
          <p className="text-sm text-[var(--accent-warning)]">
            Note: Organizations with multiple members or projects cannot be deleted. Remove all
            members and projects first.
          </p>

          <div className="flex gap-3 pt-2">
            <Button
              variant="primary"
              onClick={handleDeleteOrganization}
              disabled={deleting}
              className="bg-[var(--accent-error)] hover:bg-[var(--accent-error)]/90"
            >
              {deleting ? "Deleting..." : "Delete Organization"}
            </Button>
            <Button variant="secondary" onClick={() => setShowDeleteConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  );
}
