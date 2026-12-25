const MAX_LENGTH = 20
const FALLBACK = 'explorer'

// "Riya Jenson" -> "riya_jenson". Matches the rules in validators.js.
// Names with no usable letters get a neutral name, never part of the email.
export function usernameBase(name) {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, MAX_LENGTH)
    .replace(/^_+|_+$/g, '')
  return base.length >= 3 ? base : FALLBACK
}

// base, base2, base3... skipping names already taken (ignoring case)
export function nextFreeUsername(base, takenNames) {
  const taken = new Set(takenNames.map((name) => name.toLowerCase()))
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : String(n)
    const candidate = base.slice(0, MAX_LENGTH - suffix.length) + suffix
    if (!taken.has(candidate)) return candidate
  }
}
