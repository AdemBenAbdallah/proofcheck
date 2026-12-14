/**
 * proofcheck logo: the QED tombstone (∎) broken open by a checkmark, in neon green.
 * Vector redraw of the Gemini-generated concept in assets/logo.png, so it stays crisp at any size.
 */
export const BRAND_GREEN = '#39ff88';
export const BRAND_CYAN = '#22d3ee';

export function logoSvg(size = 32, opts: { glow?: boolean } = {}): string {
  const glow = opts.glow !== false;
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" aria-hidden="true"${
    glow ? ' style="filter:drop-shadow(0 0 6px rgba(57,255,136,.45))"' : ''
  }><defs><linearGradient id="pcg" x1="0" y1="64" x2="64" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${BRAND_GREEN}"/><stop offset="1" stop-color="#4dffc3"/></linearGradient><clipPath id="pcc"><rect x="9" y="17" width="38" height="38" rx="2"/></clipPath></defs><rect x="9" y="17" width="38" height="38" rx="2" fill="url(#pcg)"/><path clip-path="url(#pcc)" d="M17 36 L27 46 L55 15" stroke="#0a0a0f" stroke-width="13" stroke-linecap="square" stroke-linejoin="miter"/><path d="M17 36 L27 46 L55 15" stroke="url(#pcg)" stroke-width="6.5" stroke-linecap="square" stroke-linejoin="miter"/></svg>`;
}

/** Same logo as a data: URI, for <link rel="icon">. */
export function logoFaviconDataUri(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0a0a0f"/><g transform="translate(4 2) scale(.9)">${logoSvg(64, { glow: false })
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>$/, '')}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
