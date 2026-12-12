import AppBrand from '../components/AppBrand'

export default function Loading() {
  return (
    <div className="grid h-full min-h-64 place-items-center bg-[#f1efeb] p-4 text-brand-black">
      <div className="ui-card w-full max-w-xs p-6">
        <AppBrand />
        <div role="status" className="mt-5 space-y-2.5">
          <p className="text-sm font-medium text-stone-600">Chargement…</p>
          <div className="h-1 overflow-hidden rounded-full bg-[#e8efe9]" aria-hidden="true">
            <div className="h-full w-1/3 rounded-full bg-[#466453] motion-safe:animate-[loading-slide_1.5s_ease-in-out_infinite_alternate]" />
          </div>
        </div>
      </div>
    </div>
  )
}
