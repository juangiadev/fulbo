export enum DisplayPreference {
  IMAGE = 'IMAGE',
  FAVORITE_TEAM = 'FAVORITE_TEAM',
}

export enum PlayerRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  USER = 'USER',
}

export enum PlayerVelocidad {
  BAJA = 'BAJA',
  MEDIA = 'MEDIA',
  ALTA = 'ALTA',
}

export enum PlayerPosicion {
  ARQUERO = 'ARQUERO',
  DEFENSIVO = 'DEFENSIVO',
  OFENSIVO = 'OFENSIVO',
}

export enum TournamentVisibility {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE',
}

export enum TournamentType {
  USER = 'USER',
  TEAMS = 'TEAMS',
}

export enum TournamentFormat {
  LIGA = 'LIGA',
  COPA = 'COPA',
}

export enum TeamResult {
  WINNER = 'WINNER',
  LOSER = 'LOSER',
  DRAW = 'DRAW',
  PENDING = 'PENDING',
}

export enum MatchStatus {
  PENDING = 'PENDING',
  FINISHED = 'FINISHED',
}
