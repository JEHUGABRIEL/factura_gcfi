export function needsSignedPdf(status: string): boolean {
  return status === 'approved' || status === 'sent' || status === 'partial' || status === 'paid'
}
