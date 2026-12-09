/**
 * Ping /api/health using a relative path so it works seamlessly in single-service
 * Render deployments and local Vite proxy dev without CORS issues.
 */
export async function pingHealth({ signal } = {}) {
  const response = await fetch("/api/health", {
    method: "GET",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return response.json();
}

/**
 * Send the user's message and conversation history to the /api/chat endpoint.
 * Returns { reply_text, audio_base64, audio_mime_type }.
 */
export async function sendChatTurn({ message, history, voice, mode = "english", signal }) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message,
      history,
      voice,
      mode,
    }),
    signal,
  });

  if (!response.ok) {
    let detail = `Server returned status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // Ignore JSON parsing failure on non-JSON error responses.
    }
    throw new Error(detail);
  }

  const payload = await response.json();
  if (!payload?.reply_text || !payload?.audio_base64) {
    throw new Error("Invalid response received from conversation server.");
  }

  return payload;
}
