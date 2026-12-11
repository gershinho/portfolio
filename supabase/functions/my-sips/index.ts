/**
 * my-sips — the owner's personal portfolio's read-only window into the owner's OWN sips.
 *
 * Reads rating_visits (one row per logged visit, including repeat visits to a
 * drink already rated) joined to the parent rating for drink/venue/moderation.
 * Scoped to exactly one account whose username is fixed server-side
 * (PORTFOLIO_USERNAME secret, default 'kjp'). The owner opted in to showing ALL
 * of their sips. Photos that moderation hid or removed are withheld (the sip
 * shows without its photo). No identity fields leave here.
 *
 * Deploy with verify_jwt OFF — it is a public GET endpoint by design:
 *   supabase functions deploy my-sips --no-verify-jwt --project-ref calzhhohetkgoiqfdvjb
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const SIP_PHOTOS_BUCKET = 'sip-photos';
const LIMIT = 12;
const SIGNED_URL_TTL_S = 3600;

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

type Rating = {
  custom_name: string | null;
  moderation_status: string | null;
  venue: { name: string } | null;
  menu_item: { display_name: string } | null;
};

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const cors = corsHeaders(origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });

  try {
    const supabase = createClient(
      requiredEnv('SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    );

    const username = Deno.env.get('PORTFOLIO_USERNAME') ?? 'kjp';
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return Response.json([], { headers: { ...cors, 'Cache-Control': 'public, max-age=60' } });

    const { data: rows, error } = await supabase
      .from('rating_visits')
      .select('photo_url, notes, created_at, rating:user_drink_ratings!inner(custom_name, moderation_status, venue:venues(name), menu_item:venue_menu_items(display_name))')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(LIMIT);
    if (error) throw error;

    const sips = (rows ?? []) as unknown as Array<{
      photo_url: string | null;
      notes: string | null;
      created_at: string;
      rating: Rating;
    }>;

    const showPhoto = (s: (typeof sips)[number]) =>
      !!s.photo_url && s.rating.moderation_status !== 'auto_hidden' && s.rating.moderation_status !== 'removed';
    const paths = sips.filter(showPhoto).map((s) => s.photo_url as string);

    let byPath = new Map<string, string>();
    if (paths.length) {
      const { data: signed, error: signError } = await supabase.storage
        .from(SIP_PHOTOS_BUCKET)
        .createSignedUrls(paths, SIGNED_URL_TTL_S);
      if (signError) throw signError;
      byPath = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path as string, s.signedUrl]));
    }

    const payload = sips.map((s) => ({
      drink: s.rating.custom_name ?? s.rating.menu_item?.display_name ?? 'Sip',
      venue: s.rating.venue?.name ?? '',
      notes: s.notes,
      photo: showPhoto(s) ? byPath.get(s.photo_url as string) ?? null : null,
      created_at: s.created_at,
    }));

    return Response.json(payload, {
      headers: { ...cors, 'Cache-Control': 'public, max-age=60' },
    });
  } catch (err) {
    console.error('[my-sips]', err);
    return Response.json({ error: 'sips unavailable' }, { status: 500, headers: cors });
  }
});
