"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout, PageHeader } from "@/components/AppLayout";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { SkeletonCard } from "@/components/ui/Skeleton";

interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  createdAt: string;
  role?: string;
  _count?: {
    members: number;
    projects: number;
  };
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";

export default function OrganizationsPage() {
  const { token, user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create organization modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgSlug, setNewOrgSlug] = useState("");

  useEffect(() => {
    if (!authLoading && !user) {
      router.push("/login");
      return;
    }
  }, [authLoading, user, router]);

  const loadOrganizations = async () => {
    if (!token) return;
    setError(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) {
        throw new Error("Failed to load organizations");
      }
      const data = await response.json();
      setOrganizations(data.organizations || data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load organizations");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      loadOrganizations();
    }
  }, [token]);

  const handleCreateOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newOrgName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const response = await fetch(`${API_URL}/api/v1/organizations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: newOrgName,
          slug: newOrgSlug || newOrgName.toLowerCase().replace(/[^a-z0-9]/g, "-"),
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || "Failed to create organization");
      }
      setSuccess("Organization created successfully");
      setShowCreateModal(false);
      setNewOrgName("");
      setNewOrgSlug("");
      loadOrganizations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create organization");
    } finally {
      setCreating(false);
    }
  };

  const generateSlug = (name: string) => {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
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

  if (authLoading || !user) {
    return null;
  }

  return (
    <AppLayout>
      <PageHeader
        title="Organizations"
        description="Manage your organizations and team workspaces"
        action={
          <Button variant="primary" onClick={() => setShowCreateModal(true)}>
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

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : organizations.length === 0 ? (
        <Card padding="lg" className="text-center">
          <div className="py-12">
            <svg
              className="w-16 h-16 mx-auto text-[var(--text-tertiary)] mb-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
              />
            </svg>
            <h3 className="text-lg font-semibold text-[var(--text-primary)] mb-2">
              No Organizations Yet
            </h3>
            <p className="text-[var(--text-secondary)] mb-6 max-w-md mx-auto">
              Create your first organization to start collaborating with your team and managing projects together.
            </p>
            <Button variant="primary" onClick={() => setShowCreateModal(true)}>
              Create Your First Organization
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {organizations.map((org) => (
            <Card key={org.id} padding="md" hover>
              <div className="flex items-start justify-between mb-3">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-[var(--text-primary)] truncate">
                    {org.name}
                  </h3>
                  <p className="text-xs text-[var(--text-tertiary)]">{org.slug}</p>
                </div>
                <div className="flex items-center gap-2 ml-2">
                  {org.role && getRoleBadge(org.role)}
                  {getPlanBadge(org.plan)}
                </div>
              </div>

              {org._count && (
                <div className="grid grid-cols-2 gap-4 py-3 border-t border-b border-[var(--border-subtle)]">
                  <div className="text-center">
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {org._count.members}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Members</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-semibold text-[var(--text-primary)]">
                      {org._count.projects}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">Projects</p>
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center justify-between">
                <p className="text-xs text-[var(--text-tertiary)]">
                  Created {new Date(org.createdAt).toLocaleDateString()}
                </p>
                <Link href={`/organizations/${org.id}`}>
                  <Button variant="ghost" size="sm">
                    Manage
                  </Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create Organization Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setNewOrgName("");
          setNewOrgSlug("");
        }}
        title="Create Organization"
      >
        <form onSubmit={handleCreateOrganization} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
              Organization Name *
            </label>
            <Input
              value={newOrgName}
              onChange={(e) => {
                setNewOrgName(e.target.value);
                if (!newOrgSlug) {
                  setNewOrgSlug(generateSlug(e.target.value));
                }
              }}
              placeholder="My Organization"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--text-primary)] mb-2">
              URL Slug
            </label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-[var(--text-tertiary)]">governed.ai/</span>
              <Input
                value={newOrgSlug}
                onChange={(e) => setNewOrgSlug(generateSlug(e.target.value))}
                placeholder="my-organization"
                className="flex-1"
              />
            </div>
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              This will be used in URLs and cannot be changed later
            </p>
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="submit" variant="primary" disabled={creating || !newOrgName.trim()}>
              {creating ? "Creating..." : "Create Organization"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setShowCreateModal(false);
                setNewOrgName("");
                setNewOrgSlug("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Modal>
    </AppLayout>
  );
}
