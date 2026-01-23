"use client";

import React, { useState, useEffect } from "react";
import { AppLayout } from "@/components/AppLayout";
import { useAuth } from "@/contexts/AuthContext";

interface UserPreferences {
  id: string;
  explanationDetail: "brief" | "detailed";
  preferredLanguages: string[];
  preferredFrameworks: string[];
  qualityVsSpeed: number;
  documentationLevel: "minimal" | "standard" | "comprehensive";
}

const LANGUAGE_OPTIONS = [
  "JavaScript",
  "TypeScript",
  "Python",
  "Java",
  "Go",
  "Rust",
  "C#",
  "PHP",
  "Ruby",
  "Swift",
];

const FRAMEWORK_OPTIONS = [
  "React",
  "Next.js",
  "Vue",
  "Angular",
  "Node.js",
  "NestJS",
  "Express",
  "Django",
  "FastAPI",
  "Spring Boot",
  "Laravel",
  "Rails",
];

export default function SettingsPage() {
  const { token } = useAuth();
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";

  useEffect(() => {
    fetchPreferences();
  }, [token]);

  async function fetchPreferences() {
    if (!token) {
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`${apiBase}/api/v1/preferences`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPreferences(data);
      } else {
        // Initialize with defaults if fetch fails
        setPreferences({
          id: "",
          explanationDetail: "detailed",
          preferredLanguages: [],
          preferredFrameworks: [],
          qualityVsSpeed: 0.7,
          documentationLevel: "standard",
        });
      }
    } catch (error) {
      console.error("Failed to fetch preferences:", error);
      // Initialize with defaults on error
      setPreferences({
        id: "",
        explanationDetail: "detailed",
        preferredLanguages: [],
        preferredFrameworks: [],
        qualityVsSpeed: 0.7,
        documentationLevel: "standard",
      });
    } finally {
      setLoading(false);
    }
  }

  async function savePreferences() {
    if (!token || !preferences) return;

    setSaving(true);
    setMessage(null);

    try {
      const res = await fetch(`${apiBase}/api/v1/preferences`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          explanationDetail: preferences.explanationDetail,
          preferredLanguages: preferences.preferredLanguages,
          preferredFrameworks: preferences.preferredFrameworks,
          qualityVsSpeed: preferences.qualityVsSpeed,
          documentationLevel: preferences.documentationLevel,
        }),
      });

      if (res.ok) {
        setMessage({ type: "success", text: "Preferences saved successfully" });
      } else {
        setMessage({ type: "error", text: "Failed to save preferences" });
      }
    } catch (error) {
      setMessage({ type: "error", text: "An error occurred while saving" });
    } finally {
      setSaving(false);
    }
  }

  function toggleLanguage(lang: string) {
    if (!preferences) return;
    const current = preferences.preferredLanguages;
    if (current.includes(lang)) {
      setPreferences({
        ...preferences,
        preferredLanguages: current.filter((l) => l !== lang),
      });
    } else {
      setPreferences({
        ...preferences,
        preferredLanguages: [...current, lang],
      });
    }
  }

  function toggleFramework(fw: string) {
    if (!preferences) return;
    const current = preferences.preferredFrameworks;
    if (current.includes(fw)) {
      setPreferences({
        ...preferences,
        preferredFrameworks: current.filter((f) => f !== fw),
      });
    } else {
      setPreferences({
        ...preferences,
        preferredFrameworks: [...current, fw],
      });
    }
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="p-8 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--accent-primary)]" />
        </div>
      </AppLayout>
    );
  }

  if (!token) {
    return (
      <AppLayout>
        <div className="p-8 max-w-4xl mx-auto">
          <div className="card p-8 text-center">
            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-4">
              Sign in to access settings
            </h2>
            <p className="text-[var(--text-secondary)] mb-6">
              You need to be logged in to manage your preferences.
            </p>
            <a
              href="/login"
              className="inline-block px-6 py-3 rounded-lg bg-[var(--accent-primary)] text-white font-medium hover:bg-[var(--accent-primary)]/90 transition-all"
            >
              Sign In
            </a>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-8 max-w-4xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-[var(--text-primary)] mb-2">Settings</h1>
          <p className="text-[var(--text-secondary)]">
            Customize how AI agents work for you
          </p>
        </div>

        {message && (
          <div
            className={`mb-6 p-4 rounded-lg ${
              message.type === "success"
                ? "bg-green-500/10 text-green-400 border border-green-500/20"
                : "bg-red-500/10 text-red-400 border border-red-500/20"
            }`}
          >
            {message.text}
          </div>
        )}

        {preferences && (
          <div className="space-y-8">
            {/* Explanation Detail */}
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Explanation Style
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Choose how detailed you want AI explanations to be
              </p>
              <div className="flex gap-4">
                <button
                  onClick={() =>
                    setPreferences({ ...preferences, explanationDetail: "brief" })
                  }
                  className={`flex-1 p-4 rounded-lg border transition-all ${
                    preferences.explanationDetail === "brief"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-default)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  <div className="font-medium text-[var(--text-primary)]">Brief</div>
                  <div className="text-sm text-[var(--text-tertiary)]">
                    Concise and to the point
                  </div>
                </button>
                <button
                  onClick={() =>
                    setPreferences({ ...preferences, explanationDetail: "detailed" })
                  }
                  className={`flex-1 p-4 rounded-lg border transition-all ${
                    preferences.explanationDetail === "detailed"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-default)] hover:border-[var(--border-hover)]"
                  }`}
                >
                  <div className="font-medium text-[var(--text-primary)]">Detailed</div>
                  <div className="text-sm text-[var(--text-tertiary)]">
                    Thorough with examples
                  </div>
                </button>
              </div>
            </section>

            {/* Quality vs Speed */}
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Quality vs Speed
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Balance between thoroughness and speed of delivery
              </p>
              <div className="space-y-4">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={preferences.qualityVsSpeed}
                  onChange={(e) =>
                    setPreferences({
                      ...preferences,
                      qualityVsSpeed: parseFloat(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--accent-primary)]"
                />
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--text-tertiary)]">Faster delivery</span>
                  <span className="text-[var(--text-secondary)] font-medium">
                    {Math.round(preferences.qualityVsSpeed * 100)}% Quality
                  </span>
                  <span className="text-[var(--text-tertiary)]">Higher quality</span>
                </div>
              </div>
            </section>

            {/* Documentation Level */}
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Documentation Level
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                How much documentation should be generated
              </p>
              <div className="flex gap-4">
                {(["minimal", "standard", "comprehensive"] as const).map((level) => (
                  <button
                    key={level}
                    onClick={() =>
                      setPreferences({ ...preferences, documentationLevel: level })
                    }
                    className={`flex-1 p-4 rounded-lg border transition-all ${
                      preferences.documentationLevel === level
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10"
                        : "border-[var(--border-default)] hover:border-[var(--border-hover)]"
                    }`}
                  >
                    <div className="font-medium text-[var(--text-primary)] capitalize">
                      {level}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Preferred Languages */}
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Preferred Languages
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Select programming languages you prefer
              </p>
              <div className="flex flex-wrap gap-2">
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang}
                    onClick={() => toggleLanguage(lang)}
                    className={`px-4 py-2 rounded-lg border transition-all ${
                      preferences.preferredLanguages.includes(lang)
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                        : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </section>

            {/* Preferred Frameworks */}
            <section className="card p-6">
              <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-4">
                Preferred Frameworks
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                Select frameworks you prefer to work with
              </p>
              <div className="flex flex-wrap gap-2">
                {FRAMEWORK_OPTIONS.map((fw) => (
                  <button
                    key={fw}
                    onClick={() => toggleFramework(fw)}
                    className={`px-4 py-2 rounded-lg border transition-all ${
                      preferences.preferredFrameworks.includes(fw)
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/10 text-[var(--accent-primary)]"
                        : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
                    }`}
                  >
                    {fw}
                  </button>
                ))}
              </div>
            </section>

            {/* Save Button */}
            <div className="flex justify-end">
              <button
                onClick={savePreferences}
                disabled={saving}
                className="px-6 py-3 rounded-lg bg-[var(--accent-primary)] text-white font-medium hover:bg-[var(--accent-primary)]/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {saving ? "Saving..." : "Save Preferences"}
              </button>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
