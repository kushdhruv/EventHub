import { BrowserRouter, Route, Routes } from 'react-router-dom';

function HomeShell() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6 lg:px-8">
      <header className="border-b border-slate-200 pb-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              EventHub
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Event Commerce &amp; Ticket Booking Platform
            </p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
            Foundation Ready
          </span>
        </div>
      </header>

      <section aria-labelledby="platform-status-heading" className="mt-8 grid gap-6 sm:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 id="platform-status-heading" className="text-base font-semibold text-slate-900">
            Core Booking Engine
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Modular monolith architecture backed by PostgreSQL, Prisma, and strict transactional
            inventory boundaries.
          </p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Milestone M1 Active</h2>
          <p className="mt-2 text-sm text-slate-600">
            Authentication, event management, booking workflows, and admin dashboards will be
            delivered incrementally in M2–M6.
          </p>
        </article>
      </section>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<HomeShell />} />
      </Routes>
    </BrowserRouter>
  );
}
