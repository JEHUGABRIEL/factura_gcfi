import { useId } from 'react'
import { Pencil } from 'lucide-react'
import { paymentMethodOptions } from '../config/company'
import { CUSTOM_PAYMENT_METHOD_ID } from '../lib/paymentMethods'

type Props = {
  methodId: string
  method: string
  details: string
  detailsLocked: boolean
  onMethodChange: (id: string) => void
  onLabelChange: (label: string) => void
  onDetailsChange: (details: string) => void
  onUnlock: () => void
}

const fieldClass = 'block w-full min-w-0 rounded border border-gray-300 bg-brand-white px-2 py-1.5 text-sm text-brand-black outline-none focus:border-brand-red'
const labelClass = 'mb-1 block text-sm font-medium text-brand-black'

export default function PaymentMethodFields({
  methodId, method, details, detailsLocked, onMethodChange, onLabelChange, onDetailsChange, onUnlock,
}: Props) {
  const id = useId()
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2.5">
      <div className="min-w-0">
        <label htmlFor={`${id}-method`} className={labelClass}>Moyen de paiement</label>
        <select id={`${id}-method`} value={methodId} onChange={event => onMethodChange(event.target.value)} className={fieldClass}>
          {paymentMethodOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </div>
      <div className="min-w-0">
        <label htmlFor={`${id}-details`} className={labelClass}>Détails</label>
        <div className="flex min-w-0 items-center gap-1.5">
          <input id={`${id}-details`} value={details} readOnly={detailsLocked}
            onChange={event => onDetailsChange(event.target.value)}
            placeholder="Numéro ou mention" className={`${fieldClass} ${detailsLocked ? 'bg-brand-gray text-gray-600' : ''}`} />
          {detailsLocked && (
            <button type="button" onClick={onUnlock} title="Modifier les détails" aria-label="Modifier les détails"
              className="shrink-0 rounded border border-gray-300 p-1.5 text-brand-black hover:bg-brand-gray">
              <Pencil size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {methodId === CUSTOM_PAYMENT_METHOD_ID && (
        <div className="col-span-2 min-w-0">
          <label htmlFor={`${id}-label`} className={labelClass}>Libellé</label>
          <input id={`${id}-label`} value={method} onChange={event => onLabelChange(event.target.value)}
            placeholder="Par Western Union" className={fieldClass} />
        </div>
      )}
    </div>
  )
}
