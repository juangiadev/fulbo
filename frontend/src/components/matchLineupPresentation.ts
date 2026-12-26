import type { TeamContract } from '@shared/contracts';
import { PlayerPosicion } from '@shared/enums';

export const MATCH_LINEUP_DEFAULTS = {
  teamAName: 'Claras',
  teamBName: 'Oscuras',
  teamAColor: '#071DDE',
  teamBColor: '#E30207',
};

export function splitLineupTeams(teams: TeamContract[]): {
  teamA: TeamContract | null;
  teamB: TeamContract | null;
} {
  // Legacy side markers take precedence over the order of custom-named teams.
  const byNameA = teams.find((team) => team.name === 'Team A');
  const byNameB = teams.find((team) => team.name === 'Team B');
  const teamA = byNameA ?? teams[0] ?? null;
  const teamB = byNameB ?? teams.find((team) => team.id !== teamA?.id) ?? null;
  return { teamA, teamB };
}

export function lineupPositionRank(position: PlayerPosicion | null | undefined): number {
  switch (position) {
    case PlayerPosicion.ARQUERO:
      return 0;
    case PlayerPosicion.DEFENSIVO:
      return 1;
    case PlayerPosicion.OFENSIVO:
      return 2;
    default:
      return 3;
  }
}
