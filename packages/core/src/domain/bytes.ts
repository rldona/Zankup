/** A size as people read it: megabytes, or gigabytes from one up, with at most one decimal. */
export function formatBytes(bytes: number, locale: string): string {
  const mb = bytes / 1024 / 1024;
  const [value, unit] = mb >= 1024 ? [mb / 1024, 'GB'] : [mb, 'MB'];
  return `${value.toLocaleString(locale, { maximumFractionDigits: 1 })} ${unit}`;
}
