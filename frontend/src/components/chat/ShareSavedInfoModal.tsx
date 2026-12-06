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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-saved-info-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#DCE8DD] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E7EFE5] bg-[#FAFBF7] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
              <Bookmark size={18} />
            </span>
            <div>
              <h2
                id="share-saved-info-title"
                className="text-base font-semibold text-[#173B28]"
              >
                Share Saved Information with {recipientLabel}
              </h2>
              <p className="text-xs text-[#6B7C70]">
                Select only what you want to share. Other conversations remain
                private.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7C70] hover:bg-[#E7F1E3] hover:text-[#173B28]"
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
                <section className="rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#176B3A]">
                    <Sparkles size={14} />
                    <span>
                      Suggested Details from Other Chats (Optional — Not Saved
                      or Shared Yet)
                    </span>
                  </div>
                  <p className="text-xs text-[#55705D]">
                    These messages describe injuries, timelines, or incident
                    context. You can save and edit any of them below, or ignore
                    them.
                  </p>
                  <div className="space-y-2.5">
                    {visibleSuggestions.slice(0, 4).map((suggestion) => (
                      <div
                        key={suggestion.message_id}
                        className="rounded-xl border border-[#DCE8DD] bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#176B3A]">
                            From{" "}
                            {ADVISOR_TYPE_LABELS[suggestion.source_advisor_type]}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {suggestion.category_labels.map((label) => (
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
                          {suggestion.suggested_text}
                        </p>
                        <p className="mt-1 text-[11px] text-[#6B7C70]">
                          {suggestion.reason}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void handleAcceptSuggestion(suggestion)
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#176B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#12552E]"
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
                            className="rounded-lg border border-[#DCE8DD] px-3 py-1.5 text-xs font-medium text-[#6B7C70] hover:bg-[#F3F7F1]"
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
                  <h3 className="text-sm font-semibold text-[#173B28]">
                    Your Saved Information ({savedItems.length})
                  </h3>
                  <span className="text-xs text-[#6B7C70]">
                    {selectedIds.length} selected
                  </span>
                </div>

                {savedItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#C8DDC2] bg-[#FAFBF7] p-6 text-center text-xs text-[#6B7C70]">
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
                          className={`rounded-xl border p-3.5 transition ${
                            isSelected
                              ? "border-[#2F8F4E] bg-[#E7F1E3]/45"
                              : "border-[#DCE8DD] bg-white"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(item.saved_info_id)}
                              aria-label={`Select saved information from ${ADVISOR_TYPE_LABELS[item.source_advisor_type]}`}
                              className="mt-1 h-4 w-4 accent-[#176B3A]"
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#176B3A]">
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
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#176B3A] hover:bg-[#E7F1E3]"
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
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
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
                                    className="w-full rounded-xl border border-[#C8DDC2] bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={savingEdit}
                                      onClick={() =>
                                        void handleSaveInlineEdit(item)
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#176B3A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#12552E] disabled:opacity-50"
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
                                      className="rounded-lg border border-[#DCE8DD] px-3 py-1.5 text-xs text-[#6B7C70] hover:bg-[#F3F7F1]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="mt-2 whitespace-pre-wrap text-sm text-[#173B28]">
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
                <section className="rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#176B3A]">
                    <Eye size={14} />
                    <span>Preview: What your {recipientLabel} will receive</span>
                  </div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-xs leading-5 text-[#173B28]">
                    {previewText}
                  </pre>
                </section>
              )}
            </>
          ) : (
            /* Confirmation Step */
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-[#C8DDC2] bg-[#E7F1E3]/60 p-4 text-sm text-[#173B28]">
                <Lock size={18} className="mt-0.5 shrink-0 text-[#176B3A]" />
                <div>
                  <p className="font-semibold text-[#176B3A]">
                    Confirm Information Sharing
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[#43614E]">
                    Only the information you selected will be shared with your{" "}
                    {recipientLabel.toLowerCase()}. Your other medical and
                    support conversations will remain private.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                  Exact Information Being Shared
                </p>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-6 text-[#173B28]">
                  {previewText}
                </pre>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#C8DDC2] bg-white p-3.5 text-xs text-[#173B28]">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#176B3A]"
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7EFE5] bg-[#FAFBF7] px-5 py-3.5">
          {step === "select" ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#DCE8DD] bg-white px-4 py-2 text-sm font-medium text-[#173B28] hover:bg-[#F3F7F1]"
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#176B3A] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#12552E] disabled:opacity-45"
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
                className="rounded-xl border border-[#DCE8DD] bg-white px-4 py-2 text-sm font-medium text-[#173B28] hover:bg-[#F3F7F1]"
              >
                Back to edit selection
              </button>
              <button
                type="button"
                disabled={sharing || !consentChecked}
                onClick={() => void handleConfirmShare()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#176B3A] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#12552E] disabled:opacity-45"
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
