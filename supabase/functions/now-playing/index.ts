/**
 * now-playing — public read-only window into the site owner's Spotify:
 * the track playing right now, or the most recently played one.
 *
 * Secrets (set once by scripts/spotify_connect.py, never in the page):
 *   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
 *
 * Deploy with verify_jwt OFF — it is a public GET endpoint by design:
 *   supabase functions deploy now-playing --no-verify-jwt --project-ref calzhhohetkgoiqfdvjb
 */

// Add the portfolio's real domain here once it is live.
const ALLOWED_ORIGINS = new Set([
  'http://localhost:8000',
  'http://127.0.0.1:8000',
  'https://portfolio-eosin-five-14.vercel.app',
  'https://krishna-patel.vercel.app',
]);

// Any deploy of this Vercel project (production alias or preview URL).
const VERCEL_ORIGIN = /^https:\/\/portfolio-[a-z0-9-]+\.vercel\.app$/;

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && (ALLOWED_ORIGINS.has(origin) || VERCEL_ORIGIN.test(origin));
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'http://localhost:8000',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required server secret: ${name}`);
  return value;
}

// Access tokens last an hour; reuse one across requests on a warm instance.
let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && Date.now() < cached.expiresAt - 60_000) return cached.token;
  const basic = btoa(`${requiredEnv('SPOTIFY_CLIENT_ID')}:${requiredEnv('SPOTIFY_CLIENT_SECRET')}`);
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: requiredEnv('SPOTIFY_REFRESH_TOKEN') }),
  });
  if (!res.ok) throw new Error(`Spotify token refresh failed: ${res.status}`);
  const json = await res.json();
  cached = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cached.token;
}

type SpotifyTrack = {
  name: string;
  artists: { name: string }[];
  album: { name: string; images: { url: string; width: number }[] };
  external_urls: { spotify: string };
  duration_ms: number;
};

function shape(track: SpotifyTrack) {
  const images = [...track.album.images].sort((a, b) => a.width - b.width);
  return {
    title: track.name,
    artist: track.artists.map((a) => a.name).join(', '),
    album: track.album.name,
    art: (images.find((i) => i.width >= 300) ?? images.at(-1))?.url ?? null,
    url: track.external_urls.spotify,
    duration_ms: track.duration_ms,
  };
}

// The owner's public Spotify profile link, looked up once per warm instance.
let profileUrl: string | null = null;
async function spotifyProfile(auth: Record<string, string>): Promise<string | null> {
  if (profileUrl) return profileUrl;
  const res = await fetch('https://api.spotify.com/v1/me', { headers: auth });
  if (!res.ok) return null;
  profileUrl = (await res.json()).external_urls?.spotify ?? null;
  return profileUrl;
}

// Top 3 tracks of roughly the last 4 weeks. Needs the user-top-read scope; with an
// older token that lacks it Spotify answers 403 and the card just omits the list.
async function topTracks(auth: Record<string, string>) {
  const res = await fetch('https://api.spotify.com/v1/me/top/tracks?time_range=short_term&limit=3', { headers: auth });
  if (!res.ok) return null;
  const items = ((await res.json()).items ?? []) as SpotifyTrack[];
  return items.map((t) => ({ title: t.name, artist: t.artists.map((a) => a.name).join(', '), url: t.external_urls.spotify }));
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
  const headers = { ...cors, 'Cache-Control': 'public, max-age=20' };

  try {
    const auth = { Authorization: `Bearer ${await accessToken()}` };
    const [profile, top] = await Promise.all([spotifyProfile(auth), topTracks(auth)]);

    const now = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers: auth });
    if (now.status === 200) {
      const json = await now.json();
      // Podcasts/ads come back without a track item; fall through to last played.
      if (json.item && json.currently_playing_type === 'track') {
        return Response.json(
          { playing: json.is_playing === true, progress_ms: json.progress_ms ?? 0, profile, top, ...shape(json.item) },
          { headers },
        );
      }
    } else if (now.status !== 204) {
      throw new Error(`currently-playing failed: ${now.status}`);
    }

    const recent = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=1', { headers: auth });
    if (!recent.ok) throw new Error(`recently-played failed: ${recent.status}`);
    const item = (await recent.json()).items?.[0];
    if (!item) return Response.json({ profile, top }, { headers });
    return Response.json({ playing: false, played_at: item.played_at, profile, top, ...shape(item.track) }, { headers });
  } catch (err) {
    console.error(err);
    return Response.json({ error: 'unavailable' }, { status: 502, headers: cors });
  }
});
