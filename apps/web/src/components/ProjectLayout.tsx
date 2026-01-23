"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

interface ProjectLayoutProps {
  children: React.ReactNode;
  projectName?: string;
  showBackButton?: boolean;
  backHref?: string;
}

/**
 * Full-screen layout for project-related pages.
 * Uses hamburger menu instead of permanent sidebar for maximum screen space.
 */
export function ProjectLayout({
  children,
  projectName,
  showBackButton = true,
  backHref = "/dashboard",
}: ProjectLayoutProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, logout, isAdmin, isLoading, isAuthenticated } = useAuth();
  const pathname = usePathname();

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="flex flex-col items-center gap-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] animate-pulse" />
            <div className="absolute inset-0 flex items-center justify-center">
              <svg className="w-8 h-8 text-white animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            </div>
          </div>
          <p className="text-[var(--text-secondary)] text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  // Not authenticated - will redirect via AuthProvider
  if (!isAuthenticated) {
    return null;
  }

  const navItems = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      ),
    },
    {
      label: "New Project",
      href: "/new",
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
        </svg>
      ),
    },
    {
      label: "Organizations",
      href: "/organizations",
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      ),
    },
    {
      label: "Settings",
      href: "/settings",
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ];

  if (isAdmin) {
    navItems.push({
      label: "Admin",
      href: "/admin",
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
    });
  }

  return (
    <div className="min-h-screen bg-[var(--bg-primary)]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 h-16 bg-[var(--bg-secondary)]/80 backdrop-blur-lg border-b border-[var(--border-subtle)] z-40">
        <div className="h-full px-4 flex items-center justify-between">
          {/* Left: Hamburger + Back + Logo */}
          <div className="flex items-center gap-3">
            {/* Hamburger Menu Button */}
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors"
              aria-label="Toggle menu"
            >
              <svg className="w-6 h-6 text-[var(--text-primary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {menuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>

            {/* Back Button */}
            {showBackButton && (
              <Link
                href={backHref}
                className="p-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label="Go back"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
            )}

            {/* Logo */}
            <Link href="/dashboard" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <span className="text-lg font-semibold text-[var(--text-primary)] hidden sm:block">Governed AI</span>
            </Link>

            {/* Project Name */}
            {projectName && (
              <>
                <span className="text-[var(--text-tertiary)]">/</span>
                <span className="text-sm text-[var(--text-secondary)] truncate max-w-[200px]">
                  {projectName}
                </span>
              </>
            )}
          </div>

          {/* Right: User Avatar */}
          {user && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-[var(--text-secondary)] hidden md:block">
                {user.name || user.email}
              </span>
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-sm font-medium">
                {user.name?.charAt(0).toUpperCase() || user.email.charAt(0).toUpperCase()}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Slide-out Menu Overlay */}
      {menuOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Slide-out Menu */}
      <aside
        className={`fixed left-0 top-0 h-full w-72 bg-[var(--bg-secondary)] z-50 transform transition-transform duration-200 ease-out ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Menu Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <Link href="/dashboard" className="flex items-center gap-2" onClick={() => setMenuOpen(false)}>
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <span className="text-lg font-semibold text-[var(--text-primary)]">Governed AI</span>
          </Link>
          <button
            onClick={() => setMenuOpen(false)}
            className="p-2 rounded-lg hover:bg-[var(--bg-tertiary)] transition-colors"
          >
            <svg className="w-5 h-5 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Navigation */}
        <nav className="p-4 space-y-1">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${
                  isActive
                    ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
                }`}
                onClick={() => setMenuOpen(false)}
              >
                {item.icon}
                <span className="font-medium">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User Section at Bottom */}
        {user && (
          <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-[var(--border-subtle)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-tertiary)] flex items-center justify-center text-white text-sm font-medium flex-shrink-0">
                  {user.name?.charAt(0).toUpperCase() || user.email.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text-primary)] truncate">{user.name}</p>
                  <p className="text-xs text-[var(--text-tertiary)] truncate">{user.email}</p>
                </div>
              </div>
              <button
                onClick={() => {
                  logout();
                  setMenuOpen(false);
                }}
                className="p-2 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition-colors flex-shrink-0"
                title="Sign out"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content - Full Width */}
      <main className="pt-16 min-h-screen">
        {children}
      </main>
    </div>
  );
}

/**
 * Split layout for side-by-side content within ProjectLayout.
 * Used for pages that need interaction zone + preview zone.
 *
 * Mobile: Stacked layout with collapsible right panel
 * Desktop: Side-by-side layout
 */
interface SplitLayoutProps {
  left: React.ReactNode;
  right: React.ReactNode;
  leftWidth?: string;
  rightWidth?: string;
  /** Label for the right panel tab on mobile */
  rightPanelLabel?: string;
  /** Whether to show the right panel on mobile (default: collapsed) */
  mobileRightVisible?: boolean;
  /** Callback when mobile panel visibility changes */
  onMobileRightToggle?: (visible: boolean) => void;
}

export function SplitLayout({
  left,
  right,
  leftWidth = "flex-1",
  rightWidth = "w-[400px]",
  rightPanelLabel = "Details",
  mobileRightVisible = false,
  onMobileRightToggle,
}: SplitLayoutProps) {
  const [showRightMobile, setShowRightMobile] = useState(mobileRightVisible);

  const toggleMobileRight = () => {
    const newValue = !showRightMobile;
    setShowRightMobile(newValue);
    onMobileRightToggle?.(newValue);
  };

  return (
    <div className="h-[calc(100vh-64px)] flex flex-col lg:flex-row">
      {/* Mobile Tab Switcher */}
      <div className="lg:hidden flex border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
        <button
          onClick={() => setShowRightMobile(false)}
          className={`flex-1 py-3 px-4 text-sm font-medium transition-colors ${
            !showRightMobile
              ? "text-[var(--accent-primary)] border-b-2 border-[var(--accent-primary)] bg-[var(--bg-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
          aria-selected={!showRightMobile}
          role="tab"
        >
          Main
        </button>
        <button
          onClick={() => setShowRightMobile(true)}
          className={`flex-1 py-3 px-4 text-sm font-medium transition-colors ${
            showRightMobile
              ? "text-[var(--accent-primary)] border-b-2 border-[var(--accent-primary)] bg-[var(--bg-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
          aria-selected={showRightMobile}
          role="tab"
        >
          {rightPanelLabel}
        </button>
      </div>

      {/* Left Panel - Full width on mobile when active */}
      <div
        className={`${leftWidth} overflow-y-auto ${
          showRightMobile ? "hidden lg:block" : "block"
        }`}
        role="tabpanel"
        aria-hidden={showRightMobile}
      >
        {left}
      </div>

      {/* Right Panel - Full width on mobile when active, side panel on desktop */}
      <div
        className={`flex-1 lg:flex-none ${rightWidth} border-l-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)] overflow-y-auto ${
          showRightMobile ? "block" : "hidden lg:block"
        }`}
        role="tabpanel"
        aria-hidden={!showRightMobile}
      >
        {right}
      </div>
    </div>
  );
}

/**
 * Breadcrumbs component for navigation clarity.
 * Shows the current location in the app hierarchy.
 */
interface BreadcrumbItem {
  label: string;
  href?: string;
  /** Optional icon to show before the label */
  icon?: React.ReactNode;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumbs({ items, className = "" }: BreadcrumbsProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={`flex items-center gap-2 text-sm ${className}`}
    >
      <ol className="flex items-center gap-2" role="list">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <li key={index} className="flex items-center gap-2">
              {index > 0 && (
                <svg
                  className="w-4 h-4 text-[var(--text-tertiary)]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              )}

              {isLast ? (
                <span
                  className="text-[var(--text-primary)] font-medium flex items-center gap-1.5"
                  aria-current="page"
                >
                  {item.icon}
                  {item.label}
                </span>
              ) : item.href ? (
                <Link
                  href={item.href}
                  className="text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition-colors flex items-center gap-1.5"
                >
                  {item.icon}
                  {item.label}
                </Link>
              ) : (
                <span className="text-[var(--text-secondary)] flex items-center gap-1.5">
                  {item.icon}
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * Risk Warning Banner - Displays risk assessment warnings for high-risk projects
 */
interface RiskWarningBannerProps {
  riskAssessment: {
    overallRisk: 'low' | 'medium' | 'high' | 'critical';
    riskScore: number;
    warnings: string[];
    recommendations: string[];
    requiresExpertReview: boolean;
    disclaimerRequired: boolean;
  };
  onDismiss?: () => void;
  className?: string;
}

export function RiskWarningBanner({
  riskAssessment,
  onDismiss,
  className = ""
}: RiskWarningBannerProps) {
  const [expanded, setExpanded] = useState(false);

  const riskColors = {
    low: "bg-green-500/10 border-green-500/30 text-green-400",
    medium: "bg-yellow-500/10 border-yellow-500/30 text-yellow-400",
    high: "bg-orange-500/10 border-orange-500/30 text-orange-400",
    critical: "bg-red-500/10 border-red-500/30 text-red-400",
  };

  const riskIcons = {
    low: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    medium: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
    high: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
      </svg>
    ),
    critical: (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  };

  if (riskAssessment.overallRisk === 'low') {
    return null; // Don't show banner for low risk
  }

  return (
    <div
      className={`rounded-xl border p-4 ${riskColors[riskAssessment.overallRisk]} ${className}`}
      role="alert"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-0.5">
          {riskIcons[riskAssessment.overallRisk]}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-semibold">
              {riskAssessment.overallRisk.charAt(0).toUpperCase() + riskAssessment.overallRisk.slice(1)} Risk Project
              {riskAssessment.requiresExpertReview && (
                <span className="ml-2 text-xs font-normal opacity-80">
                  (Expert review recommended)
                </span>
              )}
            </h3>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setExpanded(!expanded)}
                className="text-xs opacity-80 hover:opacity-100 transition-opacity"
                aria-expanded={expanded}
              >
                {expanded ? "Show less" : "Show more"}
              </button>

              {onDismiss && (
                <button
                  onClick={onDismiss}
                  className="p-1 opacity-60 hover:opacity-100 transition-opacity"
                  aria-label="Dismiss warning"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {/* First warning always visible */}
          <p className="mt-1 text-sm opacity-90">
            {riskAssessment.warnings[0]}
          </p>

          {/* Expanded content */}
          {expanded && (
            <div className="mt-3 space-y-3">
              {/* Additional warnings */}
              {riskAssessment.warnings.length > 1 && (
                <div>
                  <p className="text-xs font-medium opacity-70 mb-1">Additional Warnings:</p>
                  <ul className="text-sm opacity-90 space-y-1">
                    {riskAssessment.warnings.slice(1).map((warning, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-current flex-shrink-0" />
                        {warning}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Recommendations */}
              {riskAssessment.recommendations.length > 0 && (
                <div>
                  <p className="text-xs font-medium opacity-70 mb-1">Recommendations:</p>
                  <ul className="text-sm opacity-90 space-y-1">
                    {riskAssessment.recommendations.map((rec, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-current flex-shrink-0" />
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Risk score */}
              <div className="pt-2 border-t border-current/20">
                <div className="flex items-center justify-between text-xs opacity-70">
                  <span>Risk Score</span>
                  <span>{riskAssessment.riskScore}/100</span>
                </div>
                <div className="mt-1 h-1.5 bg-current/20 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-current rounded-full transition-all"
                    style={{ width: `${riskAssessment.riskScore}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Clarification Request Card - Shows when AI needs user input during workflow
 */
interface ClarificationRequestProps {
  question: string;
  options?: Array<{ id: string; label: string; description?: string }>;
  context?: string;
  onRespond: (response: { selectedOptionId?: string; customResponse?: string }) => void;
  isLoading?: boolean;
  className?: string;
}

export function ClarificationRequest({
  question,
  options = [],
  context,
  onRespond,
  isLoading = false,
  className = "",
}: ClarificationRequestProps) {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [customResponse, setCustomResponse] = useState("");
  const [showCustomInput, setShowCustomInput] = useState(false);

  const handleSubmit = () => {
    if (showCustomInput && customResponse.trim()) {
      onRespond({ customResponse: customResponse.trim() });
    } else if (selectedOption) {
      onRespond({ selectedOptionId: selectedOption });
    }
  };

  return (
    <div
      className={`rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/5 p-4 ${className}`}
      role="dialog"
      aria-labelledby="clarification-question"
    >
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-[var(--accent-primary)]/20 flex items-center justify-center">
          <svg
            className="w-4 h-4 text-[var(--accent-primary)]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>

        <div className="flex-1 min-w-0">
          <h3
            id="clarification-question"
            className="font-medium text-[var(--text-primary)]"
          >
            {question}
          </h3>

          {context && (
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {context}
            </p>
          )}

          {/* Options */}
          {options.length > 0 && !showCustomInput && (
            <div className="mt-3 space-y-2" role="radiogroup" aria-label="Response options">
              {options.map((option) => (
                <label
                  key={option.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    selectedOption === option.id
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-default)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="clarification-option"
                    value={option.id}
                    checked={selectedOption === option.id}
                    onChange={() => setSelectedOption(option.id)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <div>
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {option.label}
                    </span>
                    {option.description && (
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {option.description}
                      </p>
                    )}
                  </div>
                </label>
              ))}

              {/* Custom option */}
              <button
                onClick={() => {
                  setShowCustomInput(true);
                  setSelectedOption(null);
                }}
                className="w-full text-left p-3 rounded-lg border border-dashed border-[var(--border-default)] hover:border-[var(--accent-primary)] text-sm text-[var(--text-secondary)] hover:text-[var(--accent-primary)] transition-colors"
              >
                + Provide custom answer
              </button>
            </div>
          )}

          {/* Custom input */}
          {showCustomInput && (
            <div className="mt-3 space-y-2">
              <textarea
                value={customResponse}
                onChange={(e) => setCustomResponse(e.target.value)}
                placeholder="Type your response..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-sm placeholder:text-[var(--text-tertiary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/50 resize-none"
                rows={3}
                autoFocus
              />
              <button
                onClick={() => {
                  setShowCustomInput(false);
                  setCustomResponse("");
                }}
                className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                ← Back to options
              </button>
            </div>
          )}

          {/* Submit button */}
          <div className="mt-4 flex justify-end">
            <button
              onClick={handleSubmit}
              disabled={isLoading || (!selectedOption && !customResponse.trim())}
              className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-white text-sm font-medium hover:bg-[var(--accent-primary)]/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
            >
              {isLoading ? (
                <>
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Sending...
                </>
              ) : (
                "Continue"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
