// The first page's small drawings: the six clothing tones and the two avatars as pictures.
export const TONES = ['#c8543f', '#d9a23a', '#6fa86f', '#4a93bd', '#8d73c9', '#cf7fa3'];
export const TONE_NAMES = ['ferrugem', 'âmbar', 'musgo', 'maré', 'violeta', 'rosa'];
export const AVATAR_NAMES = ['Casaco longo', 'Gorro e mochila'];

/** An avatar as a small SVG string: a head, a body, and what tells the two apart. */
export function avatarSvg(avatar, tone, size = 56) {
  const col = TONES[tone] ?? TONES[0];
  const body = avatar === 0
    ? `<path d="M18 62 L21 34 Q32 26 43 34 L46 62 Z" fill="${col}"/><path d="M32 30 L32 62" stroke="#0006" stroke-width="2"/>`
    : `<path d="M20 62 L22 36 Q32 30 42 36 L44 62 Z" fill="${col}"/><rect x="42" y="38" width="7" height="14" rx="2" fill="#0007"/>`;
  const head = avatar === 0
    ? '<circle cx="32" cy="20" r="8" fill="#e6d3bd"/><path d="M23 18 Q32 6 41 18 Q32 13 23 18Z" fill="#2c2a33"/>'
    : '<circle cx="32" cy="20" r="8" fill="#e6d3bd"/><path d="M23 18 Q32 8 41 18 L41 20 L23 20Z" fill="#33403a"/><rect x="22" y="17" width="20" height="3" fill="#33403a"/>';
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${head}${body}</svg>`;
}
