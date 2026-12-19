import type { PlayerContract, TournamentTeamContract } from '@shared/contracts';
import { TournamentType } from '@shared/enums';
import { useEffect, useState } from 'react';
import { apiClient } from '../../../../api/client';

export function useTeamEditorData(
  tournamentId: string | undefined,
  teamId: string | undefined,
  tournamentType: TournamentType | undefined,
  isLigaTeamTournament: boolean,
) {
  const [teams, setTeams] = useState<TournamentTeamContract[]>([]);
  const [roster, setRoster] = useState<PlayerContract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!tournamentId || !teamId || tournamentType !== TournamentType.TEAMS) {
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setIsLoading(true);
        setHasLoadError(false);
      }
    });

    void Promise.all([
      apiClient.getTournamentTeams(tournamentId),
      isLigaTeamTournament ? apiClient.getTournamentTeamRoster(teamId) : Promise.resolve([]),
    ])
      .then(([nextTeams, nextRoster]) => {
        if (!cancelled) {
          setTeams(nextTeams);
          setRoster(nextRoster);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isLigaTeamTournament, reloadKey, teamId, tournamentType, tournamentId]);

  return {
    team: teams.find((item) => item.id === teamId),
    roster,
    setTeams,
    setRoster,
    isLoading,
    hasLoadError,
    retry: () => setReloadKey((value) => value + 1),
  };
}
