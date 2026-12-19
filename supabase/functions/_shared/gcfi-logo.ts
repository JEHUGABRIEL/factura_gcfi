// Tracé de référence GCFI : deux formes ouvertes et arêtes horizontales.
const upper = 'M180 0H726L612 190H270L190 272V772L0 610V180Z'
const lower = 'M365 322H732V680L622 786H445L337 992V600H540V484H452Z'

export function gcfiLogoSvg(
  width = 732,
  height = 992,
  viewBox = '0 0 732 992',
  muted = false,
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">
  <path fill="${muted ? '#E39A85' : '#C8102E'}" d="${upper}" />
  <path fill="${muted ? '#CDD1CB' : '#0A0A0A'}" d="${lower}" />
</svg>`
}
