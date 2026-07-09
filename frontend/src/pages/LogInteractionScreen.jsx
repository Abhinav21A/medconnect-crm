import React, { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchHcps } from "@/store/hcpsSlice";
import { fetchInteractions } from "@/store/interactionsSlice";
import { fetchCatalog } from "@/store/catalogSlice";
import Header from "@/components/Header";
import InteractionList from "@/components/InteractionList";
import LogInteractionForm from "@/components/LogInteractionForm";
import AiAssistantPanel from "@/components/AiAssistantPanel";

export default function LogInteractionScreen() {
  const dispatch = useDispatch();
  const editing = useSelector((s) => s.interactions.editing);

  useEffect(() => {
    dispatch(fetchHcps());
    dispatch(fetchInteractions());
    dispatch(fetchCatalog());
  }, [dispatch]);

  return (
    <div className="h-screen flex flex-col bg-[#FAFAFA]" data-testid="app-root">
      <Header />
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT — form + list */}
        <main className="flex-1 overflow-y-auto thin-scroll" data-testid="main-content">
          <div className="max-w-4xl mx-auto px-8 py-8 space-y-8">
            <div>
              <div className="text-[11px] font-semibold tracking-widest uppercase text-neutral-500">
                {editing ? "Editing" : "New"} · HCP Module
              </div>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-900" data-testid="page-title">
                Log HCP Interaction
              </h1>
              <p className="mt-1 text-sm text-neutral-500 max-w-xl">
                Capture the outcome of your field visit. The AI Assistant on the right can help you
                summarize notes, infer sentiment, and plan follow-ups — powered by a LangGraph agent.
              </p>
            </div>

            <LogInteractionForm />
            <InteractionList />
          </div>
        </main>

        {/* RIGHT — AI assistant */}
        <aside
          className="w-[380px] shrink-0 bg-[#F4F4F5] border-l border-neutral-200 flex flex-col"
          data-testid="ai-assistant-panel"
        >
          <AiAssistantPanel />
        </aside>
      </div>
    </div>
  );
}
