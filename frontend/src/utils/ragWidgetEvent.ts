export const OPEN_RAG_ADVISOR_EVENT = "safepath:open-rag-advisor";

export function openRagAdvisorWidget(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_RAG_ADVISOR_EVENT));
}
