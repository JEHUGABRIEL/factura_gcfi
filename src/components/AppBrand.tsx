export default function AppBrand() {
  return <span className="inline-flex items-center gap-2.5">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white ring-1 ring-black/5">
      <img src="/logo.svg" alt="" className="h-7 w-6" />
    </span>
    <span className="flex flex-col">
      <span className="font-header text-xl font-bold leading-6 tracking-tight">Factura</span>
      <span className="text-[10px] font-semibold uppercase tracking-widest opacity-75">GCFI Telecom</span>
    </span>
  </span>
}
