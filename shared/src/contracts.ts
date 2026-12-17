import {
  DisplayPreference,
  MatchStatus,
  PlayerRole,
  PlayerVelocidad,
  PlayerPosicion,
  TeamResult,
  TournamentFormat,
  TournamentType,
  TournamentVisibility,
} from './enums';

export interface UserProfile {
  id: string;
  auth0Id: string;
  email: string;
  name: string;
  nickname: string | null;
  imageUrl: string | null;
  favoriteTeamSlug: string | null;
  displayPreference: DisplayPreference;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateUserProfileInput {
  name?: string;
  nickname?: string | null;
  imageUrl?: string | null;
  favoriteTeamSlug?: string | null;
  displayPreference?: DisplayPreference;
}

export interface MyPlayerProfileContract {
  playerId: string;
  tournamentId: string;
  tournamentName: string;
  name: string;
  nickname: string | null;
  imageUrl: string | null;
  favoriteTeamSlug: string | null;
  displayPreference: DisplayPreference;
  updatedAt: string;
}

export interface PlayerContract {
  id: string;
  userId: string | null;
  tournamentId: string;
  name: string;
  nickname: string | null;
  imageUrl: string | null;
  favoriteTeamSlug: string | null;
  tournamentTeamId: string | null;
  isTeamAdmin: boolean;
  displayPreference: DisplayPreference;
  role: PlayerRole;
  ability: number | null;
  injury: string | null;
  misses: number;
  velocidad: PlayerVelocidad | null;
  posicion: PlayerPosicion | null;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentContract {
  id: string;
  name: string;
  visibility: TournamentVisibility;
  type: TournamentType;
  format: TournamentFormat | null;
  imageUrl: string | null;
  leaderBannerImageUrl?: string | null;
  scorerBannerImageUrl?: string | null;
  finishedAt: string | null;
  membershipStatus?: 'MEMBER' | 'PENDING';
  createdAt: string;
  updatedAt: string;
}

export interface CreateTournamentInput {
  name: string;
  type?: TournamentType;
  format?: TournamentFormat | null;
  sourceTournamentId?: string;
  sourcePlayerIds?: string[];
}

export interface ImportTournamentPlayersRequest {
  sourceTournamentId: string;
}

export interface ImportTournamentPlayersResult {
  targetTournamentId: string;
  sourceTournamentId: string;
  importedCount: number;
  skippedLinkedUserCount: number;
}

export interface StandingRowContract {
  playerId: string;
  tournamentTeamId?: string;
  displayName: string;
  imageUrl?: string | null;
  mvp: number;
  points: number;
  goals: number;
  goalsFor?: number;
  goalsAgainst?: number;
  win: number;
  draw: number;
  loose: number;
  matchesPlayed: number;
  position: number;
  recentForm: PlayerRecentMatchResultContract[];
}

export interface ScorerRankingRowContract {
  playerId: string;
  name: string;
  imageUrl: string | null;
  goals: number;
  matchesPlayed: number;
  position: number;
}

export interface TournamentSummaryContract {
  tournamentId: string;
  standings: StandingRowContract[];
  leaderPlayerId: string | null;
  leaderTeamId?: string | null;
  topScorerPlayerId: string | null;
  scorerRanking: ScorerRankingRowContract[];
}

export interface MatchContract {
  id: string;
  tournamentId: string;
  matchday: number;
  placeName: string;
  placeUrl: string | null;
  kickoffAt: string;
  stage: string;
  status: MatchStatus;
  mvpPlayerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMatchPayload {
  matchday?: number;
  placeName: string;
  placeUrl?: string;
  kickoffAt: string;
  stage: string;
}

export interface CreateMatchdayFixturePayload {
  matchday: number;
  firstKickoffAt: string;
  intervalMinutes: number;
  placeName: string;
  placeUrl?: string;
  stage: string;
}

export interface UpdateMatchPayload {
  matchday?: number;
  placeName?: string;
  placeUrl?: string;
  kickoffAt?: string;
  stage?: string;
  status?: MatchStatus;
}

export interface MatchMvpVoteContract {
  voterPlayerId: string;
  votedPlayerId: string;
  updatedAt: string;
}

export interface MatchMvpVotingContract {
  matchId: string;
  candidatePlayerIds: string[];
  myVotePlayerId: string | null;
  mvpPlayerId: string | null;
  hasTie: boolean;
  votesByPlayerId: Record<string, number>;
  votes: MatchMvpVoteContract[];
}

export interface PlayerRecentMatchResultContract {
  matchId: string;
  matchday: number;
  kickoffAt: string;
  result: TeamResult;
}

export interface MatchPlayersRecentFormContract {
  matchId: string;
  byPlayerId: Record<string, PlayerRecentMatchResultContract[]>;
}

export interface TournamentTeamContract {
  id: string;
  tournamentId: string;
  name: string;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTournamentTeamInput {
  name: string;
  imageUrl?: string | null;
}

export interface UpdateTournamentTeamInput {
  name?: string;
  imageUrl?: string | null;
}

export interface CreateRosterPlayerInput {
  name: string;
  nickname?: string;
  imageUrl?: string;
  favoriteTeamSlug?: string;
  ability?: number;
  injury?: string;
  misses?: number;
  velocidad?: PlayerVelocidad;
  posicion?: PlayerPosicion;
}

export interface UpdateRosterTeamAdminInput {
  isTeamAdmin: boolean;
}

export interface CreateRosterPlayerResult {
  player: PlayerContract;
  claimCode: string;
}

export interface TeamContract {
  id: string;
  matchId: string;
  tournamentTeamId: string | null;
  name: string;
  imageUrl: string | null;
  goals: number | null;
  result: TeamResult;
  color: string | null;
  playerTeams?: PlayerTeamContract[];
  createdAt: string;
  updatedAt: string;
}

export interface PlayerTeamContract {
  id: string;
  playerId: string;
  teamId: string;
  goals: number;
  injury: string | null;
  createdAt: string;
  updatedAt: string;
}
