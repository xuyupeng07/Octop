/**
 * Token counts for UI copy: `947`, `12.4k`, `1.2M`.
 * One decimal is enough at every unit, and a trailing `.0` is dropped so exact
 * values stay short (`128k`, not `128.0k`).
 */
const TOKEN_UNITS: ReadonlyArray<readonly [number, string]> = [
  [1_000_000_000, "B"],
  [1_000_000, "M"],
  [1_000, "k"],
];

export function formatTokenCount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (let i = 0; i < TOKEN_UNITS.length; i += 1) {
    const [size, suffix] = TOKEN_UNITS[i];
    if (abs < size) continue;
    const scaled = Math.round((abs / size) * 10) / 10;
    // 999_950 rounds to 1000k; promote it to the next unit instead.
    if (scaled >= 1000 && i > 0) {
      const [nextSize, nextSuffix] = TOKEN_UNITS[i - 1];
      return `${sign}${Math.round((abs / nextSize) * 10) / 10}${nextSuffix}`;
    }
    return `${sign}${scaled}${suffix}`;
  }
  return `${sign}${Math.round(abs)}`;
}
