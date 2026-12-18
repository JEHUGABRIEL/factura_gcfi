import { businessId } from '../db/businessIds'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import InvoiceForm from '../components/InvoiceForm'
import { db } from '../db/db'

export default function InvoiceEdit() {
  const { id } = useParams()

  const invoice = useLiveQuery(async () => {
    if (!id) return null
    const found = await db.invoices.get(await businessId(id))
    return found ?? null
  }, [id])

  if (invoice === undefined) {
    return <p className="text-sm text-gray-500">Chargement…</p>
  }

  if (invoice === null) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-brand-red">Facture introuvable.</p>
        <Link to="/invoices" className="text-sm font-medium text-brand-black underline">
          Retour aux factures
        </Link>
      </div>
    )
  }

  return <InvoiceForm invoice={invoice} />
}
