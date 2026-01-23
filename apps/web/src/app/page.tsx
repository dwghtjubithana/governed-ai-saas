import Link from "next/link";

const features = [
  {
    title: "Autonomous AI Teams",
    description: "Specialized AI agents collaborate to build your project from concept to code.",
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
      </svg>
    ),
  },
  {
    title: "Real-time Progress",
    description: "Watch your project evolve with live updates as AI agents research, plan, and build.",
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
  },
  {
    title: "Governed Execution",
    description: "Every decision is logged and auditable. Pause, review, or adjust at any phase.",
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
  {
    title: "Live Code Preview",
    description: "See your generated code running instantly with StackBlitz integration.",
    icon: (
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
  },
];

const phases = [
  { name: "Classification", description: "AI analyzes your intent" },
  { name: "Research", description: "Best practices gathered" },
  { name: "Brainstorm", description: "Agents debate approach" },
  { name: "Planning", description: "Architecture designed" },
  { name: "Execution", description: "Code generated" },
  { name: "Delivery", description: "Project packaged" },
];

const agentTypes = [
  { name: "Classifier", color: "from-blue-500 to-cyan-500" },
  { name: "Researcher", color: "from-emerald-500 to-teal-500" },
  { name: "Architect", color: "from-violet-500 to-purple-500" },
  { name: "Developer", color: "from-orange-500 to-amber-500" },
  { name: "Reviewer", color: "from-rose-500 to-pink-500" },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[var(--bg-primary)]">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <span className="text-xl font-semibold text-[var(--text-primary)]">Governed AI</span>
          </div>
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white text-sm font-medium hover:opacity-90 transition-opacity"
            >
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-32 pb-20 px-6">
        <div className="mx-auto max-w-7xl">
          <div className="text-center max-w-4xl mx-auto">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/20 mb-8">
              <div className="w-2 h-2 rounded-full bg-[var(--accent-success)] animate-pulse" />
              <span className="text-sm text-[var(--accent-primary)]">Autonomous AI Teams</span>
            </div>

            <h1 className="text-5xl md:text-7xl font-bold text-[var(--text-primary)] leading-tight">
              Describe your vision.
              <br />
              <span className="bg-gradient-to-r from-[var(--accent-primary)] via-[var(--accent-secondary)] to-[var(--accent-tertiary)] bg-clip-text text-transparent">
                AI builds it.
              </span>
            </h1>

            <p className="mt-6 text-xl text-[var(--text-secondary)] max-w-2xl mx-auto">
              Launch autonomous AI teams that research, plan, and build complete projects.
              Watch every phase unfold in real-time with full governance and control.
            </p>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/new"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white font-medium text-lg hover:opacity-90 transition-opacity shadow-lg shadow-[var(--accent-primary)]/25"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Start Building
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-default)] text-[var(--text-primary)] font-medium text-lg hover:bg-[var(--bg-tertiary)] transition-colors"
              >
                View Dashboard
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                </svg>
              </Link>
            </div>
          </div>

          {/* Agent Avatars Animation */}
          <div className="mt-20 flex items-center justify-center gap-4">
            {agentTypes.map((agent, i) => (
              <div
                key={agent.name}
                className="flex flex-col items-center gap-2"
                style={{ animationDelay: `${i * 0.1}s` }}
              >
                <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${agent.color} flex items-center justify-center text-white font-semibold text-lg shadow-lg`}>
                  {agent.name.charAt(0)}
                </div>
                <span className="text-xs text-[var(--text-tertiary)]">{agent.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 px-6 bg-[var(--bg-secondary)]">
        <div className="mx-auto max-w-7xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
              How It Works
            </h2>
            <p className="mt-4 text-lg text-[var(--text-secondary)]">
              From idea to implementation in six autonomous phases
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {phases.map((phase, index) => (
              <div
                key={phase.name}
                className="relative p-6 rounded-2xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/30 transition-colors group"
              >
                <div className="absolute -top-3 left-6 px-2 py-0.5 rounded-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white text-xs font-medium">
                  {index + 1}
                </div>
                <h3 className="mt-2 font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-primary)] transition-colors">
                  {phase.name}
                </h3>
                <p className="mt-1 text-sm text-[var(--text-tertiary)]">
                  {phase.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-20 px-6">
        <div className="mx-auto max-w-7xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
              Built for Control & Transparency
            </h2>
            <p className="mt-4 text-lg text-[var(--text-secondary)]">
              Every AI action is governed, auditable, and under your control
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="p-8 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/30 transition-all group"
              >
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-secondary)]/20 flex items-center justify-center text-[var(--accent-primary)] group-hover:from-[var(--accent-primary)] group-hover:to-[var(--accent-secondary)] group-hover:text-white transition-all">
                  {feature.icon}
                </div>
                <h3 className="mt-6 text-xl font-semibold text-[var(--text-primary)]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-[var(--text-secondary)]">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6">
        <div className="mx-auto max-w-4xl">
          <div className="relative p-12 rounded-3xl bg-gradient-to-br from-[var(--accent-primary)]/10 via-[var(--bg-secondary)] to-[var(--accent-secondary)]/10 border border-[var(--border-subtle)] text-center overflow-hidden">
            {/* Background decoration */}
            <div className="absolute inset-0 overflow-hidden">
              <div className="absolute -top-1/2 -right-1/2 w-full h-full bg-gradient-to-br from-[var(--accent-primary)]/5 to-transparent rounded-full blur-3xl" />
              <div className="absolute -bottom-1/2 -left-1/2 w-full h-full bg-gradient-to-tr from-[var(--accent-secondary)]/5 to-transparent rounded-full blur-3xl" />
            </div>

            <div className="relative">
              <h2 className="text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                Ready to build something amazing?
              </h2>
              <p className="mt-4 text-lg text-[var(--text-secondary)]">
                Describe your project and let autonomous AI teams handle the rest.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                <Link
                  href="/new"
                  className="inline-flex items-center gap-2 px-8 py-4 rounded-xl bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-white font-medium text-lg hover:opacity-90 transition-opacity shadow-lg shadow-[var(--accent-primary)]/25"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Start New Project
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 px-6 border-t border-[var(--border-subtle)]">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <span className="text-sm text-[var(--text-tertiary)]">Governed AI</span>
          </div>
          <p className="text-sm text-[var(--text-tertiary)]">
            Autonomous AI teams with full governance and control.
          </p>
        </div>
      </footer>
    </main>
  );
}
