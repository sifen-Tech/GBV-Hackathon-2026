import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BellRing,
  Check,
  Loader2,
  Phone,
  RefreshCw,
  Save,
  ShieldAlert,
} from "lucide-react";
import {
  adminFetchEmergencyContacts,
  adminFetchEmergencyRequests,
  adminSaveEmergencyContact,
  adminUpdateEmergencyRequestStatus,
  type EmergencyAssistanceRequestItem,
  type EmergencyContactItem,
} from "../../api/reportApi";
import socket, { connectSocket } from "../../services/socket";

type EditableContact = EmergencyContactItem & { active?: boolean };

export default function AdminEmergencyContacts() {
  const { t } = useTranslation();

  const [contacts, setContacts] = useState<EditableContact[]>([]);
  const [requests, setRequests] = useState<EmergencyAssistanceRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [updatingRequestId, setUpdatingRequestId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const loadAll = async () => {
    try {
      setLoading(true);
      setError("");
      const [contactList, requestList] = await Promise.all([
        adminFetchEmergencyContacts(),
        adminFetchEmergencyRequests(),
      ]);
      setContacts(contactList);
      setRequests(requestList);
    } catch {
      setError(
        t("admin.emergency.loadError", {
          defaultValue: "Failed to load emergency contacts and assistance requests.",
        }),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    connectSocket();
    const joinAdmins = () => {
      socket.emit("join_admin_workspace");
    };
    if (socket.connected) joinAdmins();
    socket.on("connect", joinAdmins);

    const handleNewRequest = () => {
      void adminFetchEmergencyRequests()
        .then(setRequests)
        .catch(() => {});
    };
    socket.on("emergency_assistance_request", handleNewRequest);

    return () => {
      socket.off("connect", joinAdmins);
      socket.off("emergency_assistance_request", handleNewRequest);
    };
  }, []);

  const handleFieldChange = (
    contactId: string,
    field: keyof EditableContact,
    value: string | boolean,
  ) => {
    setContacts((prev) =>
      prev.map((item) =>
        item.contact_id === contactId ? { ...item, [field]: value } : item,
      ),
    );
  };

  const handleSaveContact = async (contact: EditableContact) => {
    if (!contact.name.trim() || !contact.number.trim()) {
      setError(
        t("admin.emergency.validationRequired", {
          defaultValue: "Sector name and phone number are required.",
        }),
      );
      return;
    }

    try {
      setSavingId(contact.contact_id);
      setError("");
      setStatusMessage("");
      const updated = await adminSaveEmergencyContact(contact.contact_id, {
        name: contact.name.trim(),
        number: contact.number.trim(),
        availability: contact.availability?.trim() || "24/7",
        notes: contact.notes?.trim() || "",
        label_key: contact.label_key || "general",
        active: contact.active !== undefined ? contact.active : true,
      });
      setContacts((prev) =>
        prev.map((item) =>
          item.contact_id === contact.contact_id ? updated : item,
        ),
      );
      setStatusMessage(
        t("admin.emergency.savedSuccess", {
          name: updated.name,
          defaultValue: `Saved emergency contact: ${updated.name}`,
        }),
      );
    } catch {
      setError(
        t("admin.emergency.saveError", {
          defaultValue: "Failed to save emergency contact.",
        }),
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleUpdateRequest = async (
    requestId: string,
    status: EmergencyAssistanceRequestItem["status"],
  ) => {
    try {
      setUpdatingRequestId(requestId);
      setError("");
      const updated = await adminUpdateEmergencyRequestStatus(requestId, {
        status,
      });
      setRequests((prev) =>
        prev.map((req) => (req.request_id === requestId ? updated : req)),
      );
      setStatusMessage(
        t("admin.emergency.requestUpdated", {
          id: requestId,
          defaultValue: `Request ${requestId} marked as ${status}.`,
        }),
      );
    } catch {
      setError(
        t("admin.emergency.requestUpdateError", {
          defaultValue: "Failed to update emergency request status.",
        }),
      );
    } finally {
      setUpdatingRequestId(null);
    }
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-[#2F8F4E]/15 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2F8F4E]">
              {t("admin.navigation.emergencyContacts", {
                defaultValue: "Urgent Help & Emergency Response",
              })}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#173B28]">
              {t("admin.emergency.title", {
                defaultValue: "Emergency Sectors & Assistance Requests",
              })}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#176B3A]/75">
              {t("admin.emergency.description", {
                defaultValue:
                  "Configure verified sector phone numbers for the Urgent Help page and respond to incoming survivor assistance notifications.",
              })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2F8F4E]/25 bg-white px-4 py-2 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>{t("common.refresh", { defaultValue: "Refresh" })}</span>
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="mt-6 flex items-center gap-2 rounded-xl border border-[#2F8F4E]/30 bg-[#E7F1E3] px-4 py-3 text-sm font-medium text-[#173B28]"
          >
            <Check size={16} className="text-[#2F8F4E]" />
            <span>{statusMessage}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-14 text-sm text-[#607568]">
            <Loader2 size={18} className="animate-spin text-[#2F8F4E]" />
            <span>{t("common.loading")}</span>
          </div>
        ) : (
          <div className="mt-8 space-y-10">
            {/* Incoming Emergency Assistance Notifications */}
            <section className="rounded-2xl border border-[#DCE8D9] bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-700">
                    <BellRing size={18} />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-[#173B28]">
                      {t("admin.emergency.requestsHeading", {
                        defaultValue: "Incoming Assistance Notifications",
                      })}
                    </h2>
                    <p className="text-xs text-[#607568]">
                      {t("admin.emergency.requestsCount", {
                        count: requests.length,
                        defaultValue: `${requests.length} total request(s)`,
                      })}
                    </p>
                  </div>
                </div>
              </div>

              {requests.length === 0 ? (
                <p className="mt-4 rounded-xl bg-[#FAFBF7] p-4 text-sm text-[#607568]">
                  {t("admin.emergency.noRequests", {
                    defaultValue: "No emergency assistance notifications received yet.",
                  })}
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#EEF4EB] rounded-xl border border-[#DCE8D9]">
                  {requests.map((req) => (
                    <div
                      key={req.request_id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#176B3A]">
                            {req.request_id}
                          </span>
                          <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-xs font-semibold text-[#176B3A]">
                            {req.sector_name}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                              req.status === "pending"
                                ? "bg-red-100 text-red-800"
                                : req.status === "resolved"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <p className="text-sm text-[#173B28]">{req.message}</p>
                        <div className="flex flex-wrap gap-4 text-xs text-[#607568]">
                          {req.location_text && (
                            <span>Location: {req.location_text}</span>
                          )}
                          {req.preferred_safe_contact && (
                            <span>Contact: {req.preferred_safe_contact}</span>
                          )}
                          <span>
                            {new Date(req.created_at).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-2">
                        {(
                          ["acknowledged", "dispatched", "resolved"] as const
                        ).map((nextStatus) => (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={
                              updatingRequestId === req.request_id ||
                              req.status === nextStatus
                            }
                            onClick={() =>
                              void handleUpdateRequest(req.request_id, nextStatus)
                            }
                            className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-1.5 text-xs font-semibold capitalize text-[#173B28] transition hover:bg-[#E7F1E3] disabled:opacity-45"
                          >
                            {nextStatus}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Emergency Contact Sectors Configuration */}
            <section className="rounded-2xl border border-[#DCE8D9] bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                  <Phone size={18} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#173B28]">
                    {t("admin.emergency.contactsHeading", {
                      defaultValue: "Emergency Assistance Sectors",
                    })}
                  </h2>
                  <p className="text-xs text-[#607568]">
                    {t("admin.emergency.contactsSubtitle", {
                      defaultValue:
                        "Replace placeholder values with verified emergency telephone numbers.",
                    })}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {contacts.map((contact) => {
                  const isPlaceholder =
                    contact.number === "REPLACE_WITH_VERIFIED_NUMBER";
                  return (
                    <div
                      key={contact.contact_id}
                      className="space-y-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#176B3A]">
                          {contact.contact_id}
                        </span>
                        {isPlaceholder ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle size={12} />
                            Unconfigured
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#176B3A]">
                            <ShieldAlert size={12} />
                            Verified
                          </span>
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                          Sector Name
                        </label>
                        <input
                          type="text"
                          value={contact.name}
                          onChange={(e) =>
                            handleFieldChange(
                              contact.contact_id,
                              "name",
                              e.target.value,
                            )
                          }
                          className="w-full rounded-lg border border-[#DCE8D9] bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                        />
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                            Phone Number
                          </label>
                          <input
                            type="text"
                            value={contact.number}
                            onChange={(e) =>
                              handleFieldChange(
                                contact.contact_id,
                                "number",
                                e.target.value,
                              )
                            }
                            className="w-full rounded-lg border border-[#DCE8D9] bg-white px-3 py-2 font-mono text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                            Availability
                          </label>
                          <input
                            type="text"
                            value={contact.availability}
                            onChange={(e) =>
                              handleFieldChange(
                                contact.contact_id,
                                "availability",
                                e.target.value,
                              )
                            }
                            className="w-full rounded-lg border border-[#DCE8D9] bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                          Short Description
                        </label>
                        <input
                          type="text"
                          value={contact.notes || ""}
                          onChange={(e) =>
                            handleFieldChange(
                              contact.contact_id,
                              "notes",
                              e.target.value,
                            )
                          }
                          className="w-full rounded-lg border border-[#DCE8D9] bg-white px-3 py-2 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#173B28]">
                          <input
                            type="checkbox"
                            checked={contact.active !== false}
                            onChange={(e) =>
                              handleFieldChange(
                                contact.contact_id,
                                "active",
                                e.target.checked,
                              )
                            }
                            className="h-4 w-4 accent-[#2F8F4E]"
                          />
                          <span>Active</span>
                        </label>

                        <button
                          type="button"
                          disabled={savingId === contact.contact_id}
                          onClick={() => void handleSaveContact(contact)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F8F4E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-60"
                        >
                          {savingId === contact.contact_id ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Save size={14} />
                          )}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
