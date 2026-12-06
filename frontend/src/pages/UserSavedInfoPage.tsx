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
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 rounded-2xl border border-[#DCE8DD] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
              <Bookmark size={22} />
            </span>
            <div>
              <h1 className="text-2xl font-semibold text-[#173B28]">
                Saved Information
              </h1>
              <p className="mt-1 text-sm text-[#55705D]">
                Review, edit, or remove details you saved from advisor chats.
                Nothing is ever shared without your explicit confirmation.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/user/dashboard/chat")}
            className="inline-flex items-center gap-2 self-start rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#12552E]"
          >
            <MessageCircle size={16} />
            <span>Open Advisor Chat</span>
          </button>
        </header>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#C8DDC2] bg-white px-4 py-3 text-xs text-[#43614E]">
          <Lock size={15} className="mt-0.5 shrink-0 text-[#176B3A]" />
          <span>
            Your saved information is encrypted and private to your session.
            Other advisors cannot see your saved items or prior conversations
            unless you select items and confirm sharing.
          </span>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {feedback && (
          <div className="rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] px-4 py-2.5 text-xs font-medium text-[#176B3A]">
            {feedback}
          </div>
        )}

        {/* Smart Suggestions */}
        {visibleSuggestions.length > 0 && (
          <section className="rounded-2xl border border-[#C8DDC2] bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#176B3A]">
              <Sparkles size={15} />
              <span>
                Suggested Details You May Want to Save (Never Auto-Shared)
              </span>
            </div>
            <div className="space-y-2.5">
              {visibleSuggestions.map((s) => (
                <div
                  key={s.message_id}
                  className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#176B3A]">
                      From {ADVISOR_LABELS[s.source_advisor_type]}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {s.category_labels.map((label) => (
                        <span
                          key={label}
                          className="rounded-full bg-[#E7F1E3] px-2 py-0.5 text-[10px] font-medium text-[#176B3A]"
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-[#173B28]">
                    {s.suggested_text}
                  </p>
                  <p className="mt-1 text-[11px] text-[#6B7C70]">{s.reason}</p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveSuggestion(s)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#176B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#12552E]"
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
                      className="rounded-lg border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs text-[#6B7C70] hover:bg-[#F3F7F1]"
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
        <section className="rounded-2xl border border-[#DCE8DD] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#173B28]">
              Saved Messages &amp; Notes ({filteredItems.length})
            </h2>
            <select
              aria-label="Filter saved information by advisor type"
              value={filterType}
              onChange={(e) =>
                setFilterType(e.target.value as "all" | AdvisorType)
              }
              className="h-10 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
            >
              <option value="all">All advisor types</option>
              <option value="medical">Medical Advisor</option>
              <option value="legal">Legal Advisor</option>
              <option value="psychological">Psychological Advisor</option>
            </select>
          </div>

          {loading ? (
            <p className="py-8 text-center text-sm text-[#6B7C70]">
              Loading saved information...
            </p>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#C8DDC2] bg-[#FAFBF7] p-8 text-center text-sm text-[#6B7C70]">
              No saved items yet. Open an advisor conversation and click{" "}
              <span className="font-semibold text-[#173B28]">Save</span> on any
              message you may want to reference later.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const isEditing = editingId === item.saved_info_id;
                return (
                  <div
                    key={item.saved_info_id}
                    className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-xs font-semibold text-[#176B3A]">
                        {ADVISOR_LABELS[item.source_advisor_type]}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#6B7C70]">
                          {new Date(item.created_at).toLocaleString()}
                        </span>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.saved_info_id);
                              setEditingText(item.saved_content);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#176B3A] hover:bg-[#E7F1E3]"
                          >
                            <Edit3 size={12} />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.saved_info_id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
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
                          className="w-full rounded-xl border border-[#C8DDC2] bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void handleSaveEdit(item.saved_info_id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#176B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#12552E] disabled:opacity-50"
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
                            className="rounded-lg border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs text-[#6B7C70]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-[#173B28]">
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
        <section className="rounded-2xl border border-[#DCE8DD] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History size={17} className="text-[#176B3A]" />
            <h2 className="text-base font-semibold text-[#173B28]">
              Shared Information History ({history.length})
            </h2>
          </div>

          {history.length === 0 ? (
            <p className="text-xs text-[#6B7C70]">
              You have not shared any saved information between advisors yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {history.map((entry) => (
                <div
                  key={entry.share_id}
                  className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#176B3A]">
                      Shared with {ADVISOR_LABELS[entry.recipient_advisor_type]}
                    </span>
                    <span className="text-[#6B7C70]">
                      {new Date(entry.shared_at).toLocaleString()}
                    </span>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-xs text-[#173B28]">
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
