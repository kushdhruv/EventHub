interface StatusBannerProps {
  notice?: string | null;
  error?: string | null;
}

export function StatusBanner({ notice, error }: StatusBannerProps) {
  return (
    <>
      {notice && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-200 bg-[#ECF5F2] px-4 py-3 text-sm font-medium text-[#0E5A47]"
        >
          {notice}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
    </>
  );
}
