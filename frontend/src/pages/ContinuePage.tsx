import { Link, Navigate, useLocation } from "react-router-dom";

export default function ContinuePage() {
  const location = useLocation();

  if (location.state?.sequenceComplete !== true) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAFBF7] px-4 py-10 text-[#173B28]">
      <section
        aria-labelledby="continue-title"
        className="w-full max-w-md rounded-3xl border border-[#DCE8D9] bg-white p-7 shadow-sm sm:p-9"
      >
        <h1
          id="continue-title"
          className="text-2xl font-semibold tracking-tight"
        >
          Continue
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#607568]">
          You can continue, or return to Kora.
        </p>

        <div className="mt-7 flex flex-col gap-3">
          <Link
            to="/support"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#E7F1E3] px-5 py-3 text-sm font-semibold text-[#173B28] transition hover:bg-[#DCEBD7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E] focus-visible:ring-offset-2"
          >
            Continue
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#DCE8D9] px-5 py-3 text-sm font-medium text-[#607568] transition hover:bg-[#F5F8F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F8F4E] focus-visible:ring-offset-2"
          >
            Return to Kora
          </Link>
        </div>
      </section>
    </main>
  );
}
