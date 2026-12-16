export type PitchUnavailable = { available: false; reason: string };
export type PitchValue = {
  value: number | null;
  percentage?: number;
  display: string;
};
export type PitchStatItem = {
  key: string;
  title: string;
  formatType: string;
  home: PitchValue;
  away: PitchValue;
};
export type PitchStats = {
  available: true;
  periods: {
    period: string;
    groups: { name: string; items: PitchStatItem[] }[];
  }[];
};
export type PitchLineupPlayer = {
  name: string;
  imageUrl?: string;
  shirtNumber: string;
  positionId: number;
  captain: boolean;
  x: number;
  y: number;
};
export type PitchLineupSide = {
  formation: string;
  confirmed: boolean;
  coach?: string;
  starters: PitchLineupPlayer[];
  substitutes: PitchLineupPlayer[];
};
export type PitchLineups = {
  available: true;
  home: PitchLineupSide;
  away: PitchLineupSide;
};
export type PitchPlayer = {
  name: string;
  imageUrl?: string;
  teamId: string;
  stats: Record<string, Record<string, PitchValue>>;
};
export type PitchPlayers = { available: true; players: PitchPlayer[] };
export type PitchTimelineEvent = {
  id: string;
  minute: string;
  type: 'goal' | 'yellow' | 'red' | 'substitution';
  teamId?: string;
  playerId?: string;
  playerName?: string;
  playerImageUrl?: string;
  label: string;
  detail?: string;
  score?: { home: number | null; away: number | null };
};
export type PitchTimeline = { available: true; events: PitchTimelineEvent[] };
export type PitchLive = {
  available: true;
  status: string;
  live: boolean;
  clock?: { display?: string; minute?: number };
  score?: { home: number | null; away: number | null };
  events: {
    type: string;
    event_type?: string;
    minute?: number;
    minute_added?: number;
    team_id?: string;
    player?: unknown;
    player_in?: unknown;
    player_out?: unknown;
    score_home?: number | null;
    score_away?: number | null;
    is_own_goal?: boolean;
    is_penalty?: boolean;
    label: string;
  }[];
  stats: {
    group: string;
    key: string;
    title: string;
    home: PitchValue;
    away: PitchValue;
  }[];
  fetchedAt?: string;
  stale?: boolean;
};
export type PitchSection<T> = T | PitchUnavailable;
export type PitchMatchDetail = {
  lineups: PitchSection<PitchLineups>;
  stats: PitchSection<PitchStats>;
  players: PitchSection<PitchPlayers>;
  timeline: PitchSection<PitchTimeline>;
  live: PitchSection<PitchLive>;
};
