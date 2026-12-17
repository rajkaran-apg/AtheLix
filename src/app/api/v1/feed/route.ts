import { NextResponse } from 'next/server';
import {
  createSignedAttachmentMap,
  normalizeAttachments,
  resolvePostAttachments,
} from '@/lib/attachments';
import { createClient } from '@/lib/supabase/server';

type FeedItem = {
  id: string;
  kind: 'post' | 'event' | 'player' | 'member_post';
  occurredAt: string;
  organization: unknown;
  content: Record<string, unknown>;
};

export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: 'service_unconfigured' }, { status: 503 });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 20));
  const cursor = parseCursor(url.searchParams.get('cursor'));
  if (url.searchParams.has('cursor') && !cursor) {
    return NextResponse.json({ error: 'invalid_cursor' }, { status: 400 });
  }

  // Fast 1-round-trip RPC path when migration 0004 is present
  const bundleRes = await supabase.rpc('get_home_feed_bundle', {
    cursor_at: cursor?.at ?? null,
    cursor_id: cursor?.id ?? null,
    page_limit: limit,
  });

  if (!bundleRes.error && bundleRes.data) {
    const rawItems = (
      (bundleRes.data as { feed_items?: Record<string, unknown>[] | null }).feed_items ?? []
    );
    const pageRaw = rawItems.slice(0, limit);
    const signedMap = await createSignedAttachmentMap(
      supabase,
      pageRaw.flatMap((entry) => normalizeAttachments(entry.attachments).map((att) => att.path)),
    );

    const page: FeedItem[] = pageRaw.map((entry) => {
      const kind = entry.kind as FeedItem['kind'];
      const occurredAt = String(entry.time);
      const id = String(entry.id);
      const prof = entry.profile as { display_name?: string | null; discipline?: string | null; role?: string | null } | null;

      if (kind === 'post') {
        return {
          id,
          kind,
          occurredAt,
          organization: entry.organizations,
          content: {
            body: entry.body,
            attachments: resolvePostAttachments(entry.attachments, signedMap),
          },
        };
      }
      if (kind === 'event') {
        return {
          id,
          kind,
          occurredAt,
          organization: entry.organizations,
          content: {
            title: entry.title,
            description: entry.description,
            startsAt: entry.starts_at,
            endsAt: entry.ends_at,
            timeZone: entry.time_zone,
            location: entry.location,
            status: entry.status,
          },
        };
      }
      if (kind === 'player') {
        return {
          id,
          kind,
          occurredAt,
          organization: entry.organizations,
          content: {
            playerName: prof?.display_name || 'AtheLix member',
            discipline: prof?.discipline ?? null,
            role: prof?.role ?? null,
            message: entry.message,
          },
        };
      }
      return {
        id,
        kind: 'member_post',
        occurredAt,
        organization: null,
        content: {
          authorId: entry.author_id,
          authorName: prof?.display_name || 'AtheLix member',
          discipline: prof?.discipline ?? null,
          role: prof?.role ?? null,
          audience: entry.audience,
          body: entry.body,
          attachments: resolvePostAttachments(entry.attachments, signedMap),
        },
      };
    });

    const last = page.at(-1);
    const nextCursor = rawItems.length > limit && last ? encodeCursor(last.occurredAt, last.id) : null;
    return NextResponse.json({ data: page, nextCursor });
  }

  const [{ data: follows, error: followError }, { data: connections }] = await Promise.all([
    supabase.from('organization_follows').select('organization_id').eq('member_id', user.id),
    supabase
      .from('member_connections')
      .select('requester_id,recipient_id')
      .or(`requester_id.eq.${user.id},recipient_id.eq.${user.id}`)
      .eq('status', 'accepted'),
  ]);

  if (followError) return NextResponse.json({ error: 'query_failed' }, { status: 500 });

  const orgIds = (follows || []).map((row) => row.organization_id);
  const connectedIds = [
    ...new Set(
      (connections || []).map((c) => (c.requester_id === user.id ? c.recipient_id : c.requester_id)),
    ),
  ];

  // Query organization feed streams when following organizations
  let posts: unknown[] = [];
  let events: unknown[] = [];
  let players: unknown[] = [];

  if (orgIds.length > 0) {
    let postsQuery = supabase
      .from('posts')
      .select('id,body,created_at,organizations(id,name,sport_or_game,organization_type,claim_status)')
      .in('organization_id', orgIds)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    let eventsQuery = supabase
      .from('events')
      .select('id,title,description,starts_at,ends_at,time_zone,location,status,updated_at,organizations(id,name,sport_or_game,organization_type,claim_status)')
      .in('organization_id', orgIds)
      .in('status', ['published', 'rescheduled', 'cancelled'])
      .gte('ends_at', new Date().toISOString())
      .order('updated_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    let playersQuery = supabase
      .from('player_announcements')
      .select('id,player_id,message,created_at,organizations(id,name,sport_or_game,organization_type,claim_status)')
      .in('organization_id', orgIds)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (cursor) {
      postsQuery = postsQuery.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
      eventsQuery = eventsQuery.or(`updated_at.lt.${cursor.at},and(updated_at.eq.${cursor.at},id.lt.${cursor.id})`);
      playersQuery = playersQuery.or(`created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`);
    }

    const [postsRes, eventsRes, playersRes] = await Promise.all([postsQuery, eventsQuery, playersQuery]);
    if (postsRes.error || eventsRes.error || playersRes.error) {
      return NextResponse.json({ error: 'query_failed' }, { status: 500 });
    }
    posts = postsRes.data || [];
    events = eventsRes.data || [];
    players = playersRes.data || [];
  }

  // Query eligible member posts (own + accepted connections' shared posts, enforced by RLS too)
  let memberPosts: unknown[] = [];
  const memberAuthors = [...new Set([user.id, ...connectedIds])];
  if (memberAuthors.length > 0) {
    let memberPostsQuery = supabase
      .from('member_posts')
      .select('id,author_id,body,audience,created_at')
      .in('author_id', memberAuthors)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (cursor) {
      memberPostsQuery = memberPostsQuery.or(
        `created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`,
      );
    }

    const mpRes = await memberPostsQuery;
    if (!mpRes.error && mpRes.data) {
      memberPosts = mpRes.data;
    }
  }

  const profileIdsNeeded = [
    ...new Set([
      ...(players as { player_id: string }[]).map((p) => p.player_id),
      ...(memberPosts as { author_id: string }[]).map((mp) => mp.author_id),
    ]),
  ];

  const { data: profiles } = profileIdsNeeded.length
    ? await supabase.from('profiles').select('id,display_name,discipline,role').in('id', profileIdsNeeded)
    : { data: [] };

  const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));

  const items: FeedItem[] = [
    ...(posts as { id: string; body: string; created_at: string; organizations: unknown }[]).map((post) => ({
      id: post.id,
      kind: 'post' as const,
      occurredAt: post.created_at,
      organization: post.organizations,
      content: { body: post.body },
    })),
    ...(events as {
      id: string;
      title: string;
      description: string | null;
      starts_at: string;
      ends_at: string;
      time_zone: string;
      location: string | null;
      status: string;
      updated_at: string;
      organizations: unknown;
    }[]).map((event) => ({
      id: event.id,
      kind: 'event' as const,
      occurredAt: event.updated_at,
      organization: event.organizations,
      content: {
        title: event.title,
        description: event.description,
        startsAt: event.starts_at,
        endsAt: event.ends_at,
        timeZone: event.time_zone,
        location: event.location,
        status: event.status,
      },
    })),
    ...(players as { id: string; player_id: string; message: string | null; created_at: string; organizations: unknown }[]).map(
      (entry) => {
        const profile = profileById.get(entry.player_id);
        return {
          id: entry.id,
          kind: 'player' as const,
          occurredAt: entry.created_at,
          organization: entry.organizations,
          content: {
            playerName: profile?.display_name || 'AtheLix member',
            discipline: profile?.discipline,
            role: profile?.role,
            message: entry.message,
          },
        };
      },
    ),
    ...(memberPosts as { id: string; author_id: string; body: string; audience: string; created_at: string }[]).map(
      (mp) => {
        const author = profileById.get(mp.author_id);
        return {
          id: mp.id,
          kind: 'member_post' as const,
          occurredAt: mp.created_at,
          organization: null,
          content: {
            authorId: mp.author_id,
            authorName: author?.display_name || 'AtheLix member',
            discipline: author?.discipline,
            role: author?.role,
            audience: mp.audience,
            body: mp.body,
          },
        };
      },
    ),
  ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.id.localeCompare(a.id));

  const page = items.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = items.length > limit && last ? encodeCursor(last.occurredAt, last.id) : null;
  return NextResponse.json({ data: page, nextCursor });
}

function encodeCursor(at: string, id: string) {
  return Buffer.from(JSON.stringify({ at, id })).toString('base64url');
}

function parseCursor(value: string | null): { at: string; id: string } | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const { at, id } = parsed as Record<string, unknown>;
    if (
      typeof at !== 'string' ||
      !Number.isFinite(Date.parse(at)) ||
      typeof id !== 'string' ||
      !/^[0-9a-f-]{36}$/i.test(id)
    ) {
      return null;
    }
    return { at: new Date(at).toISOString(), id };
  } catch {
    return null;
  }
}
