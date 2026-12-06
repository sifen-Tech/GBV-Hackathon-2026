import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  AlertTriangle,
  Bookmark,
  Check,
  Edit3,
  Eye,
  Lock,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { AdvisorType, Conversation } from "../../api/conversationApi";
import {
  deleteSavedInformation,
  getSavedInformation,
  getSuggestedInformation,
  saveMessageInformation,
  shareSavedInformation,
  updateSavedInformation,
  type SavedInformationItem,
  type SuggestedInformationItem,
} from "../../api/savedInfoApi";

const ADVISOR_TYPE_LABELS: Record<AdvisorType, string> = {
  medical: "Medical Advisor",
  legal: "Legal Advisor",
  psychological: "Psychological Advisor",
};

interface ShareSavedInfoModalProps {
  open: boolean;
  onClose: () => void;
  recipientConversation: Conversation;
  onShared: (updatedConversation: Conversation) => void;
}

export default function ShareSavedInfoModal({
  open,
  onClose,
  recipientConversation,
  onShared,
}: ShareSavedInfoModalProps) {
  const [savedItems, setSavedItems] = useState<SavedInformationItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedInformationItem[]>(
    [],
  );
  const [dismissedMsgIds, setDismissedMsgIds] = useState<Set<string>>(
    new Set(),
  );

  // Never pre-select items automatically; the user chooses explicitly.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);

  const [loading, setLoading] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"select" | "confirm">("select");

  useEffect(() => {
    if (!open) return;
    setSelectedIds([]);
    setDraftEdits({});
    setEditingId(null);
    setEditingText("");
    setConsentChecked(false);
    setError("");
    setStep("select");

    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const [items, suggested] = await Promise.all([
          getSavedInformation(),
          getSuggestedInformation({
            target_advisor_type: recipientConversation.advisor_type,
            exclude_conversation_id: recipientConversation.conversation_id,
          }),
        ]);
        if (cancelled) return;
        setSavedItems(items);
        setSuggestions(suggested.filter((s) => !s.already_saved));
      } catch (err) {
        if (!cancelled) {
          setError(
            axios.isAxiosError(err)
              ? err.response?.data?.message || "Unable to load saved details."
              : "Unable to load saved details.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    recipientConversation.conversation_id,
    recipientConversation.advisor_type,
  ]);

  const recipientLabel =
    ADVISOR_TYPE_LABELS[recipientConversation.advisor_type] || "Advisor";

  const selectedItems = useMemo(
    () => savedItems.filter((item) => selectedIds.includes(item.saved_info_id)),
    [savedItems, selectedIds],
  );

  const previewText = useMemo(() => {
    if (selectedItems.length === 0) return "";
    const lines = selectedItems.map((item) => {
      const sourceLabel =
        ADVISOR_TYPE_LABELS[item.source_advisor_type] || "Previous Advisor";
      const content =
        (draftEdits[item.saved_info_id] ?? item.saved_content).trim();
      return `• [${sourceLabel}] ${content}`;
    });
    return `Shared Information from Previous Advisor\n${lines.join("\n")}`;
  }, [selectedItems, draftEdits]);

  if (!open) return null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveInlineEdit = async (item: SavedInformationItem) => {
    const clean = editingText.trim();
    if (clean.length < 3) {
      setError("Saved information must be at least 3 characters.");
      return;
    }
    try {
      setSavingEdit(true);
      setError("");
      const updated = await updateSavedInformation(item.saved_info_id, clean);
      setSavedItems((prev) =>
        prev.map((row) =>
          row.saved_info_id === updated.saved_info_id ? updated : row,
        ),
      );
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[item.saved_info_id];
        return next;
      });
      setEditingId(null);
      setEditingText("");
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to update saved item."
          : "Failed to update saved item.",
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteSaved = async (savedInfoId: string) => {
    try {
      setError("");
      await deleteSavedInformation(savedInfoId);
      setSavedItems((prev) =>
        prev.filter((item) => item.saved_info_id !== savedInfoId),
      );
      setSelectedIds((prev) => prev.filter((id) => id !== savedInfoId));
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to remove saved item."
          : "Failed to remove saved item.",
      );
    }
  };

  const handleAcceptSuggestion = async (suggestion: SuggestedInformationItem) => {
    try {
      setError("");
      const created = await saveMessageInformation({
        source_conversation_id: suggestion.source_conversation_id,
        original_message_id: suggestion.message_id,
        saved_content: suggestion.suggested_text,
        suggestion_tags: suggestion.suggestion_tags,
      });
      setSavedItems((prev) => [created, ...prev]);
      setSuggestions((prev) =>
        prev.filter((s) => s.message_id !== suggestion.message_id),
      );
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to save suggestion."
          : "Failed to save suggestion.",
      );
    }
  };

  const handleConfirmShare = async () => {
    if (selectedIds.length === 0) {
      setError("Select at least one saved item to share.");
      return;
    }
    if (!consentChecked) {
      setError("Please confirm your consent before sharing.");
      return;
    }

    try {
      setSharing(true);
      setError("");
      const result = await shareSavedInformation({
        recipient_conversation_id: recipientConversation.conversation_id,
        selected_information_ids: selectedIds,
        custom_edits: draftEdits,
        user_consent: true,
      });
      onShared(result.conversation);
      onClose();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || "Failed to share information."
          : "Failed to share information.",
      );
    } finally {
      setSharing(false);
    }
  };

  const visibleSuggestions = suggestions.filter(
    (s) => !dismissedMsgIds.has(s.message_id),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-3 backdrop-blur-md sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-saved-info-title"
    >
      <div className="glass-card-elevated flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/35 bg-white/25 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
              <Bookmark size={18} />
            </span>
            <div>
              <h2
                id="share-saved-info-title"
                className="text-base font-semibold text-[#1E262C]"
              >
                Share Saved Information with {recipientLabel}
              </h2>
              <p className="text-xs text-[#495863]">
                Select only what you want to share. Other conversations remain
                private.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#3D4B56] hover:bg-white/45 hover:text-[#1E262C]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="py-10 text-center text-sm text-[#6B7C70]">
              Loading your saved information...
            </p>
          ) : step === "select" ? (
            <>
              {/* Smart suggestions (optional, never auto-selected or auto-shared) */}
              {visibleSuggestions.length > 0 && (
                <section className="glass-subcard p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#1E262C]">
                    <Sparkles size={14} className="text-[#5CE1E6]" />
                    <span>
                      Suggested Details from Other Chats (Optional — Not Saved
                      or Shared Yet)
                    </span>
                  </div>
                  <p className="text-xs text-[#3D4B56]">
                    These messages describe injuries, timelines, or incident
                    context. You can save and edit any of them below, or ignore
                    them.
                  </p>
                  <div className="space-y-2.5">
                    {visibleSuggestions.slice(0, 4).map((suggestion) => (
                      <div
                        key={suggestion.message_id}
                        className="rounded-2xl border border-white/45 bg-white/40 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1E262C]">
                            From{" "}
                            {ADVISOR_TYPE_LABELS[suggestion.source_advisor_type]}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {suggestion.category_labels.map((label) => (
                              <span
                                key={label}
                                className="rounded-full border border-[#7FFFD4]/50 bg-white/45 px-2 py-0.5 text-[10px] font-medium text-[#1E262C]"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        </div>
                        <p className="mt-1.5 text-sm text-[#1E262C]">
                          {suggestion.suggested_text}
                        </p>
                        <p className="mt-1 text-[11px] text-[#495863]">
                          {suggestion.reason}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleAcceptSuggestion(suggestion)
                            }
                            className="glass-pill-glow px-3.5 py-1.5 text-xs"
                          >
                            <Bookmark size={12} />
                            <span>Save to My List</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedMsgIds((prev) =>
                                new Set(prev).add(suggestion.message_id),
                              )
                            }
                            className="glass-pill-secondary px-3.5 py-1.5 text-xs"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Saved information selection list */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1E262C]">
                    Your Saved Information ({savedItems.length})
                  </h3>
                  <span className="text-xs text-[#495863]">
                    {selectedIds.length} selected
                  </span>
                </div>

                {savedItems.length === 0 ? (
                  <div className="glass-subcard border-dashed p-6 text-center text-xs text-[#495863]">
                    You have not saved any messages yet. Save relevant messages
                    from an advisor chat (or save a suggestion above) before
                    sharing.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {savedItems.map((item) => {
                      const isSelected = selectedIds.includes(
                        item.saved_info_id,
                      );
                      const isEditing = editingId === item.saved_info_id;
                      const currentText =
                        draftEdits[item.saved_info_id] ?? item.saved_content;

                      return (
                        <div
                          key={item.saved_info_id}
                          className={`rounded-2xl border p-3.5 transition ${
                            isSelected
                              ? "border-[#5CE1E6] bg-white/50 shadow-[0_0_14px_rgba(92,225,230,0.22)]"
                              : "border-white/45 bg-white/30"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(item.saved_info_id)}
                              aria-label={`Select saved information from ${ADVISOR_TYPE_LABELS[item.source_advisor_type]}`}
                              className="mt-1 h-4 w-4 accent-[#1E262C]"
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="rounded-full border border-white/50 bg-white/45 px-2.5 py-0.5 text-[11px] font-semibold text-[#1E262C]">
                                  From{" "}
                                  {
                                    ADVISOR_TYPE_LABELS[
                                      item.source_advisor_type
                                    ]
                                  }
                                </span>

                                <div className="flex items-center gap-1">
                                  {!isEditing && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingId(item.saved_info_id);
                                        setEditingText(currentText);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#1E262C] hover:bg-white/45"
                                    >
                                      <Edit3 size={12} />
                                      <span>Edit</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleDeleteSaved(item.saved_info_id)
                                    }
                                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50/70"
                                  >
                                    <Trash2 size={12} />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              </div>

                              {isEditing ? (
                                <div className="mt-2 space-y-2">
                                  <textarea
                                    rows={3}
                                    value={editingText}
                                    onChange={(e) =>
                                      setEditingText(e.target.value)
                                    }
                                    className="glass-input w-full px-3 py-2 text-sm"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={savingEdit}
                                      onClick={() =>
                                        void handleSaveInlineEdit(item)
                                      }
                                      className="glass-pill-glow px-3.5 py-1.5 text-xs disabled:opacity-50"
                                    >
                                      <Check size={12} />
                                      <span>
                                        {savingEdit ? "Saving..." : "Save edit"}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingId(null);
                                        setEditingText("");
                                      }}
                                      className="glass-pill-secondary px-3.5 py-1.5 text-xs"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="mt-2 whitespace-pre-wrap text-sm text-[#1E262C]">
                                  {currentText}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Live preview */}
              {selectedItems.length > 0 && (
                <section className="glass-subcard p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#1E262C]">
                    <Eye size={14} />
                    <span>Preview: What your {recipientLabel} will receive</span>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-5 text-[#1E262C]">
                    {previewText}
                  </pre>
                </section>
              )}
            </>
          ) : (
            /* Confirmation Step */
            <div className="space-y-4">
              <div className="glass-subcard flex items-start gap-3 p-4 text-sm text-[#1E262C]">
                <Lock size={18} className="mt-0.5 shrink-0 text-[#1E262C]" />
                <div>
                  <p className="font-semibold text-[#1E262C]">
                    Confirm Information Sharing
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[#3D4B56]">
                    Only the information you selected will be shared with your{" "}
                    {recipientLabel.toLowerCase()}. Your other medical and
                    support conversations will remain private.
                  </p>
                </div>
              </div>

              <div className="glass-subcard p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#495863]">
                  Exact Information Being Shared
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-6 text-[#1E262C]">
                  {previewText}
                </pre>
              </div>

              <label className="glass-subcard flex cursor-pointer items-start gap-2.5 p-3.5 text-xs text-[#1E262C]">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1E262C]"
                />
                <span>
                  I have reviewed the selected information above and consent to
                  sharing only these details with my{" "}
                  {recipientLabel.toLowerCase()}.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/35 bg-white/25 px-5 py-3.5">
          {step === "select" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="glass-pill-secondary px-4 py-2 text-sm"
              >
                Continue without sharing
              </button>
              <button
                type="button"
                disabled={selectedItems.length === 0}
                onClick={() => {
                  setError("");
                  setStep("confirm");
                }}
                className="glass-pill-glow px-5 py-2 text-sm disabled:opacity-45"
              >
                <Eye size={15} />
                <span>Review &amp; Confirm ({selectedItems.length})</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={sharing}
                onClick={() => {
                  setConsentChecked(false);
                  setStep("select");
                }}
                className="glass-pill-secondary px-4 py-2 text-sm"
              >
                Back to edit selection
              </button>
              <button
                type="button"
                disabled={sharing || !consentChecked}
                onClick={() => void handleConfirmShare()}
                className="glass-pill-glow px-5 py-2 text-sm disabled:opacity-45"
              >
                {sharing ? (
                  <span>Sharing...</span>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Confirm &amp; Share</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
