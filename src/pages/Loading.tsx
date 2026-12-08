export default function Loading() {
  return (
    <div className="flex h-full min-h-screen flex-col items-center justify-center gap-6 bg-brand-gray text-brand-black">
      <img
        src={`${import.meta.env.BASE_URL}logo.svg`}
        alt="GCFI Telecom"
        className="h-16 w-16 object-contain"
      />
      <div className="flex flex-col items-center gap-3">
        <div
          className="h-8 w-8 animate-spin rounded-full border-4 border-brand-red border-t-transparent"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-brand-black">Chargement…</p>
      </div>
    </div>
  )
}