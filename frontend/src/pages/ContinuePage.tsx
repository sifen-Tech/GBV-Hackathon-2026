import { Link, Navigate, useLocation } from "react-router-dom";

export default function ContinuePage() {
  const location = useLocation();

  if (location.state?.sequenceComplete !== true) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-transparent px-4 py-10 text-[#1E262C]">
      <section
        aria-labelledby="continue-title"
        className="glass-card-elevated w-full max-w-md p-7 sm:p-9"
      >
        <h1
          id="continue-title"
          className="text-2xl font-semibold tracking-tight"
        >
          Continue
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#3D4B56]">
          You can continue, or return to Kora.
        </p>

        <div className="mt-7 flex flex-col gap-3">
          <Link
            to="/support"
            className="glass-pill-glow min-h-11 px-5 py-3 text-sm"
          >
            Continue
          </Link>
          <Link
            to="/"
            className="glass-pill-secondary min-h-11 px-5 py-3 text-sm"
          >
            Return to Kora
          </Link>
        </div>
      </section>
    </main>
  );
}
