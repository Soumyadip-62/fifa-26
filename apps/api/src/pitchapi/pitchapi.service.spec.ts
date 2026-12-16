import {
  PitchApiService,
  normalizePitchTeamName,
  parseStatValue,
} from './pitchapi.service';
import type { PitchApiClient } from './pitchapi.client';

describe('PitchAPI stat parsing', () => {
  it('parses numeric formats without converting missing values to zero', () => {
    expect(parseStatValue('12', 'integer')).toEqual({
      value: 12,
      display: '12',
    });
    expect(parseStatValue('1.25', 'double')).toEqual({
      value: 1.25,
      display: '1.25',
    });
    expect(parseStatValue('8 61%', 'integerWithPercentage')).toEqual({
      value: 8,
      percentage: 61,
      display: '8 61%',
    });
    expect(parseStatValue('3.4', 'distance')).toEqual({
      value: 3.4,
      display: '3.4',
    });
    expect(parseStatValue('7', '')).toEqual({ value: 7, display: '7' });
    expect(parseStatValue(null, 'integer')).toEqual({
      value: null,
      display: '—',
    });
    expect(parseStatValue('n/a', 'integer')).toEqual({
      value: null,
      display: 'n/a',
    });
  });
});

describe('PitchAPI fixture matching names', () => {
  it('strips common club markers but keeps exact club identity', () => {
    expect(normalizePitchTeamName('Real Madrid CF')).toBe('realmadrid');
    expect(normalizePitchTeamName('Real Madrid')).toBe('realmadrid');
    expect(normalizePitchTeamName('CA Osasuna')).toBe('osasuna');
    expect(normalizePitchTeamName('Osasuna')).toBe('osasuna');
    expect(normalizePitchTeamName('Real Betis')).not.toBe('realmadrid');
  });
});

describe('PitchAPI player stat mapping', () => {
  it('maps array stat groups by inner key and handles missing groups', () => {
    const service = new PitchApiService({} as PitchApiClient);
    const mapPlayers = (
      service as unknown as {
        mapPlayers: (raw: unknown) => {
          players: {
            stats: Record<string, Record<string, { value: number | null }>>;
          }[];
        };
      }
    ).mapPlayers.bind(service);
    const result = mapPlayers([
      {
        player: { name: 'Player One' },
        team_id: 't_123456',
        stats: [
          {
            group: 'top_stats',
            stats: [
              { key: 'rating', type: 'double', value: 7.8 },
              { key: 'xG', type: 'double', value: 0.4 },
            ],
          },
          {
            group: 'attack',
            stats: [
              {
                key: 'accurate_passes',
                type: 'fractionWithPercentage',
                value: 12,
                total: 15,
              },
            ],
          },
        ],
      },
      { player: { name: 'Player Two' }, team_id: 't_123456', stats: [] },
    ]);
    expect(result.players[0].stats.top_stats.rating.value).toBe(7.8);
    expect(result.players[0].stats.top_stats.xg.value).toBe(0.4);
    expect(result.players[0].stats.attack.accurate_passes.value).toBe(12);
    expect(result.players[1].stats.top_stats).toBeUndefined();
  });

  it('reuses player image URLs for lineup names', () => {
    const service = new PitchApiService({} as PitchApiClient);
    const attachPlayerImages = (
      service as unknown as {
        attachPlayerImages: (lineups: unknown, players: unknown) => any;
      }
    ).attachPlayerImages.bind(service);
    const lineups = {
      available: true,
      home: {
        formation: '4-3-3',
        confirmed: true,
        starters: [{ name: 'José Example', imageUrl: undefined }],
        substitutes: [],
      },
      away: {
        formation: '4-4-2',
        confirmed: true,
        starters: [{ name: 'Away Player' }],
        substitutes: [],
      },
    };
    const players = {
      available: true,
      players: [
        {
          name: 'Jose Example',
          imageUrl: 'https://img.test/jose.png',
          teamId: 'home',
          stats: {},
        },
      ],
    };
    const result = attachPlayerImages(lineups, players);
    expect(result.home.starters[0].imageUrl).toBe('https://img.test/jose.png');
    expect(result.away.starters[0].imageUrl).toBeUndefined();
  });
});

describe('PitchAPI timeline mapping', () => {
  it('normalizes goals, stoppage time, and substitutions', () => {
    const service = new PitchApiService({} as PitchApiClient);
    const mapTimeline = (
      service as unknown as { mapTimeline: (raw: unknown) => any }
    ).mapTimeline.bind(service);
    const result = mapTimeline([
      {
        event_type: 'goal',
        minute: 45,
        minute_added: 2,
        is_penalty: true,
        player: { id: 'p1', name: 'Scorer', image_url: 'https://img.test/p1' },
        team_id: 'home',
        score_home: 1,
        score_away: 0,
      },
      {
        event_type: 'substitution',
        minute: 70,
        player: { name: 'Off Player' },
        sub_in_player: { name: 'On Player' },
      },
    ]);
    expect(result.events[0]).toMatchObject({
      type: 'goal',
      minute: "45+2'",
      detail: 'Penalty',
      playerImageUrl: 'https://img.test/p1',
    });
    expect(result.events[1]).toMatchObject({
      type: 'substitution',
      detail: 'Off: Off Player · On: On Player',
    });
  });
});
