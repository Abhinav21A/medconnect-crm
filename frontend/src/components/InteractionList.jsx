import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { format } from "date-fns";
import { startEditing, deleteInteraction } from "@/store/interactionsSlice";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

const sentClass = {
  Positive: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Neutral:  "bg-neutral-100 text-neutral-700 border-neutral-200",
  Negative: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function InteractionList() {
  const dispatch = useDispatch();
  const { items } = useSelector((s) => s.interactions);
  const { items: hcps } = useSelector((s) => s.hcps);
  const hcpMap = Object.fromEntries(hcps.map((h) => [h.id, h]));

  return (
    <section className="bg-white rounded-lg border border-neutral-200" data-testid="interaction-list">
      <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold tracking-widest uppercase text-neutral-500">
            Recent Interactions
          </div>
          <div className="text-sm text-neutral-500">Latest logs across all HCPs · {items.length} total</div>
        </div>
      </div>
      <ul className="divide-y divide-neutral-100">
        {items.length === 0 && (
          <li className="px-6 py-8 text-sm text-neutral-500" data-testid="empty-list">
            No interactions yet. Log your first one above ↑
          </li>
        )}
        {items.map((it) => {
          const hcp = hcpMap[it.hcp_id];
          return (
            <li key={it.id} className="px-6 py-4 flex items-start gap-4 hover:bg-neutral-50" data-testid={`interaction-row-${it.id}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-neutral-900 truncate">{hcp?.name || "—"}</span>
                  <span className="text-xs text-neutral-500">· {it.interaction_type}</span>
                  <Badge variant="outline" className={`text-[10px] py-0 ${sentClass[it.sentiment]}`}>{it.sentiment}</Badge>
                </div>
                <div className="text-xs text-neutral-500 mt-0.5">
                  {it.date} {it.time} · {it.topics?.slice(0, 3).join(", ") || "no topics"}
                </div>
                {it.key_outcomes && <div className="text-xs text-neutral-600 mt-1 line-clamp-2">{it.key_outcomes}</div>}
              </div>
              <div className="text-[10px] text-neutral-400 whitespace-nowrap">
                {it.created_at ? format(new Date(it.created_at), "MMM d, HH:mm") : ""}
              </div>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" onClick={() => dispatch(startEditing(it.id))} data-testid={`edit-btn-${it.id}`}>
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                <Button size="icon" variant="ghost" onClick={async () => {
                  try { await dispatch(deleteInteraction(it.id)).unwrap(); toast.success("Deleted"); }
                  catch { toast.error("Delete failed"); }
                }} data-testid={`delete-btn-${it.id}`}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
