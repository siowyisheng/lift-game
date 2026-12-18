export type HakoPose = 'wave' | 'cheer' | 'worried';

/** Hako-chan, the lift-attendant mascot, as inline SVG. */
export function hakoChan(pose: HakoPose = 'wave', size = 160): string {
  const mouth =
    pose === 'worried'
      ? '<path d="M92 118 q8 -6 16 0" stroke="#4a3b52" stroke-width="3" fill="none" stroke-linecap="round"/>'
      : '<path d="M90 114 q10 12 20 0 z" fill="#e0524f"/><path d="M95 118 q5 4 10 0" fill="#ff9aa8"/>';
  const brows =
    pose === 'worried'
      ? '<path d="M66 82 l16 -6 M134 82 l-16 -6" stroke="#5a3a2e" stroke-width="3" stroke-linecap="round"/>'
      : '';
  const sweat = pose === 'worried' ? '<path d="M146 70 q-6 12 0 16 q6 -4 0 -16z" fill="#8fd3ff"/>' : '';
  const rightArm =
    pose === 'wave' || pose === 'cheer'
      ? '<path d="M138 158 q22 -18 26 -46" stroke="#3f4a7a" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="165" cy="106" r="10" fill="#fff" stroke="#d8d0e0" stroke-width="2"/>'
      : '<path d="M138 160 q14 16 8 36" stroke="#3f4a7a" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="146" cy="198" r="9" fill="#fff"/>';
  const leftArm =
    pose === 'cheer'
      ? '<path d="M62 158 q-22 -18 -26 -46" stroke="#3f4a7a" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="35" cy="106" r="10" fill="#fff" stroke="#d8d0e0" stroke-width="2"/>'
      : '<path d="M62 160 q-14 16 -8 36" stroke="#3f4a7a" stroke-width="14" fill="none" stroke-linecap="round"/><circle cx="54" cy="198" r="9" fill="#fff"/>';
  return `<svg class="hako" viewBox="0 0 200 260" width="${size}" height="${(size * 260) / 200}" xmlns="http://www.w3.org/2000/svg" aria-label="Hako-chan">
  <ellipse cx="100" cy="250" rx="52" ry="8" fill="#000" opacity=".12"/>
  <rect x="76" y="210" width="16" height="34" rx="6" fill="#2f3b5c"/>
  <rect x="108" y="210" width="16" height="34" rx="6" fill="#2f3b5c"/>
  <ellipse cx="84" cy="244" rx="12" ry="6" fill="#4a3b52"/><ellipse cx="116" cy="244" rx="12" ry="6" fill="#4a3b52"/>
  <path d="M54 54 q-10 70 6 96 h80 q16 -26 6 -96 z" fill="#5a3a2e"/>
  ${leftArm}
  <path d="M62 146 q38 -14 76 0 l8 70 h-92 z" fill="#3f4a7a"/>
  <path d="M86 146 l14 18 l14 -18 z" fill="#fff"/>
  <path d="M96 150 l4 6 l4 -6 l-4 20 z" fill="#e0524f"/>
  <circle cx="100" cy="182" r="3.5" fill="#f4d27a"/><circle cx="100" cy="198" r="3.5" fill="#f4d27a"/>
  <rect x="58" y="146" width="16" height="5" rx="2" fill="#f4d27a"/><rect x="126" y="146" width="16" height="5" rx="2" fill="#f4d27a"/>
  ${rightArm}
  <circle cx="100" cy="94" r="50" fill="#ffe0cc"/>
  <path d="M50 92 q0 -52 50 -54 q50 2 50 54 q-12 -18 -22 -22 q-6 14 -28 16 q8 -8 8 -18 q-16 18 -44 18 q8 -6 10 -14 q-14 8 -24 20z" fill="#5a3a2e"/>
  <rect x="66" y="22" width="68" height="26" rx="8" fill="#e0524f"/>
  <rect x="66" y="38" width="68" height="7" fill="#f4d27a"/>
  <ellipse cx="100" cy="48" rx="40" ry="6" fill="#c9404a"/>
  <circle cx="100" cy="30" r="5" fill="#f4d27a"/>
  ${brows}
  <ellipse cx="78" cy="98" rx="9" ry="12" fill="#2b2433"/><ellipse cx="122" cy="98" rx="9" ry="12" fill="#2b2433"/>
  <ellipse cx="78" cy="102" rx="6" ry="6" fill="#7fb4f0"/><ellipse cx="122" cy="102" rx="6" ry="6" fill="#7fb4f0"/>
  <circle cx="81" cy="93" r="3.5" fill="#fff"/><circle cx="125" cy="93" r="3.5" fill="#fff"/>
  <circle cx="75" cy="104" r="1.6" fill="#fff"/><circle cx="119" cy="104" r="1.6" fill="#fff"/>
  <ellipse cx="64" cy="114" rx="8" ry="5" fill="#ff8fab" opacity=".55"/><ellipse cx="136" cy="114" rx="8" ry="5" fill="#ff8fab" opacity=".55"/>
  ${mouth}
  ${sweat}
</svg>`;
}
