import { getTokens } from "./auth";
import { apiBaseUrl } from "./api";

export interface StreamEvent {
  type: string;
  timestamp: string;
  [key: string]: unknown;
}

export interface AgentActivityEvent extends StreamEvent {
  type: "agent_activity" | "user_instruction";
  agentName?: string;
  activity: string;
  phase: string;
  data?: Record<string, unknown>;
}

export interface PhaseEvent extends StreamEvent {
  type: "phase_started" | "phase_completed" | "phase_approved";
  phase: string;
  workflowId: string;
}

export interface WorkflowEvent extends StreamEvent {
  type: "connected" | "ping" | "workflow_complete" | "workflow_failed";
  workflowId: string;
}

export type ActivityStreamEvent = AgentActivityEvent | PhaseEvent | WorkflowEvent | StreamEvent;

export interface StreamOptions {
  onEvent: (event: ActivityStreamEvent) => void;
  onError?: (error: Error) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

/**
 * Connect to the activity stream for a workflow using Server-Sent Events
 * Returns an unsubscribe function to close the connection
 */
export function connectToActivityStream(
  workflowId: string,
  options: StreamOptions
): () => void {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    options.onError?.(new Error("Not authenticated"));
    return () => {};
  }

  // EventSource doesn't support custom headers, so we use fetch with ReadableStream
  const controller = new AbortController();
  let isConnected = false;

  const connect = async () => {
    try {
      const response = await fetch(
        `${apiBaseUrl}/api/v1/workflows/${workflowId}/activity-stream`,
        {
          headers: {
            Authorization: `Bearer ${tokens.accessToken}`,
            Accept: "text/event-stream",
          },
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(`Stream connection failed: ${response.status}`);
      }

      if (!response.body) {
        throw new Error("No response body for stream");
      }

      isConnected = true;
      options.onConnect?.();

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          isConnected = false;
          options.onDisconnect?.();
          break;
        }

        buffer += decoder.decode(value, { stream: true });

        // Parse SSE events from buffer
        const lines = buffer.split("\n");
        buffer = lines.pop() || ""; // Keep incomplete line in buffer

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              options.onEvent(data as ActivityStreamEvent);
            } catch (e) {
              // Invalid JSON, skip
            }
          }
        }
      }
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        // Connection was intentionally closed
        return;
      }
      isConnected = false;
      options.onError?.(error as Error);
      options.onDisconnect?.();
    }
  };

  connect();

  // Return unsubscribe function
  return () => {
    controller.abort();
    isConnected = false;
  };
}

/**
 * Connect to WebSocket for workflow events
 * This is an alternative to SSE that works with our existing socket.io setup
 */
export function connectToWorkflowSocket(
  workflowId: string,
  projectId: string,
  options: {
    onPhaseStarted?: (data: { phase: string; workflowId: string }) => void;
    onPhaseCompleted?: (data: { phase: string; workflowId: string }) => void;
    onAgentActivity?: (data: { agentName: string; activity: string; phase: string }) => void;
    onBudgetWarning?: (data: { tokensUsed: number; tokenBudget: number }) => void;
    onQualityBlocked?: (data: { errors: string[] }) => void;
    onTaskProgress?: (data: { taskId: string; status: string }) => void;
    onUserInstruction?: (data: { message: string; phase: string }) => void;
    onPhaseApproved?: (data: { phase: string; feedback?: string }) => void;
    onFilesUpdated?: (data: { files: Record<string, string>; updatedPaths: string[]; feedback: string }) => void;
    onFeedbackProcessing?: (data: { feedback: string; status: string }) => void;
    onFeedbackFailed?: (data: { error: string }) => void;
    onReasoningStep?: (data: { step: string; message: string; details?: string[] }) => void;
    onChangeSummary?: (data: { message: string; filesChanged: string[]; tokensUsed: number }) => void;
    onClarificationNeeded?: (data: { question: string; options?: string[]; context?: string }) => void;
    onRiskWarning?: (data: {
      riskAssessment: {
        overallRisk: 'low' | 'medium' | 'high' | 'critical';
        riskScore: number;
        warnings: string[];
        recommendations: string[];
        requiresExpertReview: boolean;
        disclaimerRequired: boolean;
      };
    }) => void;
    onRootCauseAnalysis?: (data: {
      category: string;
      summary: string;
      rootCauses: string[];
      suggestions: string[];
      isRecoverable: boolean;
      suggestedAction: string;
    }) => void;
    onComplete?: () => void;
    onFailed?: (reason: string, rootCause?: { category: string; summary: string; suggestions: string[] }) => void;
    onError?: (error: Error) => void;
    onConnected?: () => void;
  }
): () => void {
  // Dynamically import socket.io-client to avoid SSR issues
  let socket: import("socket.io-client").Socket | null = null;
  let isJoined = false;

  const setup = async () => {
    try {
      const { io } = await import("socket.io-client");

      // Use the API base URL for socket connection (socket.io handles the protocol)
      const socketUrl = apiBaseUrl;
      console.log("[WS] Connecting to:", socketUrl, "for project:", projectId, "workflow:", workflowId);

      socket = io(`${socketUrl}/ws`, {
        transports: ["websocket", "polling"], // Allow fallback to polling
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 20000,
      });

      socket.on("connect", () => {
        console.log("[WS] Connected with socket ID:", socket?.id);
        console.log("[WS] Joining project room:", projectId);

        // Track if callback was received
        let callbackReceived = false;

        // Use callback to confirm room join
        socket?.emit("join:project", { projectId }, (response: { success?: boolean; room?: string }) => {
          callbackReceived = true;
          if (response?.success) {
            console.log("[WS] Successfully joined room:", response.room);
            isJoined = true;
            options.onConnected?.();
          } else {
            console.warn("[WS] Room join returned without success:", response);
            // Still mark as joined since the emit happened
            isJoined = true;
            options.onConnected?.();
          }
        });

        // Fallback: if callback not received in 2 seconds, assume joined anyway
        // (Some WebSocket setups don't support acknowledgments properly)
        setTimeout(() => {
          if (!callbackReceived && !isJoined) {
            console.warn("[WS] Room join callback timeout - assuming joined");
            isJoined = true;
            options.onConnected?.();
          }
        }, 2000);
      });

      socket.on("connect_error", (error) => {
        console.error("[WS] Connection error:", error.message);
        options.onError?.(new Error(`WebSocket connection error: ${error.message}`));
      });

      socket.on("disconnect", (reason) => {
        console.log("[WS] Disconnected:", reason);
        isJoined = false;
      });

      socket.on("reconnect", (attemptNumber) => {
        console.log("[WS] Reconnected after", attemptNumber, "attempts");
        // Rejoin room after reconnection
        if (projectId) {
          socket?.emit("join:project", { projectId }, (response: { success: boolean; room: string }) => {
            if (response?.success) {
              console.log("[WS] Rejoined room after reconnect:", response.room);
              isJoined = true;
            }
          });
        }
      });

      // Debug: log all events from server (except ping/pong)
      socket.onAny((eventName, ...args) => {
        if (eventName !== 'ping' && eventName !== 'pong') {
          console.log("[WS] 📨 Event received:", eventName, JSON.stringify(args).slice(0, 200));
        }
      });

      socket.on("workflow:phase_started", (data) => {
        console.log("[WS] Received phase_started:", data);
        if (data.workflowId === workflowId) {
          options.onPhaseStarted?.(data);
        }
      });

      socket.on("workflow:phase_completed", (data) => {
        console.log("[WS] Received phase_completed:", data);
        if (data.workflowId === workflowId) {
          options.onPhaseCompleted?.(data);
        }
      });

      socket.on("workflow:agent_activity", (data) => {
        console.log("[WS] Received agent_activity:", data);
        if (data.workflowId === workflowId) {
          options.onAgentActivity?.(data);
        }
      });

      socket.on("workflow:budget_warning", (data) => {
        if (data.workflowId === workflowId) {
          options.onBudgetWarning?.(data);
        }
      });

      socket.on("workflow:quality_blocked", (data) => {
        if (data.workflowId === workflowId) {
          options.onQualityBlocked?.(data);
        }
      });

      socket.on("workflow:task_progress", (data) => {
        if (data.workflowId === workflowId) {
          options.onTaskProgress?.(data);
        }
      });

      socket.on("workflow:user_instruction", (data) => {
        if (data.workflowId === workflowId) {
          options.onUserInstruction?.(data);
        }
      });

      socket.on("workflow:phase_approved", (data) => {
        if (data.workflowId === workflowId) {
          options.onPhaseApproved?.(data);
        }
      });

      // Real-time file update events for interactive feedback
      socket.on("workflow:files_updated", (data) => {
        console.log("[WS] Received files_updated:", data);
        if (data.workflowId === workflowId) {
          options.onFilesUpdated?.(data);
        }
      });

      socket.on("workflow:feedback_processing", (data) => {
        console.log("[WS] Received feedback_processing:", data);
        if (data.workflowId === workflowId) {
          options.onFeedbackProcessing?.(data);
        }
      });

      socket.on("workflow:feedback_failed", (data) => {
        console.log("[WS] Received feedback_failed:", data);
        if (data.workflowId === workflowId) {
          options.onFeedbackFailed?.(data);
        }
      });

      // Reasoning step events for chain-of-thought display
      socket.on("workflow:reasoning_step", (data) => {
        console.log("[WS] Received reasoning_step:", data);
        if (data.workflowId === workflowId) {
          options.onReasoningStep?.(data);
        }
      });

      // Change summary events
      socket.on("workflow:change_summary", (data) => {
        console.log("[WS] Received change_summary:", data);
        if (data.workflowId === workflowId) {
          options.onChangeSummary?.(data);
        }
      });

      // Clarification needed events
      socket.on("workflow:clarification_needed", (data) => {
        console.log("[WS] Received clarification_needed:", data);
        if (data.workflowId === workflowId) {
          options.onClarificationNeeded?.(data);
        }
      });

      // Risk warning events
      socket.on("workflow:risk_warning", (data) => {
        console.log("[WS] Received risk_warning:", data);
        options.onRiskWarning?.(data);
      });

      socket.on("workflow:completed", (data) => {
        if (data.workflowId === workflowId) {
          options.onComplete?.();
        }
      });

      socket.on("workflow:failed", (data) => {
        if (data.workflowId === workflowId) {
          options.onFailed?.(data.reason || "Unknown error", data.rootCause);
        }
      });

      socket.on("error", (error) => {
        options.onError?.(new Error(error));
      });
    } catch (error) {
      options.onError?.(error as Error);
    }
  };

  setup();

  // Return cleanup function
  return () => {
    if (socket) {
      socket.emit("leave:project", { projectId });
      socket.disconnect();
      socket = null;
    }
  };
}

/**
 * Fetch recent activity log for a workflow
 */
export async function fetchActivityLog(workflowId: string): Promise<{
  workflowId: string;
  activities: ActivityStreamEvent[];
  count: number;
}> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }

  const response = await fetch(
    `${apiBaseUrl}/api/v1/workflows/${workflowId}/activity`,
    {
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch activity log: ${response.status}`);
  }

  return response.json();
}

/**
 * Send instruction to AI during workflow execution
 * This stores the instruction for future phase processing
 */
export async function sendInstruction(
  workflowId: string,
  message: string
): Promise<{ success: boolean; message: string }> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }

  const response = await fetch(
    `${apiBaseUrl}/api/v1/workflows/${workflowId}/instruction`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to send instruction: ${response.status}`);
  }

  return response.json();
}

/**
 * Apply user feedback and immediately regenerate affected files
 * This is the interactive mode - changes happen in real-time
 */
export async function applyFeedback(
  workflowId: string,
  message: string,
  targetFiles?: string[]
): Promise<{
  success: boolean;
  message: string;
  filesUpdated: string[];
  tokensUsed: number;
}> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }

  const response = await fetch(
    `${apiBaseUrl}/api/v1/workflows/${workflowId}/apply-feedback`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message, targetFiles }),
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to apply feedback: ${response.status}`);
  }

  return response.json();
}

/**
 * Approve a phase for complex projects
 */
export async function approvePhase(
  workflowId: string,
  phase: string,
  feedback?: string
): Promise<{ success: boolean; message: string }> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }

  const response = await fetch(
    `${apiBaseUrl}/api/v1/workflows/${workflowId}/phases/${phase}/approve`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ phase, feedback }),
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to approve phase: ${response.status}`);
  }

  return response.json();
}

/**
 * Respond to a mid-workflow clarification request from the AI.
 * Use this when the workflow is paused waiting for user clarification.
 */
export async function respondToClarification(
  workflowId: string,
  response: {
    selectedOptionId?: string;
    customResponse?: string;
    additionalContext?: string;
  }
): Promise<{
  id: string;
  status: string;
  currentPhase: string;
  progress: number;
  isRunning: boolean;
}> {
  const tokens = getTokens();
  if (!tokens?.accessToken) {
    throw new Error("Not authenticated");
  }

  const apiResponse = await fetch(
    `${apiBaseUrl}/api/v1/workflows/${workflowId}/clarification`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(response),
    }
  );

  if (!apiResponse.ok) {
    const errorData = await apiResponse.json().catch(() => ({}));
    throw new Error(errorData.message || `Failed to respond to clarification: ${apiResponse.status}`);
  }

  return apiResponse.json();
}
