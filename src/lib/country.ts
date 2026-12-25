/** Names that read wrong without "the" in the middle of a sentence. */
const TAKES_THE = new Set(['AE', 'BS', 'CD', 'CF', 'CZ', 'DO', 'GB', 'GM', 'KM', 'MV', 'NL', 'PH', 'SC', 'US'])

/** "Japan" or "the United States", for use inside a sentence. */
export function countryName(code: string | null): string | null {
  if (!code) return null
  try {
    const name = new Intl.DisplayNames('en', { type: 'region' }).of(code)
    if (!name || name === code) return null
    return TAKES_THE.has(code) ? `the ${name}` : name
  } catch {
    return null
  }
}

/** For headings and labels: "United States", or "Stranger" when unknown. */
export const countryTitle = (code: string | null) =>
  countryName(code)?.replace(/^the /, '') ?? 'Stranger'

/** "someone in Japan", or just "a stranger". */
export function someoneIn(code: string | null) {
  const name = countryName(code)
  return name ? `someone in ${name}` : 'a stranger'
}
