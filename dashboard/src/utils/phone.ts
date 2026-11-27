/** Mainland China mobile numbers: 11 digits, leading 1, second digit 3-9. */
export const CN_PHONE_PATTERN = /^1[3-9]\d{9}$/;

/** Drop spaces, dashes, and a ``+86`` / ``86`` prefix before validating. */
export function normalizePhone(raw: string): string {
  let cleaned = raw.replace(/[\s-]/g, "");
  if (cleaned.startsWith("+86")) cleaned = cleaned.slice(3);
  else if (cleaned.startsWith("86") && cleaned.length === 13)
    cleaned = cleaned.slice(2);
  return cleaned;
}

export function isValidPhone(raw: string): boolean {
  return CN_PHONE_PATTERN.test(normalizePhone(raw));
}
