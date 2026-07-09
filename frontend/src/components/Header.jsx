import React from "react";
import { Stethoscope, Sparkles } from "lucide-react";

export default function Header() {
  const provider = "Gemini 2.5 Pro"; // display hint only
  return (
    <header
      className="h-14 shrink-0 border-b border-neutral-200 bg-white flex items-center justify-between px-6"
      data-testid="app-header"
    >
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-md bg-neutral-900 flex items-center justify-center">
          <Stethoscope className="w-4 h-4 text-white" strokeWidth={1.75} />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-tight text-neutral-900">MedConnect CRM</div>
          <div className="text-[10px] font-medium text-neutral-500 -mt-0.5">HCP Interaction Module</div>
        </div>
      </div>
      <div className="flex items-center gap-2 text-xs text-neutral-600">
        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-100">
          <Sparkles className="w-3 h-3" strokeWidth={1.75} />
          LangGraph · {provider}
        </span>
      </div>
    </header>
  );
}
