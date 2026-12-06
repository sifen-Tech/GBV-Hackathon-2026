import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { Eye, MoreVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { API_ROOT } from "../../api/apiConfig";
import { getAuthToken } from "../../services/auth";

interface Reviewer {
  _id?: string;
  reviewer_id?: string;
  name: string;
  email: string;
  gender?: string;
  phone_number?: string;
  location?: string;
  working_hours?: {
    start: string;
    end: string;
  };
  active: boolean;
}

export default function Reviewers() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [reviewers, setReviewers] = useState<Reviewer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedReviewer, setSelectedReviewer] = useState<Reviewer | null>(
    null,
  );
  const [editingReviewer, setEditingReviewer] = useState<Reviewer | null>(null);
  const [reviewerToDelete, setReviewerToDelete] = useState<Reviewer | null>(
    null,
  );

  const [isUpdating, setIsUpdating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const API_URL = API_ROOT;

  const fetchReviewers = async () => {
    try {
      setLoading(true);
      setError("");

      const token = localStorage.getItem("adminToken") || getAuthToken();
      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.get<{ reviewers: Reviewer[] }>(
        `${API_URL}/admin/reviewers`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      setReviewers(response.data.reviewers || []);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message || t("admin.reviewers.errors.load"),
        );
      } else {
        setError(t("admin.reviewers.errors.load"));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReviewers();
  }, []);

  const handleToggleActive = async (reviewer: Reviewer) => {
    if (!reviewer.reviewer_id) return;
    try {
      setIsUpdating(true);
      setError("");
      setOpenMenu(null);

      const token = localStorage.getItem("adminToken");
      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.patch(
        `${API_URL}/admin/reviewers/${reviewer.reviewer_id}/active`,
        { active: !reviewer.active },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      const updated = response.data.reviewer || response.data;
      setReviewers((current) =>
        current.map((item) =>
          item.reviewer_id === reviewer.reviewer_id
            ? { ...item, active: updated.active ?? !reviewer.active }
            : item,
        ),
      );
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            t("admin.reviewers.errors.updateStatus"),
        );
      } else {
        setError(t("admin.common.errors.unexpected"));
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUpdateReviewer = async () => {
    if (!editingReviewer?.reviewer_id) return;
    try {
      setIsUpdating(true);
      setError("");

      const token = localStorage.getItem("adminToken");
      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      const response = await axios.patch(
        `${API_URL}/admin/reviewers/${editingReviewer.reviewer_id}`,
        {
          name: editingReviewer.name,
          email: editingReviewer.email,
          gender: editingReviewer.gender,
          phone_number: editingReviewer.phone_number,
          location: editingReviewer.location,
          working_hours: editingReviewer.working_hours,
          active: editingReviewer.active,
        },
        { headers: { Authorization: `Bearer ${token}` } },
      );

      const updated = response.data.reviewer || response.data;
      setReviewers((current) =>
        current.map((item) =>
          item.reviewer_id === editingReviewer.reviewer_id
            ? { ...item, ...updated }
            : item,
        ),
      );
      setEditingReviewer(null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message || t("admin.reviewers.errors.update"),
        );
      } else {
        setError(t("admin.common.errors.unexpected"));
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteReviewer = async () => {
    if (!reviewerToDelete?.reviewer_id) return;
    try {
      setIsDeleting(true);
      setError("");

      const token = localStorage.getItem("adminToken");
      if (!token) {
        setError(t("admin.common.errors.authRequired"));
        return;
      }

      await axios.delete(
        `${API_URL}/admin/reviewers/${reviewerToDelete.reviewer_id}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      setReviewers((current) =>
        current.filter(
          (item) => item.reviewer_id !== reviewerToDelete.reviewer_id,
        ),
      );
      setReviewerToDelete(null);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message || t("admin.reviewers.errors.delete"),
        );
      } else {
        setError(t("admin.common.errors.unexpected"));
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const translateGender = (gender?: string) => {
    if (!gender) return "—";
    const key = gender.toLowerCase();
    return ["male", "female"].includes(key)
      ? t(`admin.createAdvisor.options.${key}`)
      : gender;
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
                {t("admin.reviewers.title")}
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#455A64]">
                {t("admin.reviewers.description")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3 border-l-2 border-[#5CE1E6] pl-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#455A64]">
                    {t("admin.reviewers.directory")}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#1E262C]">
                    {t("admin.reviewers.reviewerCount", {
                      count: reviewers.length,
                    })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate("/admin/reviewers/create")}
                className="glass-pill-glow inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                <Plus size={16} />
                <span>{t("admin.navigation.createReviewer")}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Error */}
        {error && (
          <div className="glass-subcard mt-6 flex items-start justify-between gap-4 border-l-4 border-red-400 bg-red-50/75 px-4 py-4 sm:px-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-red-700">
                {t("admin.common.notice")}
              </p>
              <p className="mt-1 text-sm leading-6 text-red-800">{error}</p>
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
                {t("admin.reviewers.loading")}
              </p>
            </div>
          ) : reviewers.length === 0 ? (
            <div className="glass-card p-10">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                {t("admin.reviewers.directory")}
              </p>
              <h2 className="mt-2 text-2xl font-semibold text-[#1E262C]">
                {t("admin.reviewers.emptyTitle")}
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[#455A64]">
                {t("admin.reviewers.emptyDescription")}
              </p>
            </div>
          ) : (
            <div className="glass-card divide-y divide-white/30 overflow-visible px-4 sm:px-6">
              {reviewers.map((reviewer) => {
                const key =
                  reviewer.reviewer_id || reviewer._id || reviewer.email;
                return (
                  <div
                    key={key}
                    className="relative py-5 transition hover:bg-white/25"
                  >
                    <div className="grid gap-5 lg:grid-cols-[minmax(230px,1.5fr)_minmax(220px,1.2fr)_150px_auto] lg:items-center">
                      {/* Reviewer */}
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C] text-sm font-bold text-[#7FFFD4]">
                          {reviewer.name
                            ? reviewer.name
                                .split(" ")
                                .map((part) => part[0])
                                .slice(0, 2)
                                .join("")
                                .toUpperCase()
                            : "RV"}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1E262C]">
                            {reviewer.name}
                          </p>
                          {reviewer.reviewer_id && (
                            <p className="mt-1 truncate font-mono text-[11px] text-[#455A64]">
                              {reviewer.reviewer_id}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Contact */}
                      <div className="min-w-0">
                        <p className="truncate text-sm text-[#1E262C]">
                          {reviewer.email}
                        </p>
                        {reviewer.phone_number && (
                          <p className="mt-1 truncate text-xs text-[#455A64]">
                            {reviewer.phone_number}
                          </p>
                        )}
                      </div>

                      {/* Status */}
                      <div>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(reviewer)}
                          disabled={
                            isUpdating || isDeleting || !reviewer.reviewer_id
                          }
                          className="group flex items-center gap-2 disabled:opacity-50"
                        >
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              reviewer.active
                                ? "bg-[#5CE1E6]"
                                : "bg-[#455A64]/40"
                            }`}
                          />
                          <span
                            className={`text-xs font-semibold ${
                              reviewer.active
                                ? "text-[#1E262C]"
                                : "text-[#455A64]"
                            }`}
                          >
                            {reviewer.active
                              ? t("admin.common.active")
                              : t("admin.common.inactive")}
                          </span>
                        </button>
                        {reviewer.location && (
                          <p className="mt-1 truncate text-[11px] text-[#455A64]">
                            {reviewer.location}
                          </p>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="relative flex justify-start lg:justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenu(openMenu === key ? null : key)
                          }
                          className="glass-pill-secondary inline-flex h-9 items-center gap-2 px-3.5 text-xs font-semibold text-[#1E262C]"
                        >
                          <span>{t("admin.common.actions")}</span>
                          <MoreVertical size={16} />
                        </button>

                        {openMenu === key && (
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
                                  setSelectedReviewer(reviewer);
                                  setOpenMenu(null);
                                }}
                                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40"
                              >
                                <Eye size={16} />
                                {t("admin.common.view")}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReviewer({
                                    ...reviewer,
                                    working_hours: reviewer.working_hours || {
                                      start: "09:00",
                                      end: "17:00",
                                    },
                                  });
                                  setOpenMenu(null);
                                }}
                                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40"
                              >
                                <Pencil size={16} />
                                {t("admin.common.edit")}
                              </button>
                              <div className="border-t border-white/35" />
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewerToDelete(reviewer);
                                  setOpenMenu(null);
                                }}
                                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-red-700 transition hover:bg-red-50/75"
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
          )}
        </section>

        {/* View Modal */}
        {selectedReviewer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated max-h-[90vh] w-full max-w-lg overflow-y-auto">
              <div className="flex items-start justify-between border-b border-white/35 px-6 py-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.reviewers.profile")}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-[#1E262C]">
                    {t("admin.reviewers.details")}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedReviewer(null)}
                  className="rounded-full p-2 text-[#455A64] transition hover:bg-white/40 hover:text-[#1E262C]"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="divide-y divide-white/30 px-6">
                {[
                  [
                    t("admin.reviewers.fields.reviewerId"),
                    selectedReviewer.reviewer_id || "—",
                  ],
                  [t("admin.createReviewer.fields.name") || t("admin.createReviewer.fields.fullName"), selectedReviewer.name],
                  [t("admin.createReviewer.fields.email"), selectedReviewer.email],
                  [
                    t("admin.createReviewer.fields.gender"),
                    translateGender(selectedReviewer.gender),
                  ],
                  [
                    t("admin.createReviewer.fields.phone"),
                    selectedReviewer.phone_number || "—",
                  ],
                  [
                    t("admin.createReviewer.fields.location"),
                    selectedReviewer.location || "—",
                  ],
                  [
                    t("admin.createReviewer.availability"),
                    `${selectedReviewer.working_hours?.start || "—"} - ${
                      selectedReviewer.working_hours?.end || "—"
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
              </div>
              <div className="flex justify-end border-t border-white/35 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setSelectedReviewer(null)}
                  className="glass-pill-secondary px-5 py-2.5 text-sm font-semibold text-[#1E262C]"
                >
                  {t("admin.common.close")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editingReviewer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated max-h-[92vh] w-full max-w-2xl overflow-y-auto">
              <div className="flex items-start justify-between border-b border-white/35 px-6 py-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                    {t("admin.createReviewer.eyebrow")}
                  </p>
                  <h2 className="mt-1 text-xl font-semibold text-[#1E262C]">
                    {t("admin.reviewers.editTitle")}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingReviewer(null)}
                  className="rounded-full p-2 text-[#455A64] transition hover:bg-white/40"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="grid gap-5 px-6 py-6 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.createReviewer.fields.fullName")}
                  </label>
                  <input
                    type="text"
                    value={editingReviewer.name}
                    onChange={(e) =>
                      setEditingReviewer({
                        ...editingReviewer,
                        name: e.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.createReviewer.fields.email")}
                  </label>
                  <input
                    type="email"
                    value={editingReviewer.email}
                    onChange={(e) =>
                      setEditingReviewer({
                        ...editingReviewer,
                        email: e.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.createReviewer.fields.phone")}
                  </label>
                  <input
                    type="tel"
                    value={editingReviewer.phone_number || ""}
                    onChange={(e) =>
                      setEditingReviewer({
                        ...editingReviewer,
                        phone_number: e.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>
                <div>
                  <label className="mb-2 block text-xs font-semibold text-[#1E262C]">
                    {t("admin.createReviewer.fields.location")}
                  </label>
                  <input
                    type="text"
                    value={editingReviewer.location || ""}
                    onChange={(e) =>
                      setEditingReviewer({
                        ...editingReviewer,
                        location: e.target.value,
                      })
                    }
                    className="glass-input w-full px-3 py-2.5 text-sm text-[#1E262C]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 border-t border-white/35 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setEditingReviewer(null)}
                  className="glass-pill-secondary px-5 py-2.5 text-sm font-semibold text-[#1E262C]"
                >
                  {t("admin.common.cancel")}
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => void handleUpdateReviewer()}
                  className="glass-pill-glow px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {t("admin.common.save") || t("admin.common.edit")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Modal */}
        {reviewerToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated w-full max-w-md p-6">
              <h2 className="text-lg font-semibold text-[#1E262C]">
                {t("admin.reviewers.deleteConfirmTitle")}
              </h2>
              <p className="mt-2 text-sm text-[#455A64]">
                {t("admin.reviewers.deleteConfirmBody", {
                  name: reviewerToDelete.name,
                })}
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReviewerToDelete(null)}
                  className="glass-pill-secondary px-4 py-2 text-sm font-semibold text-[#1E262C]"
                >
                  {t("admin.common.cancel")}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleDeleteReviewer()}
                  className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {t("admin.common.delete")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
