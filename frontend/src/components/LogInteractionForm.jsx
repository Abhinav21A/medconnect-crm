import React, { useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import {
  Mic, MicOff, Save, X, Plus, Calendar as CalIcon, Clock,
  Users, BookOpen, Package, Pill, MessageSquare,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  createInteraction, updateInteraction, stopEditing, setDraft, patchDraft,
} from "@/store/interactionsSlice";
import useVoiceRecognition from "@/hooks/useVoiceRecognition";

const TYPES = ["Meeting", "Call", "Email", "Event"];
const SENTIMENTS = [
  { key: "Positive", classes: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  { key: "Neutral",  classes: "border-neutral-300 bg-neutral-100 text-neutral-800" },
  { key: "Negative", classes: "border-rose-300 bg-rose-50 text-rose-800" },
];

const emptyDraft = () => ({
  hcp_id: "",
  interaction_type: "Meeting",
  date: new Date().toISOString().slice(0, 10),
  time: "10:00",
  attendees: [],
  topics: [],
  materials_shared: [],
  samples_distributed: [],
  sentiment: "Neutral",
  key_outcomes: "",
  follow_up_actions: "",
  ai_summary: "",
  voice_transcript: "",
});

export default function LogInteractionForm() {
  const dispatch = useDispatch();
  const { items: hcps } = useSelector((s) => s.hcps);
  const { materials, samples } = useSelector((s) => s.catalog);
  const draftFromStore = useSelector((s) => s.interactions.draft);
  const editing = useSelector((s) => s.interactions.editing);

  // Merge into local view — using store as source of truth
  const draft = useMemo(() => draftFromStore || emptyDraft(), [draftFromStore]);
  const set = (patch) => dispatch(patchDraft(patch));

  const [attendeeInput, setAttendeeInput] = useState("");
  const [topicInput, setTopicInput] = useState("");
  const [voiceConsent, setVoiceConsent] = useState(false);

  const voice = useVoiceRecognition({
    onFinal: (text) => set({ voice_transcript: (draft.voice_transcript || "") + " " + text }),
  });

  const addTag = (key, value, setter) => {
    const v = value.trim();
    if (!v) return;
    if ((draft[key] || []).includes(v)) return;
    set({ [key]: [...(draft[key] || []), v] });
    setter("");
  };
  const removeTag = (key, value) => set({ [key]: (draft[key] || []).filter((x) => x !== value) });

  const toggleFromList = (key, name) => {
    const cur = draft[key] || [];
    set({ [key]: cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name] });
  };

  const canSave = draft.hcp_id && draft.date;

  const onSave = async () => {
    if (!canSave) {
      toast.error("Pick an HCP and a date first.");
      return;
    }
    try {
      if (editing) {
        const { hcp_id: _h, ...patch } = draft; // patch endpoint doesn't take hcp_id
        void _h;
        await dispatch(updateInteraction({ id: editing, patch })).unwrap();
        toast.success("Interaction updated");
      } else {
        await dispatch(createInteraction(draft)).unwrap();
        toast.success("Interaction logged");
      }
      dispatch(setDraft(emptyDraft()));
    } catch (e) {
      toast.error("Save failed: " + (e?.message || e));
    }
  };

  const onCancel = () => {
    dispatch(stopEditing());
    dispatch(setDraft(emptyDraft()));
  };

  return (
    <section
      className="bg-white rounded-lg border border-neutral-200 divide-y divide-neutral-200"
      data-testid="log-interaction-form"
    >
      {/* --- Interaction details --- */}
      <div className="p-6 space-y-5">
        <SectionHeader label="Interaction Details" />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="HCP Name">
            <Select value={draft.hcp_id} onValueChange={(v) => set({ hcp_id: v })}>
              <SelectTrigger data-testid="hcp-name-select">
                <SelectValue placeholder="Select healthcare professional" />
              </SelectTrigger>
              <SelectContent>
                {hcps.map((h) => (
                  <SelectItem key={h.id} value={h.id} data-testid={`hcp-option-${h.id}`}>
                    {h.name} <span className="text-neutral-400">· {h.specialty}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Interaction Type">
            <Select value={draft.interaction_type} onValueChange={(v) => set({ interaction_type: v })}>
              <SelectTrigger data-testid="interaction-type-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((t) => (
                  <SelectItem key={t} value={t} data-testid={`type-option-${t}`}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Date" icon={CalIcon}>
            <Input type="date" value={draft.date} onChange={(e) => set({ date: e.target.value })} data-testid="date-input" />
          </Field>
          <Field label="Time" icon={Clock}>
            <Input type="time" value={draft.time} onChange={(e) => set({ time: e.target.value })} data-testid="time-input" />
          </Field>
        </div>

        <Field label="Attendees" icon={Users}>
          <div className="flex gap-2">
            <Input
              value={attendeeInput}
              onChange={(e) => setAttendeeInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag("attendees", attendeeInput, setAttendeeInput))}
              placeholder="Add attendee, press Enter"
              data-testid="attendee-input"
            />
            <Button type="button" variant="outline" size="icon" onClick={() => addTag("attendees", attendeeInput, setAttendeeInput)} data-testid="add-attendee-btn">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
          <TagList tags={draft.attendees} onRemove={(v) => removeTag("attendees", v)} testid="attendees-list" />
        </Field>

        <Field label="Topics Discussed" icon={BookOpen}>
          <div className="flex gap-2">
            <Input
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag("topics", topicInput, setTopicInput))}
              placeholder="Add topic, press Enter"
              data-testid="topic-input"
            />
            <Button type="button" variant="outline" size="icon" onClick={() => addTag("topics", topicInput, setTopicInput)} data-testid="add-topic-btn">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
          <TagList tags={draft.topics} onRemove={(v) => removeTag("topics", v)} testid="topics-list" />
        </Field>
      </div>

      {/* --- Voice node --- */}
      <div className="p-6 space-y-3" data-testid="voice-node-section">
        <SectionHeader label="Summarize from Voice Node" />
        <div className="flex items-start gap-4">
          <button
            type="button"
            onClick={() => {
              if (!voiceConsent) return toast.error("Please give consent first.");
              voice.listening ? voice.stop() : voice.start();
            }}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors border ${
              voice.listening ? "bg-emerald-500 text-white border-emerald-500 recording-ring" : "bg-white text-neutral-700 border-neutral-300 hover:bg-neutral-50"
            }`}
            data-testid="voice-mic-btn"
            aria-label="Toggle voice recording"
          >
            {voice.listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
          <div className="flex-1">
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <Checkbox checked={voiceConsent} onCheckedChange={(v) => setVoiceConsent(!!v)} data-testid="voice-consent-checkbox" />
              I confirm the HCP consented to being recorded / transcribed.
            </label>
            <Textarea
              value={draft.voice_transcript}
              onChange={(e) => set({ voice_transcript: e.target.value })}
              placeholder="Transcript will appear here as you speak…"
              className="mt-3 min-h-[80px]"
              data-testid="voice-transcript-area"
            />
            {!voice.supported && (
              <p className="mt-1 text-xs text-neutral-500">
                Your browser doesn&rsquo;t support the Web Speech API — you can still type notes above.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* --- Materials + Samples --- */}
      <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6" data-testid="materials-samples-section">
        <div>
          <SectionHeader label="Materials Shared" icon={Package} />
          <PickerList
            options={materials}
            selected={draft.materials_shared}
            onToggle={(name) => toggleFromList("materials_shared", name)}
            testid="materials"
          />
        </div>
        <div>
          <SectionHeader label="Samples Distributed" icon={Pill} />
          <PickerList
            options={samples}
            selected={draft.samples_distributed}
            onToggle={(name) => toggleFromList("samples_distributed", name)}
            testid="samples"
          />
        </div>
      </div>

      {/* --- Sentiment --- */}
      <div className="p-6" data-testid="sentiment-section">
        <SectionHeader label="Observation / Inferred HCP Sentiment" icon={MessageSquare} />
        <div className="mt-3 grid grid-cols-3 gap-3">
          {SENTIMENTS.map((s) => {
            const active = draft.sentiment === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => set({ sentiment: s.key })}
                className={`text-sm font-medium py-2.5 rounded-md border transition-all ${
                  active ? s.classes + " shadow-sm" : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
                data-testid={`sentiment-${s.key.toLowerCase()}-btn`}
                aria-pressed={active}
              >
                {s.key}
              </button>
            );
          })}
        </div>
      </div>

      {/* --- Outcomes + follow-ups --- */}
      <div className="p-6 space-y-4">
        <Field label="Key Outcomes or Agreements">
          <Textarea
            value={draft.key_outcomes}
            onChange={(e) => set({ key_outcomes: e.target.value })}
            placeholder="What did you agree on? Key takeaways…"
            className="min-h-[80px]"
            data-testid="key-outcomes-area"
          />
        </Field>
        <Field label="Follow-up Actions">
          <Textarea
            value={draft.follow_up_actions}
            onChange={(e) => set({ follow_up_actions: e.target.value })}
            placeholder="Enter next steps or tasks. Tip: ask the AI to suggest follow-ups →"
            className="min-h-[80px]"
            data-testid="follow-up-area"
          />
        </Field>
        {draft.ai_summary && (
          <div className="rounded-md border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900" data-testid="ai-summary-block">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-blue-700 mb-1">AI Summary</div>
            {draft.ai_summary}
          </div>
        )}
      </div>

      {/* --- Actions --- */}
      <div className="p-4 flex justify-end gap-2 bg-neutral-50 rounded-b-lg">
        {editing && (
          <Button variant="outline" onClick={onCancel} data-testid="cancel-edit-btn">
            <X className="w-4 h-4 mr-1" /> Cancel
          </Button>
        )}
        <Button className="bg-neutral-900 hover:bg-neutral-800 text-white" onClick={onSave} disabled={!canSave} data-testid="save-interaction-btn">
          <Save className="w-4 h-4 mr-1.5" /> {editing ? "Update Interaction" : "Log Interaction"}
        </Button>
      </div>
    </section>
  );
}

// ---------- helpers ----------

function SectionHeader({ label, icon: Icon }) {
  return (
    <div className="flex items-center gap-2">
      {Icon && <Icon className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.75} />}
      <span className="text-[11px] font-semibold tracking-widest uppercase text-neutral-500">{label}</span>
    </div>
  );
}

function Field({ label, icon: Icon, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-neutral-600 flex items-center gap-1.5">
        {Icon && <Icon className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.75} />}
        {label}
      </Label>
      {children}
    </div>
  );
}

function TagList({ tags, onRemove, testid }) {
  if (!tags?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mt-2" data-testid={testid}>
      {tags.map((t) => (
        <Badge key={t} variant="secondary" className="pl-2.5 pr-1 py-0.5 gap-1 text-xs">
          {t}
          <button type="button" onClick={() => onRemove(t)} className="hover:bg-neutral-200 rounded p-0.5" data-testid={`remove-${testid}-${t}`}>
            <X className="w-3 h-3" />
          </button>
        </Badge>
      ))}
    </div>
  );
}

function PickerList({ options, selected, onToggle, testid }) {
  const sel = selected || [];
  return (
    <div className="mt-3 space-y-1.5 max-h-40 overflow-y-auto thin-scroll pr-1" data-testid={`${testid}-picker`}>
      {options.map((o) => {
        const active = sel.includes(o.name);
        return (
          <button
            type="button"
            key={o.id}
            onClick={() => onToggle(o.name)}
            className={`w-full flex items-center justify-between text-left text-sm px-2.5 py-1.5 rounded-md border ${
              active ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
            }`}
            data-testid={`${testid}-item-${o.id}`}
          >
            <span>{o.name}</span>
            <span className={`text-[10px] ${active ? "text-neutral-300" : "text-neutral-400"}`}>
              {o.category || o.dosage}
            </span>
          </button>
        );
      })}
      {!options.length && <div className="text-xs text-neutral-400">No items in catalog.</div>}
    </div>
  );
}
