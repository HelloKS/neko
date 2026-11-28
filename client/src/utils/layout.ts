// Responsive layout queries. Keep in sync with src/assets/styles/_variables.scss.
export const QUERY_STACKED = '(max-width: 1023.98px) and (orientation: portrait)'
export const QUERY_COMPACT = '(max-height: 500px) and (orientation: landscape)'
export const QUERY_TOUCH = '(pointer: coarse)'

function matches(query: string) {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches
}

// primary input is a finger (phones, tablets): no hover, no right click
export function isTouch() {
  return matches(QUERY_TOUCH)
}
