"use client";

import { useEffect, useRef, useState } from "react";

function getApiUrl() {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (process.env.NODE_ENV === "production") return "";
  if (typeof window === "undefined") return "http://localhost:3001";
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

type DocumentItem = {
  id: string;
  title: string;
  versions: Array<{ id: string; status: string; filename: string; error?: string | null }>;
};

type Citation = {
  documentId: string;
  documentTitle: string;
  filename: string;
  pageStart: number;
  pageEnd: number;
  excerpt: string;
};

type Message = { id: string; role: "user" | "assistant"; content: string; citations?: Citation[] };

function getDocumentStatusLabel(status?: string) {
  switch (status) {
    case "PROCESSING":
      return "Getting your PDF ready…";
    case "READY":
      return "Ready to chat";
    case "FAILED":
      return "Upload failed";
    default:
      return "Uploading…";
  }
}

export default function Home() {
  const [user, setUser] = useState<{ email: string } | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function api(path: string, options: RequestInit = {}) {
    let response: Response;
    try {
      response = await fetch(`${getApiUrl()}${path}`, {
        ...options,
        credentials: "include",
        headers: options.body instanceof FormData ? options.headers : { "Content-Type": "application/json", ...options.headers }
      });
    } catch {
      throw new Error(process.env.NODE_ENV === "production"
        ? "Can't reach the API. Check that the backend is running and API_ORIGIN is set in Vercel."
        : `Can't reach the API at ${getApiUrl()}. Start the API with "pnpm dev" from the project root.`);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({ error: "Request failed" }));
      throw new Error(body.error || "Request failed");
    }
    return response;
  }

  async function loadDocuments() {
    const response = await api("/api/documents");
    setDocuments(await response.json());
  }

  useEffect(() => {
    api("/api/auth/me").then(async (response) => {
      setUser(await response.json());
      await loadDocuments();
    }).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(loadDocuments, 4000);
    return () => clearInterval(timer);
  }, [user]);

  async function submitAuth(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const response = await api(`/api/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      setUser(await response.json());
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    }
  }

  async function uploadFile(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setError("");
    setUploading(true);
    try {
      await api("/api/documents", { method: "POST", body: form });
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      input.value = "";
    }
  }

  async function deleteDocument(id: string) {
    if (!window.confirm("Delete this document and all indexed data?")) return;
    await api(`/api/documents/${id}`, { method: "DELETE" });
    setSelected((current) => current.filter((value) => value !== id));
    setChatId(null);
    setMessages([]);
    await loadDocuments();
  }

  async function createChat() {
    setError("");
    if (!selected.length) {
      setError("Select at least one document");
      return;
    }
    try {
      const response = await api("/api/chats", {
        method: "POST",
        body: JSON.stringify({ documentIds: selected, title: "Document chat" })
      });
      const chat = await response.json();
      setChatId(chat.id);
      setMessages([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create chat");
    }
  }

  async function sendQuestion(event: React.FormEvent) {
    event.preventDefault();
    if (!chatId || !question.trim() || streaming) return;
    const text = question.trim();
    setQuestion("");
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", content: text }]);
    setStreaming(true);
    const assistantId = crypto.randomUUID();
    setMessages((current) => [...current, { id: assistantId, role: "assistant", content: "" }]);

    try {
      const response = await fetch(`${getApiUrl()}/api/chats/${chatId}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text })
      });
      if (!response.ok || !response.body) throw new Error("Chat request failed");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          if (part.startsWith("event: citations")) {
            const data = part.split("\ndata: ")[1];
            if (data) {
              const citations = JSON.parse(data) as Citation[];
              setMessages((current) => current.map((message) => message.id === assistantId ? { ...message, citations } : message));
            }
          } else if (part.startsWith("event: error")) {
            const data = part.split("\ndata: ")[1];
            const parsed = data ? JSON.parse(data) : { error: "Chat provider unavailable" };
            setError(parsed.error);
          } else {
            const line = part.split("\n").find((item) => item.startsWith("data: "));
            if (!line) continue;
            const data = line.slice(6);
            if (data === "[DONE]") continue;
            const parsed = JSON.parse(data) as { token?: string };
            if (parsed.token) {
              setMessages((current) => current.map((message) =>
                message.id === assistantId ? { ...message, content: message.content + parsed.token } : message
              ));
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat provider unavailable");
    } finally {
      setStreaming(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  if (!user) {
    return (
      <main className="auth card">
        <div className="brand">Docu Chat</div>
        <h1>{authMode === "login" ? "Welcome back" : "Create your account"}</h1>
        <form onSubmit={submitAuth}>
          <input className="input" type="email" required placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          <div style={{ height: 10 }} />
          <div className="password-field">
            <input className="input" type={showPassword ? "text" : "password"} required minLength={8} placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <button
              className="password-toggle"
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.8 10.8 0 0112 5c5.5 0 9 7 9 7a15.7 15.7 0 01-3 3.8M6.2 6.2C3.9 7.8 3 12 3 12s3.5 7 9 7a10.7 10.7 0 004.1-.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                  <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              )}
            </button>
          </div>
          {error && <p style={{ color: "#f87171" }}>{error}</p>}
          <div style={{ height: 12 }} />
          <button className="button" type="submit">{authMode === "login" ? "Sign in" : "Sign up"}</button>
        </form>
        <p className="muted">
          <button className="secondary" style={{ border: 0, color: "#cbd5e1", padding: 6 }} onClick={() => setAuthMode(authMode === "login" ? "signup" : "login")}>
            {authMode === "login" ? "Create account" : "Use existing account"}
          </button>
        </p>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Docu Chat</div>
        <input ref={fileRef} hidden type="file" accept="application/pdf" onChange={uploadFile} disabled={uploading} />
        <button className="button upload-button" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading && <span className="spinner" aria-hidden="true" />}
          {uploading ? "Uploading PDF…" : "Upload PDF"}
        </button>
        {uploading && <p className="upload-status" role="status" aria-live="polite">Uploading your PDF. Keep this page open.</p>}
        {error && <p style={{ color: "#f87171" }}>{error}</p>}
        <div style={{ marginTop: 20 }}>
          {documents.map((document) => (
            <div key={document.id}>
              <button
                className={`doc ${selected.includes(document.id) ? "selected" : ""}`}
                onClick={() => setSelected((current) => current.includes(document.id) ? current.filter((id) => id !== document.id) : [...current, document.id])}
                disabled={document.versions[0]?.status !== "READY"}
                aria-pressed={selected.includes(document.id)}
              >
                <strong className="doc-title">{document.title}</strong>
                <span className={`doc-statusline ${document.versions[0]?.status === "READY" ? "ready" : ""}`} role="status" aria-live="polite">
                  {["UPLOADING", "PROCESSING"].includes(document.versions[0]?.status || "") && <span className="spinner small" aria-hidden="true" />}
                  <span>{getDocumentStatusLabel(document.versions[0]?.status)}</span>
                </span>
                <span className="doc-filename muted">{document.versions[0]?.filename}</span>
                {document.versions[0]?.error && <span style={{ display: "block", color: "#f87171", fontSize: 12 }}>{document.versions[0].error}</span>}
              </button>
              <button className="danger" style={{ border: 0, borderRadius: 6, color: "white", padding: "6px 8px", marginTop: 6 }} onClick={() => deleteDocument(document.id)}>Delete</button>
            </div>
          ))}
        </div>
        <button className="secondary" style={{ border: 0, borderRadius: 8, color: "white", padding: "9px 12px", marginTop: 20, width: "100%" }} onClick={createChat} disabled={!selected.length}>Chat with selected</button>
        <button className="secondary" style={{ border: 0, borderRadius: 8, color: "white", padding: "9px 12px", marginTop: 8, width: "100%" }} onClick={logout}>Sign out</button>
      </aside>
      <main className="main">
        <div className="card" style={{ borderRadius: 0, borderLeft: 0, borderRight: 0, borderTop: 0 }}>
          <strong>{chatId ? "Document chat" : "Select documents to start"}</strong>
          <span className="muted" style={{ marginLeft: 12 }}>{user.email}</span>
        </div>
        <div className="chat">
          <div className="messages">
            {!chatId && (
              <section className="empty-chat" aria-live="polite">
                <div className="empty-chat-icon" aria-hidden="true">PDF</div>
                <h1>{documents.length ? "Choose a PDF to chat with" : "Upload a PDF to get started"}</h1>
                <p>
                  {documents.length
                    ? "Once your PDF is ready, select it from the list on the left, then choose “Chat with selected” to ask questions."
                    : "Upload a PDF first. Once it’s ready, select it from the list on the left, then choose “Chat with selected” to ask questions."}
                </p>
                {documents.length > 0 && selected.length > 0 && (
                  <p className="selection-hint" role="status">{selected.length} PDF{selected.length === 1 ? "" : "s"} selected. Choose “Chat with selected” to start asking questions.</p>
                )}
              </section>
            )}
            {messages.map((message) => (
              <div key={message.id} className={`message ${message.role}`}>
                {message.content || (streaming ? "Thinking..." : "")}
                {message.role === "assistant" && message.citations?.map((citation, index) => (
                  <div className="citation" key={`${citation.documentId}-${index}`} title={citation.excerpt}>
                    [{index + 1}] {citation.documentTitle} · {citation.filename} · p. {citation.pageStart}{citation.pageEnd !== citation.pageStart ? `-${citation.pageEnd}` : ""}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {chatId ? (
            <form className="composer" onSubmit={sendQuestion}>
              <input className="input" placeholder="Ask a question across your selected documents..." value={question} onChange={(event) => setQuestion(event.target.value)} disabled={streaming} />
              <button className="button" type="submit" disabled={streaming}>Send</button>
            </form>
          ) : (
            <div className="composer composer-disabled" role="status">Choose a PDF and start a chat before asking a question.</div>
          )}
        </div>
      </main>
    </div>
  );
}
