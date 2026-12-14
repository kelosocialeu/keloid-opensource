export const KELO_ID_MINIMUM_AGE = 18;

export function parseIsoBirthDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return date;
}

export function isAtLeastAge(birthDate: string, minimumAge = KELO_ID_MINIMUM_AGE, now = new Date()): boolean {
  const birth = parseIsoBirthDate(birthDate);
  if (!birth) return false;
  const cutoff = new Date(Date.UTC(
    now.getUTCFullYear() - minimumAge,
    now.getUTCMonth(),
    now.getUTCDate(),
  ));
  return birth.getTime() <= cutoff.getTime();
}

export function maximumBirthDateForAge(minimumAge = KELO_ID_MINIMUM_AGE, now = new Date()): string {
  const cutoff = new Date(Date.UTC(
    now.getUTCFullYear() - minimumAge,
    now.getUTCMonth(),
    now.getUTCDate(),
  ));
  return cutoff.toISOString().slice(0, 10);
}
