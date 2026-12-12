import { ArrowRight, QrCode, RotateCcw, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface AuthPageProps {
  onLogin: (input: { email: string; password: string }) => Promise<void>;
  onRegister: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<void>;
  onExternalLogin?: (provider: 'GOOGLE' | 'GITHUB') => Promise<void>;
}

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Book in seconds',
    detail: 'See live open seats and grab yours immediately or hold for 15 minutes.',
  },
  {
    icon: QrCode,
    title: 'Instant phone pass',
    detail: 'Get your scannable QR ticket right away—no printing needed.',
  },
  {
    icon: RotateCcw,
    title: 'Easy changes',
    detail: 'Cancel or request a refund anytime before the event starts.',
  },
];

export function AuthPage({
  onLogin,
  onRegister,
  onExternalLogin,
}: AuthPageProps) {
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
    <main className="mx-auto flex min-h-screen max-w-6xl items-center px-4 py-8 sm:px-6">
      <div className="grid w-full gap-8 lg:grid-cols-12 lg:items-center">
        <section className="space-y-5 lg:col-span-7">
          <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-stone-900">
            <img
              src="/images/hero-events.jpg"
              alt="Guests enjoying a live event in an evening concert pavilion"
              className="h-60 w-full object-cover sm:h-72"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live Tickets &amp; QR Entry
              </span>
              <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                EventHub
              </h1>
              <p className="mt-1 text-sm text-stone-200 sm:text-base">
                Event Commerce &amp; Ticket Booking Platform
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-stone-200 bg-white p-4"
                >
                  <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF5F2] text-[#0E5A47]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="mt-2.5 text-sm font-semibold text-stone-950">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    {item.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8">
            <div className="mb-5">
              <h2 className="text-xl font-bold tracking-tight text-stone-950">
                {mode === 'login' ? 'Welcome back' : 'Join EventHub'}
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                {mode === 'login'
                  ? 'Sign in to view events and access your tickets.'
                  : 'Create an account to book upcoming shows in seconds.'}
              </p>
            </div>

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
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0E5A47] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0A4637] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {onExternalLogin && (
              <div className="mt-5 border-t border-stone-200 pt-5">
                <p className="mb-3 text-center text-xs font-medium text-stone-500">
                  Or quick sign in with
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void onExternalLogin('GOOGLE')}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                  >
                    Continue with Google
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void onExternalLogin('GITHUB')}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                  >
                    Continue with GitHub
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
