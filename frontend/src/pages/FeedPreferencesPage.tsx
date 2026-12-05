import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ACTION_SEQUENCE_ACTIONS,
  clearActionSequence,
  isActionSequenceAction,
  isValidActionSequence,
  loadActionSequence,
  saveActionSequence,
  type ActionSequenceAction,
} from "../utils/discreetAccessSequence";

const ACTION_LABELS: Record<ActionSequenceAction, string> = {
  like: "Like current video",
  share: "Open share menu",
  "next-video": "Next video",
  save: "Save current video",
};

function FeedPreferencesPage() {
  const [sequence, setSequence] = useState<ActionSequenceAction[]>([]);
  const [isConfigured, setIsConfigured] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void loadActionSequence().then(({ verifier, error: loadError }) => {
      if (!active) return;
      setIsConfigured(verifier !== null);
      if (loadError) {
        console.error("Unable to load Kora preferences:", loadError);
        setError("Preferences could not be loaded on this device.");
      }
    });

    const clearDraft = () => {
      setSequence([]);
      setStatus("");
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") clearDraft();
    };
    window.addEventListener("pagehide", clearDraft);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener("pagehide", clearDraft);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const updateAction = (index: number, value: string) => {
    if (!isActionSequenceAction(value)) return;
    setSequence((current) =>
      current.map((action, actionIndex) =>
        actionIndex === index ? value : action,
      ),
    );
    setStatus("");
    setError("");
  };

  const addAction = () => {
    const unusedAction = ACTION_SEQUENCE_ACTIONS.find(
      (action) => !sequence.includes(action),
    );
    if (!unusedAction) return;

    setSequence((current) => [...current, unusedAction]);
    setStatus("");
    setError("");
  };

  const removeAction = (index: number) => {
    setSequence((current) =>
      current.filter((_action, actionIndex) => actionIndex !== index),
    );
    setStatus("");
    setError("");
  };

  const moveAction = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= sequence.length) return;

    setSequence((current) => {
      const next = [...current];
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
    setStatus("");
    setError("");
  };

  const handleSave = async () => {
    const actionsToSave = [...sequence];
    setSequence([]);
    setStatus("");
    setIsSaving(true);
    try {
      await saveActionSequence(window.localStorage, actionsToSave);
      setIsConfigured(true);
      setStatus("Preferences updated");
      setError("");
    } catch (saveError) {
      console.error("Unable to save Kora preferences:", saveError);
      setError("Preferences could not be saved on this device.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDisable = () => {
    try {
      clearActionSequence(window.localStorage);
      setSequence([]);
      setIsConfigured(false);
      setStatus("Preferences updated");
      setError("");
    } catch (clearError) {
      console.error("Unable to clear Kora preferences:", clearError);
      setError("Preferences could not be changed on this device.");
    }
  };

  const canSave: boolean = isValidActionSequence(sequence);

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-10 text-[#173B28]">
      <section
        aria-labelledby="feed-preferences-title"
        className="mx-auto w-full max-w-xl rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-8"
      >
        <h1 id="feed-preferences-title" className="text-2xl font-semibold tracking-tight">
          Settings
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#607568]">
          Choose an optional shortcut using actions already available in Kora.
        </p>
        <p className="mt-2 text-xs leading-5 text-[#7B8F82]">
          These preferences are stored only in this browser profile.
        </p>

        <div className="mt-6 space-y-3">
          {sequence.map((action, index) => (
            <div
              key={`${index}-${action}`}
              className="grid grid-cols-[1fr_auto_auto] items-end gap-2"
            >
              <div>
                <label
                  htmlFor={`action-step-${index}`}
                  className="mb-1.5 block text-sm font-medium"
                >
                  Step {index + 1}
                </label>
                <select
                  id={`action-step-${index}`}
                  value={action}
                  onChange={(event) => updateAction(index, event.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[#DCE8D9] bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E]"
                >
                  {ACTION_SEQUENCE_ACTIONS.map((option) => (
                    <option
                      key={option}
                      value={option}
                      disabled={
                        option !== action && sequence.includes(option)
                      }
                    >
                      {ACTION_LABELS[option]}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => moveAction(index, -1)}
                disabled={index === 0}
                aria-label={`Move step ${index + 1} up`}
                className="min-h-11 rounded-xl border border-[#DCE8D9] px-3 text-sm disabled:opacity-40"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => removeAction(index)}
                aria-label={`Remove step ${index + 1}`}
                className="min-h-11 rounded-xl border border-[#DCE8D9] px-3 text-sm text-[#607568] hover:bg-[#F5F8F3]"
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={addAction}
            disabled={sequence.length >= ACTION_SEQUENCE_ACTIONS.length}
            className="rounded-xl border border-[#DCE8D9] px-4 py-2.5 text-sm font-medium text-[#365844] hover:bg-[#F5F8F3] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add step
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave || isSaving}
            className="rounded-xl bg-[#2F8F4E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={handleDisable}
            disabled={!isConfigured || isSaving}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-[#607568] hover:bg-[#F5F8F3] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Turn off
          </button>
        </div>

        {!canSave && sequence.length > 0 && (
          <p className="mt-3 text-xs text-[#7B8F82]">
            Choose at least three different actions.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        {status && (
          <p role="status" className="mt-4 text-sm text-[#365844]">
            {status}
          </p>
        )}

        <Link
          to="/"
          onClick={() => setSequence([])}
          className="mt-7 inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-[#607568] hover:bg-[#F5F8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E]"
        >
          Return to Kora
        </Link>
      </section>
    </main>
  );
}

export default FeedPreferencesPage;
