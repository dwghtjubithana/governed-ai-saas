"use client";

import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/Badge";
import {
  AlertEvent,
  fetchAlerts,
  fetchUnreadCount,
  markAlertRead,
  markAllAlertsRead,
} from "@/lib/alerts-api";

export function AlertsBell() {
  const { token } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Poll unread count
  useEffect(() => {
    if (!token) return;
    const load = async () => {
      try {
        const count = await fetchUnreadCount(token);
        setUnreadCount(count);
      } catch {
        // Alerts may not be available
      }
    };
    load();
    const interval = setInterval(load, 30_000); // Poll every 30s
    return () => clearInterval(interval);
  }, [token]);

  // Real-time WebSocket updates
  useEffect(() => {
    if (!token) return;

    const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";
    const socket: Socket = io(`${apiBase}/ws`, {
      transports: ["websocket"],
      autoConnect: true,
    });

    socket.on("alert:new", (event: AlertEvent) => {
      setUnreadCount((prev) => prev + 1);
      // If panel is open, prepend the new alert
      setAlerts((prev) => {
        if (prev.length === 0) return prev; // Only update if alerts were loaded
        return [event, ...prev].slice(0, 20);
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [token]);

  // Click outside to close
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const loadAlerts = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await fetchAlerts(token, { limit: 20 });
      setAlerts(data);
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = () => {
    if (!open) {
      loadAlerts();
    }
    setOpen(!open);
  };

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    try {
      await markAlertRead(id, token);
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    try {
      await markAllAlertsRead(token);
      setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const severityColor = (severity: string) => {
    switch (severity) {
      case "critical": return "text-[var(--accent-error)]";
      case "warning": return "text-[var(--accent-warning)]";
      default: return "text-[var(--accent-primary)]";
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleToggle}
        className="relative p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors"
        title="Alerts"
      >
        <svg className="w-5 h-5 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-[var(--accent-error)] text-white text-[10px] font-bold px-1">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-[var(--bg-primary)] border border-[var(--border-default)] rounded-lg shadow-xl z-50 max-h-[480px] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
            <p className="text-sm font-medium text-[var(--text-primary)]">Alerts</p>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs text-[var(--accent-primary)] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Alert list */}
          <div className="overflow-y-auto flex-1">
            {loading ? (
              <p className="p-4 text-xs text-[var(--text-tertiary)]">Loading...</p>
            ) : alerts.length === 0 ? (
              <p className="p-4 text-xs text-[var(--text-tertiary)]">No alerts yet.</p>
            ) : (
              alerts.map((alert) => (
                <button
                  key={alert.id}
                  onClick={() => !alert.read && handleMarkRead(alert.id)}
                  className={`w-full text-left px-4 py-3 border-b border-[var(--border-subtle)] last:border-0 hover:bg-[var(--bg-secondary)] transition-colors ${
                    !alert.read ? "bg-[var(--accent-primary)]/5" : ""
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {!alert.read && (
                      <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] mt-1.5 flex-shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className={`text-xs font-medium ${severityColor(alert.severity)}`}>
                          {alert.title}
                        </p>
                        <Badge
                          variant={alert.severity === "critical" ? "error" : alert.severity === "warning" ? "warning" : "info"}
                          size="sm"
                        >
                          {alert.alertType.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                        {alert.message}
                      </p>
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                        {new Date(alert.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
