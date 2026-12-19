declare module 'pdfmake/build/pdfmake' {
  import type { Readable } from 'node:stream'

  const pdfMake: {
    createPdf(
      definition: ReturnType<typeof import('../../supabase/functions/_shared/invoice-pdf').invoiceDefinition>
        | ReturnType<typeof import('./InvoicesListPDF').invoicesListDefinition>,
      layouts: undefined,
      fonts: typeof import('../../supabase/functions/_shared/invoice-pdf').paperFonts,
      metrics: Record<string, string>,
    ): { getStream(): Readable & { end(): void } }
  }
  export default pdfMake
}
