// content fields contain raw HTML (<p>, <div class="article">), HTML entities
// (&nbsp;, &quot;) and even an injected <script>alert(1)</script>. We store
// plain text: safer to serve, and cleaner to search/index.

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

export function cleanContent(raw: string | null | undefined): string {
  if (!raw) return '';
  let text = raw;

  // Remove <script>/<style> blocks INCLUDING their contents (so "alert(1)"
  // does not survive as text).
  text = text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Strip any remaining tags.
  text = text.replace(/<[^>]+>/g, ' ');

  // Decode the handful of entities that actually appear in the data.
  for (const [entity, char] of Object.entries(ENTITIES)) {
    text = text.split(entity).join(char);
  }

  // Collapse whitespace introduced by tag removal.
  return text.replace(/\s+/g, ' ').trim();
}
