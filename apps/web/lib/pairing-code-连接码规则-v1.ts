export function isCustomPairingCode(code: string): boolean {
  return /^\d{6}$/u.test(code.trim());
}

export function isPairingCodeInput(code: string): boolean {
  // Existing saved codes remain redeemable during upgrades. New codes are six digits.
  return /^[A-Za-z0-9_-]{6,32}$/u.test(code.trim()) || /^[\d\s-]+$/u.test(code) && /^(?:\d{6}|\d{8})$/u.test(code.replace(/[\s-]/gu, ''));
}
