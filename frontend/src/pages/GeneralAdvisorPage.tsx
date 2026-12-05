import { Navigate } from "react-router-dom";

// General Advisor has been replaced by SafePath's RAG AI Support & Recommendation system.
export default function GeneralAdvisorPage() {
  return <Navigate to="/user/dashboard?openRag=1" replace />;
}
