import type {
  CreateMatchPayload,
  CreateMatchdayFixturePayload,
  CreateRosterPlayerInput,
  CreateRosterPlayerResult,
  CreateTournamentTeamInput,
  MatchContract,
  MatchMvpVotingContract,
  MatchPlayersRecentFormContract,
  MyPlayerProfileContract,
  PlayerContract,
  PlayerTeamContract,
  TeamContract,
  TournamentContract,
  TournamentSummaryContract,
  TournamentTeamContract,
  UpdateMatchPayload,
  UpdateTournamentTeamInput,
  UpdateUserProfileInput,
  UserProfile,
} from '@shared/contracts';
import type { CreateTournamentInput, UpdateTournamentInput } from '../types/app';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
const DEV_AUTH0_ID_STORAGE_KEY = 'fulbo-dev-auth0-id';
const DEV_AUTH_BYPASS_ENABLED = import.meta.env.VITE_DEV_AUTH_BYPASS === 'true';

let accessTokenProvider: (() => Promise<string | null>) | null = null;
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAtMs = 0;
let inFlightTokenRequest: Promise<string | null> | null = null;

interface SyncMeInput {
  email?: string;
  name?: string;
  nickname?: string;
  picture?: string;
}

export function setAccessTokenProvider(provider: (() => Promise<string | null>) | null): void {
  accessTokenProvider = provider;
  cachedAccessToken = null;
  cachedAccessTokenExpiresAtMs = 0;
  inFlightTokenRequest = null;
}

function getTokenExpirationMs(token: string): number {
  try {
    const [, payload] = token.split('.');
    if (!payload) {
      return 0;
    }

    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const parsed = JSON.parse(window.atob(padded)) as { exp?: number };
    return parsed.exp ? parsed.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

async function getAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessTokenExpiresAtMs - now > 30_000) {
    return cachedAccessToken;
  }

  if (!accessTokenProvider) {
    return null;
  }

  if (inFlightTokenRequest) {
    return inFlightTokenRequest;
  }

  inFlightTokenRequest = accessTokenProvider()
    .then((token) => {
      if (!token) {
        cachedAccessToken = null;
        cachedAccessTokenExpiresAtMs = 0;
        return null;
      }

      cachedAccessToken = token;
      cachedAccessTokenExpiresAtMs = getTokenExpirationMs(token);
      return token;
    })
    .catch(() => null)
    .finally(() => {
      inFlightTokenRequest = null;
    });

  return inFlightTokenRequest;
}

export function getDevAuth0Id(): string {
  return window.localStorage.getItem(DEV_AUTH0_ID_STORAGE_KEY) ?? 'auth0|me';
}

export function setDevAuth0Id(value: string): void {
  window.localStorage.setItem(DEV_AUTH0_ID_STORAGE_KEY, value);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init?.headers ?? {});

  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (DEV_AUTH_BYPASS_ENABLED) {
    headers.set('x-dev-auth0-id', getDevAuth0Id());
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const apiClient = {
  syncMe: (input?: SyncMeInput) =>
    request<UserProfile>('/users/me/sync', {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    }),
  getMe: () => request<UserProfile>('/users/me'),
  getMyPlayers: () => request<MyPlayerProfileContract[]>('/users/me/players'),
  updateMe: (input: UpdateUserProfileInput) =>
    request<UserProfile>('/users/me', { method: 'PATCH', body: JSON.stringify(input) }),
  getTournaments: () => request<TournamentContract[]>('/tournaments'),
  getTournament: (id: string) => request<TournamentContract>(`/tournaments/${id}`),
  getTournamentSummary: (id: string) => request<TournamentSummaryContract>(`/tournaments/${id}/summary`),
  createTournament: (input: CreateTournamentInput) =>
    request<TournamentContract>('/tournaments', { method: 'POST', body: JSON.stringify(input) }),
  joinTournamentByCode: (input: { code: string }) =>
    request<{ tournamentId: string; status: 'PENDING' }>('/tournaments/join', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  regenerateTournamentInviteCode: (tournamentId: string) =>
    request<{ code: string; expiresAt: string }>(`/tournaments/${tournamentId}/invite/regenerate`, {
      method: 'POST',
    }),
  getTournamentInviteMeta: (tournamentId: string) =>
    request<{ expiresAt: string | null }>(`/tournaments/${tournamentId}/invite`),
  getTournamentJoinRequests: (tournamentId: string) =>
    request<Array<{ id: string; userId: string; user: UserProfile; createdAt: string }>>(
      `/tournaments/${tournamentId}/join-requests`,
    ),
  linkJoinRequest: (tournamentId: string, requestId: string, input: { playerId: string }) =>
    request<{ success: true }>(`/tournaments/${tournamentId}/join-requests/${requestId}/link`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  removeJoinRequest: (tournamentId: string, requestId: string) =>
    request<{ success: true }>(`/tournaments/${tournamentId}/join-requests/${requestId}`, {
      method: 'DELETE',
    }),
  getMatches: (tournamentId: string) => request<MatchContract[]>(`/tournaments/${tournamentId}/matches`),
  createMatch: (tournamentId: string, input: CreateMatchPayload) =>
    request<MatchContract>(`/tournaments/${tournamentId}/matches`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  generateMatchdayFixture: (tournamentId: string, input: CreateMatchdayFixturePayload) =>
    request<MatchContract[]>(`/tournaments/${tournamentId}/matches/generate-matchday`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  upsertMatchLineup: (
    matchId: string,
    input: {
      teamAName?: string;
      teamBName?: string;
      teamAColor?: string;
      teamBColor?: string;
      teamATournamentTeamId?: string;
      teamBTournamentTeamId?: string;
      teamAGoals?: number;
      teamBGoals?: number;
      teamA: Array<{ playerId: string; goals: number }>;
      teamB: Array<{ playerId: string; goals: number }>;
    },
  ) =>
    request<{ success: true }>(`/matches/${matchId}/lineup`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateMatch: (matchId: string, input: UpdateMatchPayload) =>
    request<MatchContract>(`/matches/${matchId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removeMatch: (matchId: string) =>
    request<{ success: true }>(`/matches/${matchId}`, {
      method: 'DELETE',
    }),
  getTeamsByMatch: (matchId: string) => request<TeamContract[]>(`/matches/${matchId}/teams`),
  getTournamentTeams: (tournamentId: string) =>
    request<TournamentTeamContract[]>(`/tournaments/${tournamentId}/teams`),
  getTournamentTeamRoster: (teamId: string) =>
    request<PlayerContract[]>(`/tournament-teams/${teamId}/roster`),
  createTournamentTeamRosterPlayer: (teamId: string, input: CreateRosterPlayerInput) =>
    request<CreateRosterPlayerResult>(`/tournament-teams/${teamId}/roster`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateTournamentTeamRosterPlayer: (teamId: string, playerId: string, input: Partial<PlayerContract>) =>
    request<PlayerContract>(`/tournament-teams/${teamId}/roster/${playerId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  updateTournamentTeamRosterPlayerAdmin: (teamId: string, playerId: string, input: { isTeamAdmin: boolean }) =>
    request<PlayerContract>(`/tournament-teams/${teamId}/roster/${playerId}/team-admin`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removeTournamentTeamRosterPlayer: (teamId: string, playerId: string) =>
    request<{ success: true }>(`/tournament-teams/${teamId}/roster/${playerId}`, {
      method: 'DELETE',
    }),
  createTournamentTeam: (tournamentId: string, input: CreateTournamentTeamInput) =>
    request<TournamentTeamContract>(`/tournaments/${tournamentId}/teams`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateTournamentTeam: (teamId: string, input: UpdateTournamentTeamInput) =>
    request<TournamentTeamContract>(`/tournament-teams/${teamId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removeTournamentTeam: (teamId: string) =>
    request<{ success: true }>(`/tournament-teams/${teamId}`, {
      method: 'DELETE',
    }),
  getMatchPlayersRecentForm: (matchId: string) =>
    request<MatchPlayersRecentFormContract>(`/matches/${matchId}/player-last-five`),
  getMatchMvpVoting: (matchId: string) =>
    request<MatchMvpVotingContract>(`/matches/${matchId}/mvp`),
  voteMatchMvp: (matchId: string, input: { votedPlayerId: string | null }) =>
    request<MatchMvpVotingContract>(`/matches/${matchId}/mvp`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  createTeam: (
    matchId: string,
    input: { name: string; imageUrl?: string; result?: string; color?: string },
  ) =>
    request<TeamContract>(`/matches/${matchId}/teams`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateTeam: (
    teamId: string,
    input: { name?: string; imageUrl?: string; result?: string; color?: string },
  ) =>
    request<TeamContract>(`/teams/${teamId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removeTeam: (teamId: string) =>
    request<{ success: true }>(`/teams/${teamId}`, {
      method: 'DELETE',
    }),
  createPlayerTeam: (teamId: string, input: { playerId: string; goals: number; injury?: string }) =>
    request<PlayerTeamContract>(`/teams/${teamId}/players`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updatePlayerTeam: (id: string, input: { goals?: number; injury?: string }) =>
    request<PlayerTeamContract>(`/player-teams/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removePlayerTeam: (id: string) =>
    request<{ success: true }>(`/player-teams/${id}`, {
      method: 'DELETE',
    }),
  getPlayers: (tournamentId: string) => request<PlayerContract[]>(`/tournaments/${tournamentId}/players`),
  getCopySourcePlayers: (tournamentId: string) =>
    request<Array<Pick<PlayerContract, 'id' | 'name' | 'nickname'>>>(
      `/tournaments/${tournamentId}/copy-source-players`,
    ),
  getPlayer: (tournamentId: string, playerId: string) =>
    request<PlayerContract>(`/tournaments/${tournamentId}/players/${playerId}`),
  createGuestPlayer: (
    tournamentId: string,
    input: { name: string; nickname?: string },
  ) =>
    request<{ player: PlayerContract; claimCode: string }>(`/tournaments/${tournamentId}/players/guest`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  linkPlayerToUser: (tournamentId: string, playerId: string, input: { userId: string }) =>
    request<PlayerContract>(`/tournaments/${tournamentId}/players/${playerId}/link`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  claimPlayerByCode: (input: { claimCode: string }) =>
    request<PlayerContract>(`/players/claim`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  regeneratePlayerClaimCode: (tournamentId: string, playerId: string) =>
    request<{ claimCode: string; expiresAt: string }>(
      `/tournaments/${tournamentId}/players/${playerId}/claim-code/regenerate`,
      {
        method: 'POST',
      },
    ),
  getPlayerClaimCodeMeta: (tournamentId: string, playerId: string) =>
    request<{ expiresAt: string | null }>(
      `/tournaments/${tournamentId}/players/${playerId}/claim-code/meta`,
    ),
  updatePlayer: (tournamentId: string, playerId: string, input: Partial<PlayerContract>) =>
    request<PlayerContract>(`/tournaments/${tournamentId}/players/${playerId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  removePlayer: (tournamentId: string, playerId: string) =>
    request<{ success: true }>(`/tournaments/${tournamentId}/players/${playerId}`, {
      method: 'DELETE',
    }),
  updateTournament: (id: string, input: UpdateTournamentInput) =>
    request<TournamentContract>(`/tournaments/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteTournament: (id: string) => request<{ success: true }>(`/tournaments/${id}`, { method: 'DELETE' }),
};
