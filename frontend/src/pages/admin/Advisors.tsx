
import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { MoreVertical, X, MessageCircle, Eye, Pencil, Trash2, UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { API_ROOT } from "../../api/apiConfig";
import { getAuthToken } from "../../services/auth";

interface Advisor {
  _id?: string;
  advisor_id?: string;
  name: string;
  email: string;
  gender: string;
  type: string;
  phone_number?: string;
  location?: string;
  working_hours?: {
    start: string;
    end: string;
  };
  active: boolean;
}

interface AdvisorsResponse {
  advisors: Advisor[];
}

export default function Advisors() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [advisors, setAdvisors] = useState<Advisor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [editError, setEditError] = useState("");

  const [selectedAdvisor, setSelectedAdvisor] = useState<Advisor | null>(null);
  const [editingAdvisor, setEditingAdvisor] = useState<Advisor | null>(null);
  const [advisorToDelete, setAdvisorToDelete] = useState<Advisor | null>(null);

  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const API_URL = API_ROOT;

  const fetchAdvisors = async () => {
    try {
      setLoading(true);
      setError("");

      const token = localStorage.getItem("adminToken") || getAuthToken();

      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.get<AdvisorsResponse>(
        `${API_URL}/advisors`,
        {
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setAdvisors(response.data.advisors || []);
    } catch (error) {
      console.error("Failed to fetch advisors:", error);

      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message || t("admin.advisors.errors.load"),
        );
      } else {
        setError(t("admin.advisors.errors.loadUnexpected"));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdvisors();
  }, []);

  const handleToggleActive = async (advisor: Advisor) => {
    if (!advisor.advisor_id) {
      setError(t("admin.advisors.errors.missingId"));
      return;
    }

    try {
      setIsUpdating(true);
      setError("");
      setSuccessMessage("");
      setOpenMenu(null);

      const token = localStorage.getItem("adminToken") || getAuthToken();

      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.patch(
        `${API_URL}/advisors/${advisor.advisor_id}/active`,
        {
          active: !advisor.active,
        },
        {
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const updatedAdvisor = response.data.advisor || response.data;

      setAdvisors((currentAdvisors) =>
        currentAdvisors.map((item) =>
          item.advisor_id === advisor.advisor_id
            ? {
                ...item,
                active: updatedAdvisor.active ?? !advisor.active,
              }
            : item,
        ),
      );

      setSuccessMessage(
        response.data?.message ||
          t("admin.advisors.statusUpdated", { defaultValue: "Advisor status updated." }),
      );
    } catch (error) {
      console.error("Failed to update advisor status:", error);

      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message ||
            t("admin.advisors.errors.updateStatus"),
        );
      } else {
        setError(t("admin.common.errors.unexpected"));
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteAdvisor = async () => {
    if (!advisorToDelete?.advisor_id) {
      setError(t("admin.advisors.errors.missingId"));
      return;
    }

    try {
      setIsDeleting(true);
      setError("");
      setSuccessMessage("");

      const token = localStorage.getItem("adminToken") || getAuthToken();

      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      await axios.delete(
        `${API_URL}/advisors/${advisorToDelete.advisor_id}`,
        {
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setAdvisors((currentAdvisors) =>
        currentAdvisors.filter(
          (advisor) =>
            advisor.advisor_id !== advisorToDelete.advisor_id,
        ),
      );

      setAdvisorToDelete(null);
      setSuccessMessage(
        t("admin.advisors.deletedSuccess", { defaultValue: "Advisor deleted successfully." }),
      );
    } catch (error) {
      console.error("Failed to delete advisor:", error);

      if (axios.isAxiosError(error)) {
        setError(
          error.response?.data?.message ||
            t("admin.advisors.errors.delete"),
        );
      } else {
        setError(t("admin.advisors.errors.deleteUnexpected"));
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUpdateAdvisor = async () => {
    if (!editingAdvisor?.advisor_id) {
      setEditError(t("admin.advisors.errors.missingId"));
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!editingAdvisor.name?.trim()) {
      setEditError(t("admin.createAdvisor.validation.name"));
      return;
    }
    if (!editingAdvisor.email?.trim() || !emailRegex.test(editingAdvisor.email.trim())) {
      setEditError(t("admin.createAdvisor.validation.email"));
      return;
    }
    if (editingAdvisor.gender !== "male" && editingAdvisor.gender !== "female") {
      setEditError(t("admin.createAdvisor.validation.gender"));
      return;
    }
    if (!["medical", "legal", "psychological"].includes(editingAdvisor.type)) {
      setEditError(t("admin.createAdvisor.validation.type"));
      return;
    }
    if (!editingAdvisor.phone_number?.trim()) {
      setEditError(t("admin.createAdvisor.validation.phone"));
      return;
    }
    if (!editingAdvisor.location?.trim()) {
      setEditError(t("admin.createAdvisor.validation.location"));
      return;
    }
    if (
      !editingAdvisor.working_hours?.start ||
      !editingAdvisor.working_hours?.end ||
      editingAdvisor.working_hours.start === editingAdvisor.working_hours.end
    ) {
      setEditError(t("admin.createAdvisor.validation.hours"));
      return;
    }

    try {
      setIsUpdating(true);
      setError("");
      setEditError("");
      setSuccessMessage("");

      const token =
        localStorage.getItem("adminToken") || getAuthToken();

      if (!token) {
        setEditError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.patch(
        `${API_URL}/advisors/${editingAdvisor.advisor_id}`,
        {
          name: editingAdvisor.name.trim(),
          email: editingAdvisor.email.trim(),
          gender: editingAdvisor.gender,
          type: editingAdvisor.type,
          phone_number: editingAdvisor.phone_number.trim(),
          location: editingAdvisor.location.trim(),
          working_hours: editingAdvisor.working_hours,
          active: editingAdvisor.active,
        },
        {
          withCredentials: true,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const updatedAdvisor = response.data.advisor || response.data;

      setAdvisors((currentAdvisors) =>
        currentAdvisors.map((advisor) =>
          advisor.advisor_id === editingAdvisor.advisor_id
            ? {
                ...advisor,
                ...updatedAdvisor,
              }
            : advisor,
        ),
      );

      setEditingAdvisor(null);
      setSuccessMessage(
        response.data?.message || t("admin.advisors.updatedSuccess", { defaultValue: "Advisor updated successfully." }),
      );
    } catch (error) {
      console.error("Failed to update advisor:", error);

      if (axios.isAxiosError(error)) {
        setEditError(
          error.response?.data?.message ||
            t("admin.advisors.errors.update"),
        );
      } else {
        setEditError(t("admin.advisors.errors.updateUnexpected"));
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleOpenChat = (advisor: Advisor) => {
    if (!advisor.advisor_id) {
      setError(t("admin.advisors.errors.noId"));
      return;
    }

    setOpenMenu(null);
    navigate(`/admin/advisors/${advisor.advisor_id}/chat`);
  };

  const openEdit = (advisor: Advisor) => {
    setOpenMenu(null);
    setEditError("");

    setEditingAdvisor({
      ...advisor,
      working_hours: advisor.working_hours || {
        start: "",
        end: "",
      },
    });
  };

  const openDelete = (advisor: Advisor) => {
    setOpenMenu(null);
    setAdvisorToDelete(advisor);
  };

  const translateGender = (gender: string) => {
    const key = gender.toLowerCase();
    return ["male", "female", "other"].includes(key)
      ? t(`admin.createAdvisor.options.${key}`)
      : gender;
  };
  const translateType = (type: string) => {
    const key = type.toLowerCase();
    return ["medical", "legal", "psychological"].includes(key)
      ? t(`admin.createAdvisor.options.${key}`)
      : type;
  };

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">

        {/* Header */}
        <header className="border-b border-white/35 pb-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#455A64]">
                {t("admin.brand.administration")}
              </p>

              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1E262C] sm:text-4xl">
                {t("admin.advisors.title")}
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#455A64]">
                {t("admin.advisors.description")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3 border-l-2 border-[#5CE1E6] pl-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#455A64]">
                    {t("admin.advisors.directory")}
                  </p>

                  <p className="mt-1 text-sm font-semibold text-[#1E262C]">
                    {t("admin.advisors.advisorCount", { count: advisors.length })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate("/admin/advisors/create")}
                className="glass-pill-glow inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                <UserPlus size={16} />
                <span>{t("admin.nav.createAdvisor", { defaultValue: "Create Advisor" })}</span>
              </button>
            </div>
          </div>
        </header>

        {successMessage && (
          <div
            role="status"
            className="glass-subcard mt-6 flex items-start justify-between gap-4 border-l-4 border-[#5CE1E6] px-4 py-3.5 sm:px-5"
          >
            <p className="text-sm font-medium text-[#1E262C]">{successMessage}</p>
            <button
              type="button"
              onClick={() => setSuccessMessage("")}
              className="rounded-full p-1 text-[#1E262C] hover:bg-white/50"
              aria-label={t("admin.common.close")}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="glass-subcard mt-6 flex items-start justify-between gap-4 border-l-4 border-red-400 bg-red-50/75 px-4 py-4 sm:px-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
                {t("admin.common.notice")}
              </p>

              <p className="mt-1 text-sm leading-6 text-red-800">
                {error}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setError("")}
              className="shrink-0 text-xl leading-none text-red-700 transition hover:text-red-900"
              aria-label={t("admin.common.closeError")}
            >
              <X size={18} />
            </button>
          </div>
        )}

        {/* Content */}
        <section className="mt-8 sm:mt-10">
          {loading ? (
            <div className="glass-card py-20 text-center">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-white/40 border-t-[#5CE1E6]" />

              <p className="mt-4 text-sm text-[#455A64]">
                {t("admin.advisors.loading")}
              </p>
            </div>
          ) : advisors.length === 0 ? (
            <div className="glass-card p-10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                {t("admin.advisors.directory")}
              </p>

              <h2 className="mt-2 text-2xl font-semibold text-[#1E262C]">
                {t("admin.advisors.emptyTitle")}
              </h2>

              <p className="mt-3 max-w-xl text-sm leading-6 text-[#455A64]">
                {t("admin.advisors.emptyDescription")}
              </p>

              <button
                type="button"
                onClick={() => navigate("/admin/advisors/create")}
                className="glass-pill-glow mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                <UserPlus size={16} />
                <span>{t("admin.nav.createAdvisor", { defaultValue: "Create Advisor" })}</span>
              </button>
            </div>
          ) : (
            <div>
              {/* Section heading */}
              <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.advisors.directory")}
                  </p>

                  <h2 className="mt-1 text-xl font-semibold text-[#1E262C]">
                    {t("admin.advisors.accounts")}
                  </h2>
                </div>

                <p className="text-xs text-[#455A64]">
                  {t("admin.advisors.selectForActions")}
                </p>
              </div>

              {/* Advisor list */}
              <div className="glass-card divide-y divide-white/30 overflow-visible px-4 sm:px-6">
                {advisors.map((advisor) => {
                  const advisorKey =
                    advisor.advisor_id ||
                    advisor._id ||
                    advisor.email;

                  return (
                    <div
                      key={advisorKey}
                      className="relative py-5 transition hover:bg-white/25"
                    >
                      <div className="grid gap-5 lg:grid-cols-[minmax(230px,1.5fr)_minmax(220px,1.2fr)_140px_150px_auto] lg:items-center">

                        {/* Advisor */}
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C] text-sm font-bold text-[#7FFFD4]">
                            {advisor.name
                              ? advisor.name
                                  .split(" ")
                                  .map((part) => part[0])
                                  .slice(0, 2)
                                  .join("")
                                  .toUpperCase()
                              : "AD"}
                          </div>

                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#1E262C]">
                              {advisor.name}
                            </p>

                            {advisor.advisor_id && (
                              <p className="mt-1 truncate font-mono text-[11px] text-[#455A64]">
                                {advisor.advisor_id}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Contact */}
                        <div className="min-w-0">
                          <p className="truncate text-sm text-[#1E262C]">
                            {advisor.email}
                          </p>

                          {advisor.phone_number && (
                            <p className="mt-1 truncate text-xs text-[#455A64]">
                              {advisor.phone_number}
                            </p>
                          )}
                        </div>

                        {/* Type */}
                        <div>
                          <span className="inline-flex rounded-full border border-[#7FFFD4]/60 bg-white/45 px-3 py-1 text-[11px] font-semibold capitalize text-[#1E262C]">
                            {translateType(advisor.type)}
                          </span>
                        </div>

                        {/* Status */}
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleActive(advisor)
                            }
                            disabled={
                              isUpdating ||
                              isDeleting ||
                              !advisor.advisor_id
                            }
                            className="group flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                advisor.active
                                  ? "bg-[#5CE1E6]"
                                  : "bg-[#455A64]/40"
                              }`}
                            />

                            <span
                              className={`text-xs font-semibold ${
                                advisor.active
                                  ? "text-[#1E262C]"
                                  : "text-[#455A64]"
                              }`}
                            >
                              {advisor.active
                                ? t("admin.common.active")
                                : t("admin.common.inactive")}
                            </span>
                          </button>

                          {advisor.location && (
                            <p className="mt-1 truncate text-[11px] text-[#455A64]">
                              {advisor.location}
                            </p>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="relative flex justify-start lg:justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenu(
                                openMenu === advisorKey
                                  ? null
                                  : advisorKey,
                              )
                            }
                            className="glass-pill-secondary inline-flex h-9 items-center gap-2 px-3.5 text-xs font-semibold text-[#1E262C]"
                          >
                            <span>{t("admin.common.actions")}</span>
                            <MoreVertical size={16} />
                          </button>

                          {openMenu === advisorKey && (
                            <>
                              <button
                                type="button"
                                aria-label={t("admin.common.closeActions")}
                                className="fixed inset-0 z-30 cursor-default"
                                onClick={() => setOpenMenu(null)}
                              />

                              <div className="glass-card-elevated absolute right-0 top-11 z-40 w-44 overflow-hidden">

                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAdvisor(advisor);
                                    setOpenMenu(null);
                                  }}
                                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40"
                                >
                                  <Eye size={16} />
                                  {t("admin.common.view")}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenChat(advisor)
                                  }
                                  disabled={!advisor.advisor_id}
                                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40 disabled:opacity-40"
                                >
                                  <MessageCircle size={16} />
                                  {t("admin.common.chat")}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    openEdit(advisor)
                                  }
                                  disabled={!advisor.advisor_id}
                                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40 disabled:opacity-40"
                                >
                                  <Pencil size={16} />
                                  {t("admin.common.edit")}
                                </button>

                                <div className="border-t border-white/35" />

                                <button
                                  type="button"
                                  onClick={() =>
                                    openDelete(advisor)
                                  }
                                  disabled={!advisor.advisor_id}
                                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-red-700 transition hover:bg-red-50/75 disabled:opacity-40"
                                >
                                  <Trash2 size={16} />
                                  {t("admin.common.delete")}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* View Modal */}
        {selectedAdvisor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated max-h-[90vh] w-full max-w-lg overflow-y-auto">

              <div className="flex items-start justify-between border-b border-white/35 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.advisors.profile")}
                  </p>

                  <h2 className="mt-1 text-xl font-semibold text-[#1E262C]">
                    {t("admin.advisors.details")}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedAdvisor(null)}
                  className="rounded-full p-2 text-[#455A64] transition hover:bg-white/40 hover:text-[#1E262C]"
                  aria-label={t("admin.common.close")}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="divide-y divide-white/30 px-5 sm:px-6">
                {[
                  [
                    t("admin.advisors.fields.advisorId"),
                    selectedAdvisor.advisor_id || "—",
                  ],
                  [t("admin.advisors.fields.name"), selectedAdvisor.name],
                  [t("admin.advisors.fields.email"), selectedAdvisor.email],
                  [t("admin.advisors.fields.gender"), translateGender(selectedAdvisor.gender)],
                  [t("admin.advisors.fields.type"), translateType(selectedAdvisor.type)],
                  [
                    t("admin.advisors.fields.phone"),
                    selectedAdvisor.phone_number || "—",
                  ],
                  [
                    t("admin.advisors.fields.location"),
                    selectedAdvisor.location || "—",
                  ],
                  [
                    t("admin.advisors.fields.workingHours"),
                    `${selectedAdvisor.working_hours?.start || "—"} - ${
                      selectedAdvisor.working_hours?.end || "—"
                    }`,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-start justify-between gap-5 py-4"
                  >
                    <p className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#455A64]">
                      {label}
                    </p>

                    <p className="max-w-[65%] break-words text-right text-sm text-[#1E262C]">
                      {value}
                    </p>
                  </div>
                ))}

                <div className="flex items-center justify-between py-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#455A64]">
                    {t("admin.advisors.fields.status")}
                  </p>

                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        selectedAdvisor.active
                          ? "bg-[#5CE1E6]"
                          : "bg-[#455A64]/40"
                      }`}
                    />

                    <p className="text-sm font-semibold text-[#1E262C]">
                      {selectedAdvisor.active
                        ? t("admin.common.active")
                        : t("admin.common.inactive")}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-white/35 px-5 py-5 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => setSelectedAdvisor(null)}
                  className="glass-pill-secondary px-5 py-2.5 text-sm font-semibold text-[#1E262C]"
                >
                  {t("admin.common.close")}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenChat(selectedAdvisor)}
                  disabled={!selectedAdvisor.advisor_id}
                  className="glass-pill-glow inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  <MessageCircle size={16} />
                  {t("admin.advisors.openChat")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editingAdvisor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated max-h-[92vh] w-full max-w-2xl overflow-y-auto">

              <div className="flex items-start justify-between border-b border-white/35 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.advisors.management")}
                  </p>

                  <h2 className="mt-1 text-xl font-semibold text-[#1E262C]">
                    {t("admin.advisors.editTitle")}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setEditingAdvisor(null)}
                  className="rounded-full p-2 text-[#455A64] transition hover:bg-white/40 hover:text-[#1E262C]"
                  aria-label={t("admin.common.close")}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid gap-5 px-5 py-6 sm:grid-cols-2 sm:px-6">
                {editError && (
                  <div
                    role="alert"
                    className="sm:col-span-2 rounded-2xl border border-red-300/60 bg-red-50/75 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    {editError}
                  </div>
                )}

                {/* Advisor ID */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.advisorId")}
                  </label>

                  <input
                    type="text"
                    value={editingAdvisor.advisor_id || ""}
                    disabled
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#455A64] opacity-75"
                  />
                </div>

                {/* Name */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.name")}
                  </label>

                  <input
                    type="text"
                    value={editingAdvisor.name}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        name: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* Email */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.email")}
                  </label>

                  <input
                    type="email"
                    value={editingAdvisor.email}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        email: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* Gender */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.gender")}
                  </label>

                  <select
                    value={editingAdvisor.gender}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        gender: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  >
                    <option value="">{t("admin.createAdvisor.options.selectGender")}</option>
                    <option value="male">{t("admin.createAdvisor.options.male")}</option>
                    <option value="female">{t("admin.createAdvisor.options.female")}</option>
                  </select>
                </div>

                {/* Type */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.type")}
                  </label>

                  <select
                    value={editingAdvisor.type}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        type: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  >
                    <option value="">{t("admin.createAdvisor.options.selectType")}</option>
                    <option value="medical">{t("admin.createAdvisor.options.medical")}</option>
                    <option value="legal">{t("admin.createAdvisor.options.legal")}</option>
                    <option value="psychological">
                      {t("admin.createAdvisor.options.psychological")}
                    </option>
                  </select>
                </div>

                {/* Phone */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.phone")}
                  </label>

                  <input
                    type="text"
                    value={editingAdvisor.phone_number || ""}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        phone_number: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* Location */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.location")}
                  </label>

                  <input
                    type="text"
                    value={editingAdvisor.location || ""}
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        location: event.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* Start */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.workingHoursStart")}
                  </label>

                  <input
                    type="time"
                    value={
                      editingAdvisor.working_hours?.start || ""
                    }
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        working_hours: {
                          start: event.target.value,
                          end:
                            editingAdvisor.working_hours?.end ||
                            "",
                        },
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* End */}
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.advisors.fields.workingHoursEnd")}
                  </label>

                  <input
                    type="time"
                    value={
                      editingAdvisor.working_hours?.end || ""
                    }
                    onChange={(event) =>
                      setEditingAdvisor({
                        ...editingAdvisor,
                        working_hours: {
                          start:
                            editingAdvisor.working_hours?.start ||
                            "",
                          end: event.target.value,
                        },
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>

                {/* Active */}
                <div className="sm:col-span-2">
                  <div className="glass-subcard p-4">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={editingAdvisor.active}
                        onChange={(event) =>
                          setEditingAdvisor({
                            ...editingAdvisor,
                            active: event.target.checked,
                          })
                        }
                        className="mt-1 h-4 w-4 accent-[#1E262C]"
                      />

                      <span>
                        <span className="block text-sm font-semibold text-[#1E262C]">
                          {t("admin.advisors.activeToggle")}
                        </span>

                        <span className="mt-1 block text-xs leading-5 text-[#455A64]">
                          {t("admin.advisors.activeDescription")}
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-white/35 px-5 py-5 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => setEditingAdvisor(null)}
                  disabled={isUpdating}
                  className="glass-pill-secondary px-5 py-2.5 text-sm font-semibold text-[#1E262C] disabled:opacity-50"
                >
                  {t("admin.common.cancel")}
                </button>

                <button
                  type="button"
                  onClick={handleUpdateAdvisor}
                  disabled={isUpdating}
                  className="glass-pill-glow px-5 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isUpdating ? t("admin.common.saving") : t("admin.common.saveChanges")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Modal */}
        {advisorToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated w-full max-w-md">

              <div className="flex items-start justify-between border-b border-white/35 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.advisors.confirmationRequired")}
                  </p>

                  <h2 className="mt-2 text-xl font-semibold text-[#1E262C]">
                    {t("admin.advisors.deleteTitle")}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setAdvisorToDelete(null)}
                  className="rounded-full p-2 text-[#455A64] transition hover:bg-white/40 hover:text-[#1E262C]"
                  aria-label={t("admin.common.close")}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="px-5 py-6 sm:px-6">
                <p className="text-sm leading-6 text-[#455A64]">
                  {t("admin.advisors.deleteConfirm", { name: advisorToDelete.name })}
                </p>

                <div className="glass-subcard mt-5 border-[#7FFFD4]/60 px-4 py-3">
                  <p className="text-xs leading-5 text-[#1E262C]">
                    {t("admin.advisors.deleteWarning")}
                  </p>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-white/35 px-5 py-5 sm:flex-row sm:justify-end sm:px-6">
                <button
                  type="button"
                  onClick={() => setAdvisorToDelete(null)}
                  disabled={isDeleting}
                  className="glass-pill-secondary px-5 py-2.5 text-sm font-semibold text-[#1E262C] disabled:opacity-50"
                >
                  {t("admin.common.cancel")}
                </button>

                <button
                  type="button"
                  onClick={handleDeleteAdvisor}
                  disabled={isDeleting}
                  className="rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeleting ? t("admin.common.deleting") : t("admin.advisors.deleteTitle")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
