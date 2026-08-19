// The seed data spells the same source many ways: "The Star" / "thestar",
// "malaysiakini " (trailing space), "twitter" / "TWITTER". We map every known
// variant to one canonical display name so filtering and grouping work.

const ALIASES: Record<string, string> = {
  'the star': 'The Star',
  thestar: 'The Star',
  'new straits times': 'New Straits Times',
  nst: 'New Straits Times',
  malaysiakini: 'Malaysiakini',
  twitter: 'Twitter',
  facebook: 'Facebook',
  instagram: 'Instagram',
};

export function normalizeSource(raw: string | null | undefined): string {
  const key = (raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (key === '') return 'Unknown';
  if (ALIASES[key]) return ALIASES[key];
  // Unknown source we haven't mapped: at least make it consistent (Title Case)
  // instead of trusting whatever casing/spacing arrived.
  return key.replace(/\b\w/g, (c) => c.toUpperCase());
}
