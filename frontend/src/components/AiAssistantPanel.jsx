import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Sparkles, Send, Wrench, Loader2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { addMessage, setStreaming } from "@/store/chatSlice";
import { patchDraft, fetchInteractions } from "@/store/interactionsSlice";
import { API } from "@/lib/api";
import { toast } from "sonner";

const TOOL_LABEL = {
  log_interaction: "Log interaction",
  edit_interaction: "Edit interaction",
  summarize_interaction: "Summarize",
  analyze_sentiment: "Analyze sentiment",
  suggest_follow_up: "Suggest follow-ups",
  chat: "Chat",
};

const QUICK = [
  { label: "Summarize my notes", prompt: (v) => `Summarize this raw note: ${v || "…"}` },
  { label: "Infer sentiment", prompt: (v) => `Infer HCP sentiment from: ${v || "…"}` },
  { label: "Suggest follow-ups", prompt: (v) => `Suggest 3-5 follow-ups for: ${v || "…"}` },
];

export default function AiAssistantPanel() {
  const dispatch = useDispatch();
  const { messages, sessionId, streaming } = useSelector((s) => s.chat);
  const draft = useSelector((s) => s.interactions.draft);
  const editing = useSelector((s) => s.interactions.editing);
  const [input, setInput] = useState("");
  const scrollerRef = useRef(null);

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
  }, [messages, streaming]);

  const send = async (text) => {
    const payload = (text ?? input).trim();
    if (!payload || streaming) return;
    setInput("");
    dispatch(addMessage({ id: crypto.randomUUID(), role: "user", content: payload }));
    dispatch(setStreaming(true));

    try {
      const res = await fetch(`${API}/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          message: payload,
          context_hcp_id: draft?.hcp_id || null,
          context_interaction_id: editing || null,
        }),
      });
      if (!res.ok || !res.body) throw new Error("Agent request failed");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const p of parts) handleSseChunk(p);
      }
    } catch (e) {
      toast.error("AI request failed");
      dispatch(addMessage({ id: crypto.randomUUID(), role: "assistant", content: "Sorry — I couldn't reach the agent." }));
    } finally {
      dispatch(setStreaming(false));
    }
  };

  const handleSseChunk = (chunk) => {
    const line = chunk.split("\n").find((l) => l.startsWith("data: "));
    if (!line) return;
    const raw = line.slice(6).trim();
    if (raw === "[DONE]") return;
    let ev;
    try { ev = JSON.parse(raw); } catch { return; }

    if (ev.type === "tool_call") {
      dispatch(addMessage({ id: crypto.randomUUID(), role: "tool", tool: ev.tool, content: `Calling tool: ${TOOL_LABEL[ev.tool] || ev.tool}` }));
    } else if (ev.type === "tool_result") {
      applyToolResultToDraft(ev.tool, ev.data);
      dispatch(addMessage({
        id: crypto.randomUUID(), role: "tool", tool: ev.tool,
        content: `Tool ${ev.tool} → ${ev.data?.ok ? "ok" : "failed"}`,
      }));
      if (ev.tool === "log_interaction" && ev.data?.ok) dispatch(fetchInteractions());
      if (ev.tool === "edit_interaction" && ev.data?.ok) dispatch(fetchInteractions());
    } else if (ev.type === "final") {
      dispatch(addMessage({ id: crypto.randomUUID(), role: "assistant", content: ev.content }));
    } else if (ev.type === "error") {
      dispatch(addMessage({ id: crypto.randomUUID(), role: "assistant", content: `Error: ${ev.content}` }));
    }
  };

  const applyToolResultToDraft = (tool, data) => {
    if (!data?.ok) return;
    if (tool === "summarize_interaction") {
      const patch = {};
      if (data.summary) patch.ai_summary = data.summary;
      if (Array.isArray(data.topics) && data.topics.length) patch.topics = uniq([...(draft?.topics || []), ...toStrArr(data.topics)]);
      if (Array.isArray(data.attendees) && data.attendees.length) patch.attendees = uniq([...(draft?.attendees || []), ...toStrArr(data.attendees)]);
      if (Array.isArray(data.materials_shared)) patch.materials_shared = uniq([...(draft?.materials_shared || []), ...toStrArr(data.materials_shared)]);
      if (Array.isArray(data.samples_distributed)) patch.samples_distributed = uniq([...(draft?.samples_distributed || []), ...toStrArr(data.samples_distributed)]);
      if (data.key_outcomes) patch.key_outcomes = data.key_outcomes;
      if (Object.keys(patch).length) dispatch(patchDraft(patch));
      toast.success("Summary applied to the form");
    } else if (tool === "analyze_sentiment") {
      if (data.sentiment) dispatch(patchDraft({ sentiment: data.sentiment }));
      toast.success(`Sentiment set to ${data.sentiment}`);
    } else if (tool === "suggest_follow_up") {
      const lines = Array.isArray(data.follow_up_actions) ? data.follow_up_actions.map((x, i) => `${i + 1}. ${x}`).join("\n") : "";
      if (lines) dispatch(patchDraft({ follow_up_actions: lines }));
      toast.success("Follow-ups applied");
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-neutral-200 flex items-center gap-2 bg-white/60">
        <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-white" strokeWidth={1.75} />
        </div>
        <div>
          <div className="text-sm font-semibold text-neutral-900">AI Assistant</div>
          <div className="text-[10px] text-neutral-500 -mt-0.5">LangGraph · 5 tools available</div>
        </div>
      </div>

      <div ref={scrollerRef} className="flex-1 overflow-y-auto thin-scroll px-5 py-4 space-y-4" data-testid="ai-chat-scroller">
        {messages.length === 0 && (
          <div className="text-xs text-neutral-500 leading-relaxed" data-testid="ai-empty-state">
            <div className="text-neutral-600 font-medium mb-1">How can I help?</div>
            Log interaction details here (e.g. &ldquo;Dr. Priya is interested in Cardio-X for cardiovascular efficacy, mentioned competitor&rsquo;s brochure&rdquo;)
            or ask me to summarize, infer sentiment, or plan follow-ups.
          </div>
        )}

        {messages.map((m) => (
          <MessageBubble key={m.id} m={m} />
        ))}

        {streaming && (
          <div className="flex items-center gap-2 text-xs text-neutral-500" data-testid="ai-thinking">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking…
          </div>
        )}
      </div>

      <div className="px-5 py-3 border-t border-neutral-200 bg-white space-y-2">
        <div className="flex gap-1.5 flex-wrap" data-testid="ai-quick-actions">
          {QUICK.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => send(q.prompt(draft?.voice_transcript || draft?.key_outcomes || ""))}
              className="text-[11px] px-2 py-1 rounded-full border border-neutral-200 bg-neutral-50 hover:bg-white text-neutral-700"
              data-testid={`quick-${q.label.replace(/\s+/g, "-").toLowerCase()}`}
            >
              {q.label}
            </button>
          ))}
        </div>

        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
          }}
          placeholder="Describe interaction… (Shift+Enter for newline)"
          className="min-h-[60px] resize-none"
          data-testid="ai-input"
        />
        <div className="flex justify-end">
          <Button onClick={() => send()} disabled={streaming || !input.trim()} className="bg-neutral-900 hover:bg-neutral-800 text-white" data-testid="ai-send-btn">
            <Send className="w-4 h-4 mr-1.5" /> Send
          </Button>
        </div>
      </div>
    </div>
  );
}

function MessageBubble({ m }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end" data-testid="msg-user">
        <div className="max-w-[85%] bg-neutral-900 text-white text-sm px-3 py-2 rounded-lg rounded-tr-sm whitespace-pre-wrap">
          {m.content}
        </div>
      </div>
    );
  }
  if (m.role === "tool") {
    return (
      <div className="flex items-center gap-1.5 text-[11px] text-neutral-500" data-testid={`msg-tool-${m.tool}`}>
        <Wrench className="w-3 h-3" />
        <Badge variant="outline" className="text-[10px] py-0 px-1.5 border-neutral-300 bg-white">{m.tool}</Badge>
        <span>{m.content}</span>
      </div>
    );
  }
  return (
    <div className="text-sm text-neutral-800 whitespace-pre-wrap leading-relaxed" data-testid="msg-assistant">
      {m.content}
    </div>
  );
}

const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
const toStrArr = (arr) => arr.map((x) => (typeof x === "string" ? x : x?.item || x?.name || JSON.stringify(x)));
