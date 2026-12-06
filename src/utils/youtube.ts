const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts a canonical 11-character YouTube video ID from standard watch,
 * short youtu.be, embed, live, or shorts URLs (or raw 11-char video IDs).
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
    return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
  }

  const allowedHosts = new Set([
    'youtube.com',
    'm.youtube.com',
    'youtube-nocookie.com',
    'music.youtube.com'
  ]);
  if (!allowedHosts.has(host)) {
    return null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
    return vParam;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  for (const prefix of ['embed', 'shorts', 'live', 'v']) {
    if (segments[0] === prefix && segments[1] && YOUTUBE_ID_REGEX.test(segments[1])) {
      return segments[1];
    }
  }

  return null;
}

export function isValidYouTubeUrl(input: string): boolean {
  return extractYouTubeVideoId(input) !== null;
}
