import { ArrowRight, Lock, ShieldCheck, TicketCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface AuthPageProps {
  onLogin: (input: { email: string; password: string }) => Promise<void>;
  onRegister: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
}

export function AuthPage({ onLogin, onRegister }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await onLogin({ email, password });
      } else {
        await onRegister({ name, email, password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-8 sm:px-6">
      <div className="grid w-full gap-8 lg:grid-cols-12 lg:items-center">
        <section className="space-y-6 lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-md border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-700">
            <span className="h-2 w-2 rounded-full bg-[#0E5A47]" />
            Box Office &amp; Ticket Commerce
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-stone-950 sm:text-4xl">
              EventHub
            </h1>
            <p className="mt-2 text-base leading-relaxed text-stone-600">
              Event Commerce &amp; Ticket Booking Platform
            </p>
          </div>

          <ul className="space-y-3 border-t border-stone-200 pt-5 text-sm text-stone-600">
            <li className="flex items-start gap-3">
              <TicketCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0E5A47]" />
              <span>
                Atomic seat inventory with 15-minute reservation holds and instant QR pass issuance.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0E5A47]" />
              <span>
                Idempotent bookings, historical price preservation, and self-service partial or full refunds.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#0E5A47]" />
              <span>
                Argon2id credentials, signed Bearer JWTs, and database-enforced access control.
              </span>
            </li>
          </ul>
        </section>

        <section className="lg:col-span-6">
          <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-6 grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-100/80 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-md py-2 text-sm font-medium transition ${
                  mode === 'login'
                    ? 'bg-white text-stone-950 ring-1 ring-stone-200'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`rounded-md py-2 text-sm font-medium transition ${
                  mode === 'register'
                    ? 'bg-white text-stone-950 ring-1 ring-stone-200'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                Create account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-sm font-medium text-stone-800"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    placeholder="Priya Nair"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-medium text-stone-800"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium text-stone-800"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0E5A47] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0A4637] disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
