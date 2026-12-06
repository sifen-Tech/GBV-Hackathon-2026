import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  Bookmark,
  Check,
  Edit3,
  History,
  Lock,
  MessageCircle,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { AdvisorType } from "../api/conversationApi";
import {
  deleteSavedInformation,
  getSavedInformation,
  getSharedInformationHistory,
  getSuggestedInformation,
  saveMessageInformation,
  updateSavedInformation,
  type SavedInformationItem,
  type SharedInformationHistoryItem,
  type SuggestedInformationItem,
} from "../api/savedInfoApi";

const ADVISOR_LABELS: Record<AdvisorType, string> = {
  medical: "Medical Advisor",
  legal: "Legal Advisor",
  psychological: "Psychological Advisor",
};

export default function UserSavedInfoPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<SavedInformationItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedInformationItem[]>(
    [],
  );
  const [history, setHistory] = useState<SharedInformationHistoryItem[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const [filterType, setFilterType] = useState<"all" | AdvisorType>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [savedRows, suggestedRows, historyRows] = await Promise.all([
        getSavedInformation(),
        getSuggestedInformation(),
        getSharedInformationHistory(),
      ]);
      setItems(savedRows);
      setSuggestions(suggestedRows.filter((s) => !s.already_saved));
      setHistory(historyRows);
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to load saved information."
          : "Failed to load saved information.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveEdit = async (savedInfoId: string) => {
    const clean = editingText.trim();
    if (clean.length < 3) {
      setError("Saved information must be at least 3 characters.");
      return;
    }
    try {
      setSaving(true);
      setError("");
      const updated = await updateSavedInformation(savedInfoId, clean);
      setItems((prev) =>
        prev.map((row) =>
          row.saved_info_id === updated.saved_info_id ? updated : row,
        ),
      );
      setEditingId(null);
      setEditingText("");
      setFeedback("Saved information updated.");
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to update saved item."
          : "Failed to update saved item.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (savedInfoId: string) => {
    try {
      setError("");
      await deleteSavedInformation(savedInfoId);
      setItems((prev) => prev.filter((row) => row.saved_info_id !== savedInfoId));
      setFeedback("Saved item removed.");
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to remove item."
          : "Failed to remove item.",
      );
    }
  };

  const handleSaveSuggestion = async (suggestion: SuggestedInformationItem) => {
    try {
      setError("");
      const created = await saveMessageInformation({
        source_conversation_id: suggestion.source_conversation_id,
        original_message_id: suggestion.message_id,
        saved_content: suggestion.suggested_text,
        suggestion_tags: suggestion.suggestion_tags,
      });
      setItems((prev) => [created, ...prev]);
      setSuggestions((prev) =>
        prev.filter((s) => s.message_id !== suggestion.message_id),
      );
      setFeedback("Suggestion saved to your private list.");
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to save suggestion."
          : "Failed to save suggestion.",
      );
    }
  };

  const filteredItems =
    filterType === "all"
      ? items
      : items.filter((item) => item.source_advisor_type === filterType);

  const visibleSuggestions = suggestions.filter(
    (s) => !dismissedIds.has(s.message_id),
  );

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
        <header className="glass-card-elevated flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
              <Bookmark size={22} />
            </span>
            <div>
              <h1 className="text-2xl font-semibold text-[#1E262C]">
                Saved Information
              </h1>
              <p className="mt-1 text-sm text-[#455A64]">
                Review, edit, or remove details you saved from advisor chats.
                Nothing is ever shared without your explicit confirmation.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/user/dashboard/chat")}
            className="glass-pill-glow inline-flex items-center gap-2 self-start px-5 py-2.5 text-sm font-semibold"
          >
            <MessageCircle size={16} />
            <span>Open Advisor Chat</span>
          </button>
        </header>

        <div className="glass-subcard flex items-start gap-2.5 px-4 py-3 text-xs text-[#455A64]">
          <Lock size={15} className="mt-0.5 shrink-0 text-[#1E262C]" />
          <span>
            Your saved information is encrypted and private to your session.
            Other advisors cannot see your saved items or prior conversations
            unless you select items and confirm sharing.
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-red-300/60 bg-red-50/75 px-4 py-3 text-xs text-red-700 backdrop-blur-sm">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="glass-subcard border-[#7FFFD4]/60 px-4 py-2.5 text-xs font-medium text-[#1E262C]">
            {feedback}
          </div>
        )}

        {/* Smart Suggestions */}
        {visibleSuggestions.length > 0 && (
          <section className="glass-card space-y-3 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#1E262C]">
              <Sparkles size={15} className="text-[#5CE1E6]" />
              <span>
                Suggested Details You May Want to Save (Never Auto-Shared)
              </span>
            </div>
            <div className="space-y-2.5">
              {visibleSuggestions.map((s) => (
                <div
                  key={s.message_id}
                  className="glass-subcard p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#1E262C]">
                      From {ADVISOR_LABELS[s.source_advisor_type]}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {s.category_labels.map((label) => (
                        <span
                          key={label}
                          className="rounded-full border border-[#7FFFD4]/60 bg-white/45 px-2.5 py-0.5 text-[10px] font-medium text-[#1E262C]"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-[#1E262C]">
                    {s.suggested_text}
                  </p>
                  <p className="mt-1 text-[11px] text-[#455A64]">{s.reason}</p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveSuggestion(s)}
                      className="glass-pill-glow inline-flex items-center gap-1 px-4 py-1.5 text-xs font-semibold"
                    >
                      <Bookmark size={12} />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedIds((prev) =>
                          new Set(prev).add(s.message_id),
                        )
                      }
                      className="glass-pill-secondary px-3 py-1.5 text-xs text-[#455A64]"
                    >
                      Ignore
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Saved Items */}
        <section className="glass-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#1E262C]">
              Saved Messages &amp; Notes ({filteredItems.length})
            </h2>
            <select
              aria-label="Filter saved information by advisor type"
              value={filterType}
              onChange={(e) =>
                setFilterType(e.target.value as "all" | AdvisorType)
              }
              className="glass-input h-10 px-3 text-sm text-[#1E262C]"
            >
              <option value="all">All advisor types</option>
              <option value="medical">Medical Advisor</option>
              <option value="legal">Legal Advisor</option>
              <option value="psychological">Psychological Advisor</option>
            </select>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-[#455A64]">
              Loading saved information...
            </p>
          ) : filteredItems.length === 0 ? (
            <div className="glass-subcard border-dashed p-8 text-center text-sm text-[#455A64]">
              No saved items yet. Open an advisor conversation and click{" "}
              <span className="font-semibold text-[#1E262C]">Save</span> on any
              message you may want to reference later.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const isEditing = editingId === item.saved_info_id;
                return (
                  <div
                    key={item.saved_info_id}
                    className="glass-subcard p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full border border-[#7FFFD4]/60 bg-white/50 px-2.5 py-0.5 text-xs font-semibold text-[#1E262C]">
                        {ADVISOR_LABELS[item.source_advisor_type]}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#455A64]">
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.saved_info_id);
                              setEditingText(item.saved_content);
                            }}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#1E262C] hover:bg-white/40"
                          >
                            <Edit3 size={12} />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.saved_info_id)}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50/70"
                        >
                          <Trash2 size={12} />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="mt-3 space-y-2">
                        <textarea
                          rows={3}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="glass-input w-full px-3 py-2 text-sm text-[#1E262C]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void handleSaveEdit(item.saved_info_id)
                            }
                            className="glass-pill-glow inline-flex items-center gap-1 px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            <Check size={12} />
                            <span>{saving ? "Saving..." : "Save"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditingText("");
                            }}
                            className="glass-pill-secondary px-3 py-1.5 text-xs text-[#455A64]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-[#1E262C]">
                        {item.saved_content}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Shared History */}
        <section className="glass-card space-y-3 p-5">
          <div className="flex items-center gap-2">
            <History size={17} className="text-[#1E262C]" />
            <h2 className="text-base font-semibold text-[#1E262C]">
              Shared Information History ({history.length})
            </h2>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-[#455A64]">
              You have not shared any saved information between advisors yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {history.map((entry) => (
                <div
                  key={entry.share_id}
                  className="glass-subcard p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#1E262C]">
                      Shared with {ADVISOR_LABELS[entry.recipient_advisor_type]}
                    </span>
                    <span className="text-[#455A64]">
                      {new Date(entry.shared_at).toLocaleString()}
                    </span>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-[#1E262C]">
                    {entry.shared_content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
