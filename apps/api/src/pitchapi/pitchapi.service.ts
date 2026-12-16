import { Injectable, Logger } from '@nestjs/common';
import { FootballReadCache } from '../football/football-cache';
import { PitchApiClient, PitchApiError } from './pitchapi.client';
import type {
  PitchLineups,
  PitchMatchDetail,
  PitchPlayers,
  PitchSection,
  PitchStats,
  PitchTimeline,
  PitchTimelineEvent,
  PitchValue,
} from './pitchapi.types';

type Obj = Record<string, any>;
const object = (x: unknown): Obj =>
  x && typeof x === 'object' ? (x as Obj) : {};
const list = (x: unknown): Obj[] => (Array.isArray(x) ? x.map(object) : []);
const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
// Strip only common legal/team-name markers, then require an exact match.
// This handles provider variations such as "Real Madrid CF" / "Real Madrid"
// and "CA Osasuna" / "Osasuna" without fuzzy matching.
export const normalizePitchTeamName = (name: string) => {
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (['ca', 'cd', 'cf', 'fc', 'afc', 'sc', 'sad'].includes(words[0]))
    words.shift();
  while (
    ['ca', 'cd', 'cf', 'fc', 'afc', 'sc', 'sad'].includes(words.at(-1) ?? '')
  )
    words.pop();
  return words.join('');
};
const errorReason = (error: unknown) => {
  if (!(error instanceof PitchApiError))
    return 'PitchAPI is temporarily unavailable.';
  switch (error.code) {
    case 'NETWORK_ERROR':
      return 'PitchAPI could not be reached from the backend.';
    case 'UNAUTHORIZED':
      return 'PitchAPI rejected the backend API key.';
    case 'PLAN_UPGRADE_REQUIRED':
      return 'PitchAPI does not cover this season on the current plan.';
    case 'DAILY_QUOTA_EXCEEDED':
    case 'RATE_LIMIT_EXCEEDED':
      return 'PitchAPI request limit reached; cached data will be used when available.';
    case 'PITCHAPI_UNAVAILABLE':
      return 'PitchAPI is disabled or not configured on the backend.';
    default:
      return `PitchAPI unavailable (${error.code}).`;
  }
};
const aliases: Record<string, string[]> = {
  'premier-league': ['premierleague'],
  'la-liga': ['laliga', 'laligasantander'],
  bundesliga: ['bundesliga'],
  ucl: ['uefachampionsleague', 'championsleague'],
};
const countries: Record<string, string[]> = {
  'premier-league': ['england', 'gb-eng', 'eng', 'gb', 'en'],
  'la-liga': ['spain', 'es', 'esp'],
  bundesliga: ['germany', 'de', 'deu', 'ger'],
  ucl: ['europe', 'uefa', 'eu', 'int'],
};
const cache = new FootballReadCache(512);

export function parseStatValue(raw: unknown, format: string): PitchValue {
  const display =
    typeof raw === 'string' ? raw : raw == null ? '—' : String(raw);
  const text = display.trim();
  if (!text) return { value: null, display };
  if (format === 'integerWithPercentage') {
    const m = text.match(/^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*%?$/);
    return m
      ? { value: Number(m[1]), percentage: Number(m[2]), display }
      : { value: null, display };
  }
  const n = Number(text.replace(/,/g, ''));
  return Number.isFinite(n) ? { value: n, display } : { value: null, display };
}

@Injectable()
export class PitchApiService {
  private readonly logger = new Logger(PitchApiService.name);
  constructor(private readonly client: PitchApiClient) {}

  async detail(match: {
    id: string;
    competitionId: string;
    kickoff: string;
    homeTeamName: string;
    awayTeamName: string;
    status: string;
  }): Promise<PitchMatchDetail> {
    const unavailable = (reason: string) => ({
      available: false as const,
      reason,
    });
    if (!this.client.enabled)
      return {
        lineups: unavailable('PitchAPI is not configured.'),
        stats: unavailable('PitchAPI is not configured.'),
        players: unavailable('PitchAPI is not configured.'),
        timeline: unavailable('PitchAPI is not configured.'),
        live: unavailable('PitchAPI is not configured.'),
      };
    let mapping: { id: string | null; reason: string };
    try {
      mapping = await this.resolve(match);
    } catch (error) {
      this.log(error, 'mapping');
      const reason = errorReason(error);
      return {
        lineups: unavailable(reason),
        stats: unavailable(reason),
        players: unavailable(reason),
        timeline: unavailable(reason),
        live: unavailable(reason),
      };
    }
    const pitchId = mapping.id;
    if (!pitchId)
      return {
        lineups: unavailable(mapping.reason),
        stats: unavailable(mapping.reason),
        players: unavailable(mapping.reason),
        timeline: unavailable(mapping.reason),
        live: unavailable(mapping.reason),
      };
    const [lineups, stats, players, timeline, live] = await Promise.all([
      this.section(
        `lineups:${pitchId}`,
        match,
        `/v1/matches/${pitchId}/lineups`,
        (x) => this.mapLineups(x),
      ),
      this.section(
        `stats:${pitchId}`,
        match,
        `/v1/matches/${pitchId}/stats`,
        (x) => this.mapStats(x),
      ),
      this.section(
        `players:${pitchId}`,
        match,
        `/v1/matches/${pitchId}/players`,
        (x) => this.mapPlayers(x),
      ),
      match.status === 'live'
        ? Promise.resolve(
            unavailable('Live timeline is served by the live snapshot.'),
          )
        : this.section(
            `events:${pitchId}`,
            match,
            `/v1/matches/${pitchId}/events`,
            (x) => this.mapTimeline(x.events),
          ),
      match.status === 'live'
        ? this.section(
            `live:${pitchId}`,
            match,
            `/v1/matches/${pitchId}/live`,
            (x) => ({
              available: true as const,
              status: String(x.status ?? ''),
              live: Boolean(x.live),
              clock: x.clock,
              score: { home: x.score_home ?? null, away: x.score_away ?? null },
              events: list(x.events).map((e) => ({
                type: String(e.type ?? ''),
                event_type: String(e.type ?? ''),
                minute: Number(e.minute) || undefined,
                minute_added: Number(e.minute_added ?? e.clock?.added) || 0,
                team_id: typeof e.team_id === 'string' ? e.team_id : undefined,
                player: e.player,
                player_in: e.player_in,
                player_out: e.player_out,
                score_home: e.score_home ?? null,
                score_away: e.score_away ?? null,
                is_own_goal: Boolean(e.is_own_goal),
                is_penalty: Boolean(e.is_penalty),
                label: String(e.player?.name ?? e.detail ?? e.type ?? 'Event'),
              })),
              stats: list(x.stats).map((s) => ({
                group: String(s.group ?? 'Other'),
                key: String(s.key ?? s.title ?? 'unknown'),
                title: String(s.title ?? s.key ?? 'Unknown stat'),
                home: parseStatValue(s.home, String(s.format_type ?? '')),
                away: parseStatValue(s.away, String(s.format_type ?? '')),
              })),
              fetchedAt: x.fetched_at,
              stale: Boolean(x.stale),
            }),
          )
        : Promise.resolve(
            unavailable('Live data is available during the match.'),
          ),
    ]);
    const resolvedTimeline =
      match.status === 'live' && live.available
        ? this.mapTimeline(live.events)
        : timeline;
    return {
      lineups:
        lineups.available && players.available
          ? this.attachPlayerImages(lineups, players)
          : lineups,
      stats,
      players,
      timeline: resolvedTimeline,
      live,
    };
  }

  private mapTimeline(raw: unknown): PitchTimeline {
    return {
      available: true,
      events: list(raw).map((event, index) =>
        this.mapTimelineEvent(event, index),
      ),
    };
  }

  private mapTimelineEvent(event: Obj, index: number): PitchTimelineEvent {
    const type = String(event.event_type ?? event.type ?? '').toLowerCase();
    const player = object(event.player);
    const incoming = object(event.sub_in_player ?? event.player_in);
    const outgoing = object(event.player_out);
    const normalizedType: PitchTimelineEvent['type'] =
      type === 'goal' || type === 'own_goal' || type === 'penalty'
        ? 'goal'
        : type === 'second_yellow' || type.includes('red')
          ? 'red'
          : type.includes('yellow')
            ? 'yellow'
            : 'substitution';
    const minute = Number(event.minute ?? event.clock?.minute ?? 0);
    const added = Number(event.minute_added ?? event.clock?.added ?? 0);
    const minuteText = `${Number.isFinite(minute) ? minute : 0}${added > 0 ? `+${added}` : ''}'`;
    const name = String(player.name ?? outgoing.name ?? '');
    const incomingName = String(incoming.name ?? '');
    const detail =
      normalizedType === 'substitution'
        ? [name && `Off: ${name}`, incomingName && `On: ${incomingName}`]
            .filter(Boolean)
            .join(' · ') || undefined
        : [
            event.is_own_goal || type === 'own_goal' ? 'Own goal' : '',
            event.is_penalty || type === 'penalty' ? 'Penalty' : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined;
    return {
      id: String(event.id ?? `${minuteText}-${index}`),
      minute: minuteText,
      type: normalizedType,
      teamId: typeof event.team_id === 'string' ? event.team_id : undefined,
      playerId: typeof player.id === 'string' ? player.id : undefined,
      playerName: name || undefined,
      playerImageUrl:
        typeof player.image_url === 'string' ? player.image_url : undefined,
      label:
        normalizedType === 'substitution'
          ? incomingName || name || 'Substitution'
          : name || (normalizedType === 'goal' ? 'Goal' : 'Card'),
      detail,
      score: {
        home: Number.isFinite(Number(event.score_home))
          ? Number(event.score_home)
          : null,
        away: Number.isFinite(Number(event.score_away))
          ? Number(event.score_away)
          : null,
      },
    };
  }

  private attachPlayerImages(
    lineups: PitchLineups,
    players: PitchPlayers,
  ): PitchLineups {
    const imageByName = new Map(
      players.players
        .filter((player) => player.imageUrl)
        .map((player) => [
          this.normalizePlayerName(player.name),
          player.imageUrl as string,
        ]),
    );
    const enrich = (side: PitchLineups['home']) => ({
      ...side,
      starters: side.starters.map((player) => ({
        ...player,
        imageUrl:
          player.imageUrl ??
          imageByName.get(this.normalizePlayerName(player.name)),
      })),
      substitutes: side.substitutes.map((player) => ({
        ...player,
        imageUrl:
          player.imageUrl ??
          imageByName.get(this.normalizePlayerName(player.name)),
      })),
    });
    return {
      ...lineups,
      home: enrich(lineups.home),
      away: enrich(lineups.away),
    };
  }

  private normalizePlayerName(name: string) {
    return name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  private async resolve(match: {
    id: string;
    competitionId: string;
    kickoff: string;
    homeTeamName: string;
    awayTeamName: string;
  }): Promise<{ id: string | null; reason: string }> {
    const manual = process.env.PITCHAPI_MATCH_OVERRIDES;
    if (manual) {
      try {
        const map = JSON.parse(manual) as Record<string, string>;
        if (/^m_[0-9A-Za-z]{6}$/.test(map[match.id] ?? ''))
          return { id: map[match.id], reason: '' };
      } catch {
        this.logger.warn('PITCHAPI_MATCH_OVERRIDES is invalid JSON');
      }
    }
    const catalogue = await cache.get('pitch:leagues', 86_400_000, async () =>
      list((await this.client.get<Obj>('/v1/leagues')).leagues),
    );
    const names = new Set(aliases[match.competitionId] ?? []),
      regions = new Set(countries[match.competitionId] ?? []);
    const leagues = catalogue.filter(
      (l) =>
        names.has(slug(String(l.name ?? ''))) &&
        regions.has(slug(String(l.country_code ?? ''))) &&
        /^l_[0-9A-Za-z]{6}$/.test(String(l.id ?? '')),
    );
    if (leagues.length === 0)
      return {
        id: null,
        reason: `No PitchAPI league matched ${match.competitionId} by name and country code.`,
      };
    if (leagues.length > 1)
      return {
        id: null,
        reason: `Multiple PitchAPI leagues matched ${match.competitionId}; left unmapped.`,
      };
    const league = leagues[0],
      seasons = list(league.seasons)
        .map((s) => String(s.name ?? s.season ?? s))
        .filter(Boolean);
    const kickoffDate = new Date(match.kickoff);
    const kickoffYear = kickoffDate.getUTCFullYear();
    const seasonStartYear =
      kickoffDate.getUTCMonth() >= 6 ? kickoffYear : kickoffYear - 1;
    const expectedSeason = `${seasonStartYear}/${seasonStartYear + 1}`;
    const season = seasons.includes(expectedSeason)
      ? expectedSeason
      : seasons.at(-1);
    const safeSeason =
      season && /^\d{4}(?:\/\d{4})?$/.test(season) ? season : undefined;
    // Keep the documented YYYY/YYYY form literal in the query string.
    const path = `/v1/leagues/${encodeURIComponent(String(league.id))}/matches?status=all${safeSeason ? `&season=${safeSeason}` : ''}`;
    let fixtures: Obj[];
    try {
      fixtures = await cache.get(
        `pitch:fixtures:${league.id}:${season ?? 'current'}`,
        10 * 60_000,
        async () => list((await this.client.get<Obj>(path)).matches),
      );
    } catch (error) {
      // Date lookup avoids season-parameter incompatibilities while keeping
      // the exact team/time matching rule and opaque PitchAPI IDs.
      if (error instanceof PitchApiError && error.code === 'INVALID_PARAMETER')
        return this.resolveByDate(match);
      throw error;
    }
    const kickoff = Date.parse(match.kickoff),
      home = normalizePitchTeamName(match.homeTeamName),
      away = normalizePitchTeamName(match.awayTeamName);
    const matching = fixtures.filter(
      (f) =>
        normalizePitchTeamName(
          String(object(f.home_team).name ?? f.home_team_name ?? ''),
        ) === home &&
        normalizePitchTeamName(
          String(object(f.away_team).name ?? f.away_team_name ?? ''),
        ) === away &&
        Math.abs(Date.parse(String(f.time_utc)) - kickoff) <= 5 * 60_000,
    );
    if (matching.length !== 1)
      return {
        id: null,
        reason:
          matching.length === 0
            ? 'No PitchAPI fixture matched both teams and kickoff time.'
            : 'Multiple PitchAPI fixtures matched; left unmapped.',
      };
    return typeof matching[0].id === 'string' &&
      /^m_[0-9A-Za-z]{6}$/.test(matching[0].id)
      ? { id: matching[0].id, reason: '' }
      : { id: null, reason: 'PitchAPI fixture had no valid match ID.' };
  }

  private async resolveByDate(match: {
    competitionId: string;
    kickoff: string;
    homeTeamName: string;
    awayTeamName: string;
  }): Promise<{ id: string | null; reason: string }> {
    const utcDate = new Date(match.kickoff).toISOString().slice(0, 10);
    const day = await cache.get(
      `pitch:date:${utcDate}`,
      10 * 60_000,
      async () =>
        list(
          (await this.client.get<Obj>(`/v1/date/${utcDate}?status=all`))
            .matches,
        ),
    );
    const competitionNames = new Set(aliases[match.competitionId] ?? []);
    const kickoff = Date.parse(match.kickoff);
    const home = normalizePitchTeamName(match.homeTeamName);
    const away = normalizePitchTeamName(match.awayTeamName);
    const matching = day.filter(
      (fixture) =>
        competitionNames.has(slug(String(object(fixture.league).name ?? ''))) &&
        normalizePitchTeamName(String(object(fixture.home_team).name ?? '')) ===
          home &&
        normalizePitchTeamName(String(object(fixture.away_team).name ?? '')) ===
          away &&
        Math.abs(Date.parse(String(fixture.time_utc)) - kickoff) <= 5 * 60_000,
    );
    if (matching.length !== 1)
      return {
        id: null,
        reason:
          matching.length === 0
            ? 'No PitchAPI fixture matched both teams and kickoff time on this UTC date.'
            : 'Multiple PitchAPI fixtures matched; left unmapped.',
      };
    return typeof matching[0].id === 'string' &&
      /^m_[0-9A-Za-z]{6}$/.test(matching[0].id)
      ? { id: matching[0].id, reason: '' }
      : { id: null, reason: 'PitchAPI date fixture had no valid match ID.' };
  }

  private section<T>(
    key: string,
    match: { status: string },
    path: string,
    map: (data: Obj) => T,
  ): Promise<PitchSection<T>> {
    const ttl =
      match.status === 'finished'
        ? 365 * 86_400_000
        : key.startsWith('live:')
          ? 10_000
          : 5 * 60_000;
    return cache
      .get(key, ttl, async () => map(await this.client.get<Obj>(path)))
      .catch((e) => {
        this.log(e, path);
        return { available: false as const, reason: errorReason(e) };
      });
  }
  private mapLineups(x: Obj): PitchLineups {
    const side = (raw: Obj) => ({
      formation: String(raw.formation ?? ''),
      confirmed: Boolean(raw.confirmed),
      coach: raw.coach?.name,
      starters: list(raw.starters).map((p) => ({
        name: String(p.name ?? ''),
        imageUrl: typeof p.image_url === 'string' ? p.image_url : undefined,
        shirtNumber: String(p.shirt_number ?? ''),
        positionId: Number(p.position_id ?? -1),
        captain: Boolean(p.is_captain),
        x: Number(p.pitch_x ?? 0),
        y: Number(p.pitch_y ?? 0),
      })),
      substitutes: list(raw.subs).map((p) => ({
        name: String(p.name ?? ''),
        imageUrl: typeof p.image_url === 'string' ? p.image_url : undefined,
        shirtNumber: String(p.shirt_number ?? ''),
        positionId: Number(p.position_id ?? -1),
        captain: Boolean(p.is_captain),
        x: 0,
        y: 0,
      })),
    });
    return {
      available: true,
      home: side(object(x.home)),
      away: side(object(x.away)),
    };
  }
  private mapStats(x: Obj): PitchStats {
    const priority = [
      'possession',
      'shots',
      'shots_on_target',
      'corners',
      'fouls',
      'passes',
      'expected_goals',
    ];
    const periods = list(x.periods).map((p) => ({
      period: String(p.period ?? ''),
      groups: list(p.groups)
        .map((g) => ({
          name: String(g.group_name ?? 'Other'),
          items: list(g.items).map((i) => ({
            key: String(i.key ?? i.title ?? 'unknown'),
            title: String(i.title ?? i.key ?? 'Unknown stat'),
            formatType: String(i.format_type ?? ''),
            home: parseStatValue(i.home, String(i.format_type ?? '')),
            away: parseStatValue(i.away, String(i.format_type ?? '')),
          })),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((g) => ({
          ...g,
          items: g.items.sort(
            (a, b) =>
              (priority.indexOf(a.key) < 0 ? 999 : priority.indexOf(a.key)) -
              (priority.indexOf(b.key) < 0 ? 999 : priority.indexOf(b.key)),
          ),
        })),
    }));
    return { available: true, periods };
  }
  private mapPlayers(raw: Obj): PitchPlayers {
    const lines = Array.isArray(raw) ? raw : list(raw.players);
    const readValue = (stat: Obj): PitchValue => {
      const kind = String(stat.type ?? '');
      if (kind === 'boolean') return { value: null, display: '—' };
      const parsed = parseStatValue(stat.value, kind);
      if (
        kind === 'fractionWithPercentage' ||
        kind === 'distanceWithPercentage'
      ) {
        const total = Number(stat.total);
        return {
          value: parsed.value,
          percentage:
            Number.isFinite(total) && total !== 0 && parsed.value !== null
              ? (parsed.value / total) * 100
              : undefined,
          display:
            parsed.value === null
              ? parsed.display
              : `${parsed.value}/${Number.isFinite(total) ? total : '—'}`,
        };
      }
      return parsed;
    };
    return {
      available: true,
      players: lines.map((p) => {
        const groups: Record<string, Record<string, PitchValue>> = {};
        const statGroups = Array.isArray(p.stats)
          ? p.stats.map(
              (group: unknown) =>
                [
                  String(
                    object(group).group ??
                      object(group).group_name ??
                      object(group).name ??
                      '',
                  ),
                  object(group),
                ] as const,
            )
          : Object.entries(object(p.stats)).map(
              ([name, value]) => [name, object(value)] as const,
            );
        for (const [fallbackName, group] of statGroups) {
          const groupName = String(
            group.group ?? group.group_name ?? group.name ?? fallbackName,
          );
          const rawValues = group.stats ?? group.items ?? group.values;
          const entries = Array.isArray(rawValues)
            ? rawValues.map(object)
            : rawValues && typeof rawValues === 'object'
              ? Object.values(object(rawValues)).map(object)
              : [];
          groups[groupName] = Object.fromEntries(
            entries
              .map((stat: Obj) => [
                String(stat.key ?? '').toLowerCase(),
                readValue(stat),
              ])
              .filter(([key]) => Boolean(key)),
          );
        }
        return {
          name: String(object(p.player).name ?? p.name ?? ''),
          imageUrl:
            typeof object(p.player).image_url === 'string'
              ? object(p.player).image_url
              : typeof p.image_url === 'string'
                ? p.image_url
                : undefined,
          teamId: String(p.team_id ?? ''),
          stats: groups,
        };
      }),
    };
  }
  private log(error: unknown, endpoint: string) {
    this.logger.warn(
      `PitchAPI ${endpoint} unavailable: ${error instanceof PitchApiError ? error.code : 'request_failed'}`,
    );
  }
}
