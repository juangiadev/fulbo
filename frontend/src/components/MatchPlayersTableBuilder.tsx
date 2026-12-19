import type {
  PlayerContract,
  PlayerTeamContract,
  TeamContract,
} from "@shared/contracts";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import { ArrowLeftRight, Eye, EyeOff, Shuffle, UsersRound } from "lucide-react";
import { sileo } from "sileo";
import { apiClient } from "../api/client";
import {
  balanceMatchTeams,
  getEffectivePlayerAbility,
} from "./balanceMatchTeams";
import { ContentSpinner } from "./ContentSpinner";
import buttonStyles from "../styles/Button.module.css";
import styles from "./MatchPlayersTableBuilder.module.css";

interface RowItem {
  id: string;
  teamAGoals: number;
  teamAPlayerId: string | null;
  teamBPlayerId: string | null;
  teamBGoals: number;
}

interface MatchPlayersTableBuilderProps {
  players: PlayerContract[];
  canEdit: boolean;
  tournamentId: string;
  matchId?: string;
  showSaveButton?: boolean;
  templateConfig?: MatchPlayersTableTemplateConfig | null;
  variant?: "default" | "panel";
  onSummaryChange?: (summary: {
    teamAName: string;
    teamBName: string;
    teamAColor: string;
    teamBColor: string;
    teamAGoals: number;
    teamBGoals: number;
  }) => void;
}

type LeaderMatchupStandings =
  | { status: "off" | "loading" | "unavailable" }
  | { status: "ready"; playerIds: string[] };

export interface MatchPlayersTableBuilderRef {
  saveLineup: () => Promise<void>;
  saveLineupForMatch: (targetMatchId: string) => Promise<void>;
}

export interface MatchPlayersTableTemplateConfig {
  playersPerTeam: number;
  teamAName: string;
  teamBName: string;
  teamAColor: string;
  teamBColor: string;
}

const DEFAULT_TEAM_A_NAME = "Team A";
const DEFAULT_TEAM_B_NAME = "Team B";
const DEFAULT_TEAM_A_COLOR = "#0b2818";
const DEFAULT_TEAM_B_COLOR = "#f2f2f2";
const DEFAULT_PLAYERS_PER_TEAM = 5;

const createRows = (playersPerTeam: number): RowItem[] =>
  Array.from({ length: playersPerTeam }, (_, index) => ({
    id: `row-${index + 1}`,
    teamAGoals: 0,
    teamAPlayerId: null,
    teamBPlayerId: null,
    teamBGoals: 0,
  }));

const withAlpha = (hex: string, alpha: string): string =>
  /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex;

function splitTeams(teams: TeamContract[]): {
  teamA: TeamContract | null;
  teamB: TeamContract | null;
} {
  const byNameA = teams.find((team) => team.name === "Team A") ?? null;
  const byNameB = teams.find((team) => team.name === "Team B") ?? null;
  const fallbackA = byNameA ?? teams[0] ?? null;
  const fallbackB =
    byNameB ?? teams.find((team) => team.id !== fallbackA?.id) ?? null;
  return { teamA: fallbackA, teamB: fallbackB };
}

export const MatchPlayersTableBuilder = forwardRef<
  MatchPlayersTableBuilderRef,
  MatchPlayersTableBuilderProps
>(function MatchPlayersTableBuilder(
  {
    players,
    canEdit,
    tournamentId,
    matchId,
    showSaveButton = true,
    templateConfig = null,
    variant = "default",
    onSummaryChange,
  }: MatchPlayersTableBuilderProps,
  ref,
) {
  const [playersPerTeam, setPlayersPerTeam] = useState<number>(
    DEFAULT_PLAYERS_PER_TEAM,
  );
  const [rows, setRows] = useState<RowItem[]>(
    createRows(DEFAULT_PLAYERS_PER_TEAM),
  );
  const [search, setSearch] = useState("");
  const [showAbilityInformation, setShowAbilityInformation] = useState(false);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [availablePlayerIds, setAvailablePlayerIds] = useState<string[]>([]);
  const [teamAName, setTeamAName] = useState(DEFAULT_TEAM_A_NAME);
  const [teamBName, setTeamBName] = useState(DEFAULT_TEAM_B_NAME);
  const [teamAColor, setTeamAColor] = useState(DEFAULT_TEAM_A_COLOR);
  const [teamBColor, setTeamBColor] = useState(DEFAULT_TEAM_B_COLOR);
  const [isLoadingLineup, setIsLoadingLineup] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [matchupStandings, setMatchupStandings] = useState<LeaderMatchupStandings>({
    status: "off",
  });
  const wantsLeaderMatchup = matchupStandings.status !== "off";
  const isLoadingStandings = matchupStandings.status === "loading";

  useEffect(() => {
    if (!wantsLeaderMatchup) {
      return;
    }

    let isActive = true;
    void apiClient
      .getTournamentSummary(tournamentId)
      .then(({ standings }) => {
        if (isActive) {
          setMatchupStandings(
            standings.length
              ? { status: "ready", playerIds: standings.map(({ playerId }) => playerId) }
              : { status: "unavailable" },
          );
        }
      })
      .catch(() => {
        if (isActive) {
          setMatchupStandings({ status: "unavailable" });
        }
      });

    return () => {
      isActive = false;
    };
  }, [tournamentId, wantsLeaderMatchup]);

  const getPlayerLabel = (player: PlayerContract): string => {
    const baseName = player.nickname ?? player.name;
    return showAbilityInformation && player.ability
      ? `${player.ability} · ${baseName}`
      : baseName;
  };

  const renderPlayerDetails = (player: PlayerContract) => {
    const velocity =
      player.velocidad === "BAJA"
        ? { label: "Baja", className: styles.velocityLow }
        : player.velocidad === "MEDIA"
          ? { label: "Media", className: styles.velocityMedium }
          : player.velocidad === "ALTA"
            ? { label: "Alta", className: styles.velocityHigh }
            : null;
    const position =
      player.posicion === "ARQUERO"
        ? { label: "Arquero", className: styles.positionGoalkeeper }
        : player.posicion === "DEFENSIVO"
          ? { label: "Defensivo", className: styles.positionDefender }
          : player.posicion === "OFENSIVO"
            ? { label: "Ofensivo", className: styles.positionAttacker }
            : null;

    return (
      <span className={styles.playerDetails}>
        <span className={styles.playerName}>{getPlayerLabel(player)}</span>
        {showAbilityInformation && (velocity || position) ? (
          <span className={styles.metadataChips}>
            {velocity ? (
              <span className={`${styles.metadataChip} ${velocity.className}`}>
                Velocidad: {velocity.label}
              </span>
            ) : null}
            {position ? (
              <span className={`${styles.metadataChip} ${position.className}`}>
                Posición: {position.label}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    );
  };

  const maxSelectedPlayers = playersPerTeam * 2;

  const filteredPlayers = useMemo(() => {
    const query = search.toLowerCase().trim();
    if (!query) {
      return [];
    }

    return players.filter((player) => {
      if (selectedPlayerIds.includes(player.id)) {
        return false;
      }
      return `${player.name} ${player.nickname ?? ""}`
        .toLowerCase()
        .includes(query);
    });
  }, [players, search, selectedPlayerIds]);

  const availablePlayers = availablePlayerIds
    .map((playerId) => players.find((player) => player.id === playerId))
    .filter((player): player is PlayerContract => Boolean(player));

  const selectedPlayerCount = useMemo(() => {
    const loadedPlayerIds = new Set(players.map((player) => player.id));
    return new Set(
      selectedPlayerIds.filter((playerId) => loadedPlayerIds.has(playerId)),
    ).size;
  }, [players, selectedPlayerIds]);

  const hasTeamAssignments = rows.some(
    (row) => row.teamAPlayerId || row.teamBPlayerId,
  );

  const teamAAbilitySum = useMemo(
    () =>
      rows.reduce((sum, row) => {
        if (!row.teamAPlayerId) {
          return sum;
        }
        const player = players.find((item) => item.id === row.teamAPlayerId);
        return sum + (player ? getEffectivePlayerAbility(player.ability) : 0);
      }, 0),
    [players, rows],
  );

  const teamBAbilitySum = useMemo(
    () =>
      rows.reduce((sum, row) => {
        if (!row.teamBPlayerId) {
          return sum;
        }
        const player = players.find((item) => item.id === row.teamBPlayerId);
        return sum + (player ? getEffectivePlayerAbility(player.ability) : 0);
      }, 0),
    [players, rows],
  );

  useEffect(() => {
    if (!matchId) {
      setIsLoadingLineup(false);
      return;
    }

    let isActive = true;
    setIsLoadingLineup(true);

    void apiClient
      .getTeamsByMatch(matchId)
      .then((teams) => {
        if (!isActive) {
          return;
        }

        const { teamA, teamB } = splitTeams(teams);
        const teamARows = (
          (teamA?.playerTeams as PlayerTeamContract[] | undefined) ?? []
        ).map((item) => ({
          playerId: item.playerId,
          goals: item.goals,
        }));
        const teamBRows = (
          (teamB?.playerTeams as PlayerTeamContract[] | undefined) ?? []
        ).map((item) => ({
          playerId: item.playerId,
          goals: item.goals,
        }));

        const count = Math.max(teamARows.length, teamBRows.length, 5);
        const nextRows = createRows(count).map((row, index) => ({
          ...row,
          teamAPlayerId: teamARows[index]?.playerId ?? null,
          teamAGoals: teamARows[index]?.goals ?? 0,
          teamBPlayerId: teamBRows[index]?.playerId ?? null,
          teamBGoals: teamBRows[index]?.goals ?? 0,
        }));

        const assignedIds = nextRows
          .flatMap((row) => [row.teamAPlayerId, row.teamBPlayerId])
          .filter((id): id is string => Boolean(id));

        setRows(nextRows);
        setPlayersPerTeam(count);
        setSelectedPlayerIds(assignedIds);
        setAvailablePlayerIds([]);
        setTeamAName(teamA?.name ?? DEFAULT_TEAM_A_NAME);
        setTeamBName(teamB?.name ?? DEFAULT_TEAM_B_NAME);
        setTeamAColor(teamA?.color ?? DEFAULT_TEAM_A_COLOR);
        setTeamBColor(teamB?.color ?? DEFAULT_TEAM_B_COLOR);
      })
      .finally(() => {
        if (isActive) {
          setIsLoadingLineup(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (matchId) {
      return;
    }

    const nextPlayersPerTeam = Math.max(
      1,
      templateConfig?.playersPerTeam ?? DEFAULT_PLAYERS_PER_TEAM,
    );

    setPlayersPerTeam(nextPlayersPerTeam);
    setRows(createRows(nextPlayersPerTeam));
    setSelectedPlayerIds([]);
    setAvailablePlayerIds([]);
    setSearch("");
    setTeamAName(templateConfig?.teamAName ?? DEFAULT_TEAM_A_NAME);
    setTeamBName(templateConfig?.teamBName ?? DEFAULT_TEAM_B_NAME);
    setTeamAColor(templateConfig?.teamAColor ?? DEFAULT_TEAM_A_COLOR);
    setTeamBColor(templateConfig?.teamBColor ?? DEFAULT_TEAM_B_COLOR);
  }, [matchId, templateConfig]);

  const movePlayer = (playerId: string, rowId: string, side: "A" | "B") => {
    if (!selectedPlayerIds.includes(playerId)) {
      return;
    }

    let displacedPlayerId: string | null = null;

    setRows((previousRows) => {
      const nextRows = previousRows.map((item) => ({ ...item }));

      for (const row of nextRows) {
        if (row.teamAPlayerId === playerId) {
          row.teamAPlayerId = null;
        }
        if (row.teamBPlayerId === playerId) {
          row.teamBPlayerId = null;
        }
      }

      const targetRow = nextRows.find((item) => item.id === rowId);
      if (!targetRow) {
        return previousRows;
      }

      if (side === "A") {
        displacedPlayerId = targetRow.teamAPlayerId;
        targetRow.teamAPlayerId = playerId;
        if (targetRow.teamBPlayerId === playerId) {
          targetRow.teamBPlayerId = null;
        }
      } else {
        displacedPlayerId = targetRow.teamBPlayerId;
        targetRow.teamBPlayerId = playerId;
        if (targetRow.teamAPlayerId === playerId) {
          targetRow.teamAPlayerId = null;
        }
      }

      return nextRows;
    });

    setAvailablePlayerIds((previousAvailable) => {
      const nextAvailable = previousAvailable.filter((id) => id !== playerId);
      if (displacedPlayerId && !nextAvailable.includes(displacedPlayerId)) {
        nextAvailable.push(displacedPlayerId);
      }
      return nextAvailable;
    });
  };

  const removePlayer = (playerId: string) => {
    setSelectedPlayerIds((previous) =>
      previous.filter((id) => id !== playerId),
    );
    setAvailablePlayerIds((previous) =>
      previous.filter((id) => id !== playerId),
    );
    setRows((previousRows) =>
      previousRows.map((row) => ({
        ...row,
        teamAPlayerId:
          row.teamAPlayerId === playerId ? null : row.teamAPlayerId,
        teamBPlayerId:
          row.teamBPlayerId === playerId ? null : row.teamBPlayerId,
      })),
    );
  };

  const swapTeams = () => {
    if (!canEdit || isLoadingLineup || isSaving) {
      return;
    }

    setRows((previousRows) =>
      previousRows.map((row) => ({
        ...row,
        teamAPlayerId: row.teamBPlayerId,
        teamAGoals: row.teamBGoals,
        teamBPlayerId: row.teamAPlayerId,
        teamBGoals: row.teamAGoals,
      })),
    );
  };

  const clearTeamAssignments = () => {
    if (!canEdit || isLoadingLineup || isSaving) {
      return;
    }

    const assignedPlayerIds = rows
      .flatMap((row) => [row.teamAPlayerId, row.teamBPlayerId])
      .filter((id): id is string => Boolean(id));

    setRows((previousRows) =>
      previousRows.map((row) => ({
        ...row,
        teamAPlayerId: null,
        teamAGoals: 0,
        teamBPlayerId: null,
        teamBGoals: 0,
      })),
    );
    setAvailablePlayerIds((previous) =>
      Array.from(new Set([...previous, ...assignedPlayerIds])),
    );
  };

  const generateBalancedTeams = () => {
    if (!canEdit || isLoadingLineup || isSaving || isLoadingStandings) {
      return;
    }

    const { teamAPlayerIds, teamBPlayerIds, leaderMatchup } = balanceMatchTeams(
      selectedPlayerIds,
      players,
      undefined,
      matchupStandings.status === "ready" ? matchupStandings.playerIds : undefined,
    );

    const fallbackReason =
      matchupStandings.status === "unavailable"
        ? "La tabla de posiciones no está disponible."
        : leaderMatchup === "no-matchup"
          ? "Para este cruce, seleccioná al líder y al menos al 2.º o al 3.º de la tabla."
          : leaderMatchup === "infeasible"
            ? "No se pudo armar el cruce sin cambiar el tamaño de los equipos o el reparto de arqueros."
            : null;
    if (fallbackReason) {
      sileo.info({ title: "Se usó el balance habitual", description: fallbackReason });
    }

    setRows((previousRows) => {
      const goalsByPlayerId = new Map<string, number>();

      for (const row of previousRows) {
        if (row.teamAPlayerId && !goalsByPlayerId.has(row.teamAPlayerId)) {
          goalsByPlayerId.set(row.teamAPlayerId, row.teamAGoals);
        }
        if (row.teamBPlayerId && !goalsByPlayerId.has(row.teamBPlayerId)) {
          goalsByPlayerId.set(row.teamBPlayerId, row.teamBGoals);
        }
      }

      return createRows(playersPerTeam).map((row, index) => {
        const teamAPlayerId = teamAPlayerIds[index] ?? null;
        const teamBPlayerId = teamBPlayerIds[index] ?? null;

        return {
          ...row,
          teamAGoals: teamAPlayerId
            ? (goalsByPlayerId.get(teamAPlayerId) ?? 0)
            : 0,
          teamAPlayerId,
          teamBPlayerId,
          teamBGoals: teamBPlayerId
            ? (goalsByPlayerId.get(teamBPlayerId) ?? 0)
            : 0,
        };
      });
    });
    setSelectedPlayerIds([...teamAPlayerIds, ...teamBPlayerIds]);
    setAvailablePlayerIds([]);
  };

  const teamAGoalsSum = rows.reduce((total, row) => total + row.teamAGoals, 0);
  const teamBGoalsSum = rows.reduce((total, row) => total + row.teamBGoals, 0);

  useEffect(() => {
    onSummaryChange?.({
      teamAName,
      teamBName,
      teamAColor,
      teamBColor,
      teamAGoals: teamAGoalsSum,
      teamBGoals: teamBGoalsSum,
    });
  }, [
    onSummaryChange,
    teamAName,
    teamBName,
    teamAColor,
    teamAGoalsSum,
    teamBColor,
    teamBGoalsSum,
  ]);

  const saveLineup = useCallback(
    async (withToast = true, matchIdOverride?: string) => {
      const effectiveMatchId = matchIdOverride ?? matchId;

      if (!effectiveMatchId) {
        sileo.warning({
          title: "Primero crea el partido para guardar equipos y goles",
        });
        return;
      }

      const desiredA = rows
        .filter((row) => row.teamAPlayerId)
        .map((row) => ({
          playerId: row.teamAPlayerId as string,
          goals: row.teamAGoals,
        }));
      const desiredB = rows
        .filter((row) => row.teamBPlayerId)
        .map((row) => ({
          playerId: row.teamBPlayerId as string,
          goals: row.teamBGoals,
        }));

      if (
        (teamAName.trim() || DEFAULT_TEAM_A_NAME).toLowerCase() ===
        (teamBName.trim() || DEFAULT_TEAM_B_NAME).toLowerCase()
      ) {
        sileo.warning({ title: "Los nombres de equipos deben ser distintos" });
        return;
      }

      const persistLineup = async () => {
        await apiClient.upsertMatchLineup(effectiveMatchId, {
          teamAName: teamAName.trim() || DEFAULT_TEAM_A_NAME,
          teamBName: teamBName.trim() || DEFAULT_TEAM_B_NAME,
          teamAColor,
          teamBColor,
          teamA: desiredA,
          teamB: desiredB,
        });
      };

      setIsSaving(true);
      try {
        if (withToast) {
          await sileo.promise(persistLineup(), {
            loading: { title: "Guardando jugadores y goles..." },
            success: { title: "Partido actualizado" },
            error: { title: "No se pudo guardar la tabla del partido" },
          });
        } else {
          await persistLineup();
        }
      } finally {
        setIsSaving(false);
      }
    },
    [matchId, rows, teamAName, teamBName, teamAColor, teamBColor],
  );

  useImperativeHandle(
    ref,
    () => ({
      saveLineup: async () => saveLineup(false),
      saveLineupForMatch: async (targetMatchId: string) =>
        saveLineup(false, targetMatchId),
    }),
    [saveLineup],
  );

  return (
    <section className={variant === "panel" ? `${styles.editor} ${styles.panel}` : styles.editor}>
      {matchId && isLoadingLineup ? <ContentSpinner /> : null}
      {!isLoadingLineup ? (
        <>
          <div className={styles.teamControls}>
        <div className={styles.teamPanel}>
          <label className={styles.teamNameField}>
            Nombre Team A
            <input
              disabled={!canEdit}
              maxLength={80}
              onChange={(event) => setTeamAName(event.target.value)}
              value={teamAName}
            />
          </label>
          <label className={styles.teamColorField}>
            Color Team A
            <input
              className={styles.colorInput}
              disabled={!canEdit}
              onChange={(event) => {
                if (event.target.value === teamBColor) {
                  sileo.warning({
                    title: "El color de Team A y Team B no puede ser igual",
                  });
                  return;
                }
                setTeamAColor(event.target.value);
              }}
              type="color"
              value={teamAColor}
            />
          </label>
        </div>

        <div className={styles.teamPanel}>
          <label className={styles.teamNameField}>
            Nombre Team B
            <input
              disabled={!canEdit}
              maxLength={80}
              onChange={(event) => setTeamBName(event.target.value)}
              value={teamBName}
            />
          </label>
          <label className={styles.teamColorField}>
            Color Team B
            <input
              className={styles.colorInput}
              disabled={!canEdit}
              onChange={(event) => {
                if (event.target.value === teamAColor) {
                  sileo.warning({
                    title: "El color de Team A y Team B no puede ser igual",
                  });
                  return;
                }
                setTeamBColor(event.target.value);
              }}
              type="color"
              value={teamBColor}
            />
          </label>
        </div>
          </div>

          <div className={styles.searchControls}>
        <label className={styles.playersPerTeamField}>
          Jugadores por equipo
          <input
            disabled={!canEdit}
            min={1}
            onChange={(event) => {
              const value = Math.max(1, Number(event.target.value) || 1);
              setPlayersPerTeam(value);

              setRows((previousRows) => {
                const nextRows = createRows(value).map((row, index) => {
                  const previous = previousRows[index];
                  if (!previous) {
                    return row;
                  }
                  return {
                    ...row,
                    teamAGoals: previous.teamAGoals,
                    teamAPlayerId: previous.teamAPlayerId,
                    teamBPlayerId: previous.teamBPlayerId,
                    teamBGoals: previous.teamBGoals,
                  };
                });

                const nextAssignedIds = nextRows
                  .flatMap((row) => [row.teamAPlayerId, row.teamBPlayerId])
                  .filter((id): id is string => Boolean(id));

                const previousAssignedIds = previousRows
                  .flatMap((row) => [row.teamAPlayerId, row.teamBPlayerId])
                  .filter((id): id is string => Boolean(id));

                const droppedAssignedIds = previousAssignedIds.filter(
                  (id) => !nextAssignedIds.includes(id),
                );

                const maxSelected = value * 2;
                const nextAvailableIds = Array.from(
                  new Set([...availablePlayerIds, ...droppedAssignedIds]),
                ).filter((id) => !nextAssignedIds.includes(id));
                const cappedAvailableIds = nextAvailableIds.slice(
                  0,
                  Math.max(0, maxSelected - nextAssignedIds.length),
                );

                setAvailablePlayerIds(cappedAvailableIds);
                setSelectedPlayerIds([
                  ...nextAssignedIds,
                  ...cappedAvailableIds,
                ]);

                setSearch("");

                return nextRows;
              });
            }}
            type="number"
            value={playersPerTeam}
          />
        </label>

        <label className={styles.searchField}>
          Buscar jugador
          <input
            disabled={!canEdit}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nombre o apodo"
            value={search}
          />
        </label>
          </div>

          {search.trim() ? (
            <div className={styles.searchResults}>
              {filteredPlayers.map((player) => (
                <button
                  className={styles.searchResultButton}
                  disabled={!canEdit}
                  key={player.id}
                  onClick={() => {
                    if (!canEdit) {
                      return;
                    }
                    if (selectedPlayerIds.length >= maxSelectedPlayers) {
                      sileo.warning({
                        title: "No puedes agregar mas jugadores para este partido",
                      });
                      return;
                    }
                    setSelectedPlayerIds((previous) => [...previous, player.id]);
                    setAvailablePlayerIds((previous) => [...previous, player.id]);
                  }}
                  type="button"
                >
                  {renderPlayerDetails(player)}
                </button>
              ))}
              {filteredPlayers.length === 0 ? (
                <p className={styles.muted}>No hay resultados para la busqueda.</p>
              ) : null}
            </div>
          ) : null}

          <div className={styles.draggablesRow}>
            {availablePlayers.map((player) => (
              <div
                className={styles.playerChip}
                draggable={canEdit}
                key={player.id}
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/player-id", player.id);
                }}
              >
                {renderPlayerDetails(player)}
                {canEdit ? (
                  <button
                    aria-label="Quitar jugador"
                    className={styles.removeChipButton}
                    onClick={() => removePlayer(player.id)}
                    onMouseDown={(event) => event.preventDefault()}
                    type="button"
                  >
                    ×
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {canEdit ? (
            <fieldset className={styles.balanceOptions}>
              <legend>Opciones de balanceo</legend>
              <label className={styles.leaderMatchupOption}>
                <input
                  checked={wantsLeaderMatchup}
                  disabled={isLoadingLineup || isSaving}
                  onChange={(event) =>
                    setMatchupStandings({ status: event.target.checked ? "loading" : "off" })
                  }
                  type="checkbox"
                />
                Enfrentar al líder con el 2.º y el 3.º
              </label>
              {isLoadingStandings ? (
                <div className={styles.standingsStatus} role="status">
                  Cargando la tabla de posiciones…
                </div>
              ) : null}
            </fieldset>
          ) : null}

          <div className={`${styles.actions} ${styles.lineupTools}`}>
            <button
              aria-label="Visibilidad de habilidades de jugadores y equipos"
              aria-pressed={showAbilityInformation}
              className={`${buttonStyles.ghost} ${styles.lineupToolButton} ${styles.abilityToggle}`}
              onClick={() =>
                setShowAbilityInformation((isCurrentlyVisible) =>
                  !isCurrentlyVisible,
                )
              }
              type="button"
            >
              {showAbilityInformation ? (
                <EyeOff aria-hidden="true" size={18} />
              ) : (
                <Eye aria-hidden="true" size={18} />
              )}
              {showAbilityInformation
                ? "Ocultar habilidades"
                : "Mostrar habilidades"}
            </button>
            {canEdit ? (
              <>
                <button
                  className={`${buttonStyles.ghost} ${styles.lineupToolButton} ${styles.swapTeamsButton}`}
                  disabled={
                    !hasTeamAssignments || isLoadingLineup || isSaving
                  }
                  onClick={swapTeams}
                  type="button"
                >
                  <ArrowLeftRight aria-hidden="true" size={18} />
                  Cambiar equipos
                </button>
                <button
                  className={`${buttonStyles.ghost} ${styles.lineupToolButton} ${styles.clearAssignmentsButton}`}
                  disabled={
                    !hasTeamAssignments || isLoadingLineup || isSaving
                  }
                  onClick={clearTeamAssignments}
                  type="button"
                >
                  <UsersRound aria-hidden="true" size={18} />
                  Quitar asignaciones
                </button>
                <button
                  aria-busy={isLoadingStandings}
                  className={`${buttonStyles.ghost} ${styles.lineupToolButton} ${styles.balanceButton}`}
                  disabled={
                    selectedPlayerCount === 0 || isLoadingLineup || isSaving || isLoadingStandings
                  }
                  onClick={generateBalancedTeams}
                  type="button"
                >
                  <Shuffle aria-hidden="true" size={18} />
                  Generar equipos balanceados
                </button>
              </>
            ) : null}
          </div>

          <div className={styles.tableWrap}>
        <table className={styles.table}>
          <colgroup>
            <col className={styles.goalsCol} />
            <col className={styles.teamCol} />
            <col className={styles.teamCol} />
            <col className={styles.goalsCol} />
          </colgroup>
          <thead>
            <tr>
              <th className={styles.goalsCol} style={{ backgroundColor: withAlpha(teamAColor, "66") }}>
                Goles
              </th>
              <th className={styles.teamACol} style={{ backgroundColor: withAlpha(teamAColor, "66") }}>
                {teamAName.trim() || DEFAULT_TEAM_A_NAME}
                {showAbilityInformation ? ` (${teamAAbilitySum})` : null}
              </th>
              <th style={{ backgroundColor: withAlpha(teamBColor, "66") }}>
                {teamBName.trim() || DEFAULT_TEAM_B_NAME}
                {showAbilityInformation ? ` (${teamBAbilitySum})` : null}
              </th>
              <th className={styles.goalsCol} style={{ backgroundColor: withAlpha(teamBColor, "66") }}>
                Goles
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const teamAPlayer = players.find(
                (player) => player.id === row.teamAPlayerId,
              );
              const teamBPlayer = players.find(
                (player) => player.id === row.teamBPlayerId,
              );

              return (
                <tr key={row.id}>
                  <td className={styles.goalsCol} style={{ backgroundColor: withAlpha(teamAColor, "33") }}>
                    <input
                      className={styles.goalsInput}
                      disabled={!canEdit}
                      min={0}
                      onChange={(event) => {
                        const goals = Number(event.target.value);
                        setRows((previousRows) =>
                          previousRows.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  teamAGoals: Number.isNaN(goals) ? 0 : goals,
                                }
                              : item,
                          ),
                        );
                      }}
                      type="number"
                      value={row.teamAGoals}
                    />
                  </td>
                  <td className={styles.teamACol} style={{ backgroundColor: withAlpha(teamAColor, "33") }}>
                    <div
                      className={styles.dropZone}
                      onDragOver={(event) => {
                        if (canEdit) {
                          event.preventDefault();
                        }
                      }}
                      onDrop={(event) => {
                        if (!canEdit) {
                          return;
                        }
                        event.preventDefault();
                        const playerId =
                          event.dataTransfer.getData("text/player-id");
                        movePlayer(playerId, row.id, "A");
                      }}
                    >
                      {teamAPlayer ? (
                        <div
                          className={styles.playerChip}
                          draggable={canEdit}
                          onDragStart={(event) => {
                            event.dataTransfer.setData(
                              "text/player-id",
                              teamAPlayer.id,
                            );
                          }}
                        >
                          {renderPlayerDetails(teamAPlayer)}
                          {canEdit ? (
                            <button
                              aria-label="Quitar jugador"
                              className={styles.removeChipButton}
                              onClick={() => removePlayer(teamAPlayer.id)}
                              onMouseDown={(event) => event.preventDefault()}
                              type="button"
                            >
                              ×
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        "Arrastra jugador"
                      )}
                    </div>
                  </td>
                  <td style={{ backgroundColor: withAlpha(teamBColor, "33") }}>
                    <div
                      className={styles.dropZone}
                      onDragOver={(event) => {
                        if (canEdit) {
                          event.preventDefault();
                        }
                      }}
                      onDrop={(event) => {
                        if (!canEdit) {
                          return;
                        }
                        event.preventDefault();
                        const playerId =
                          event.dataTransfer.getData("text/player-id");
                        movePlayer(playerId, row.id, "B");
                      }}
                    >
                      {teamBPlayer ? (
                        <div
                          className={styles.playerChip}
                          draggable={canEdit}
                          onDragStart={(event) => {
                            event.dataTransfer.setData(
                              "text/player-id",
                              teamBPlayer.id,
                            );
                          }}
                        >
                          {renderPlayerDetails(teamBPlayer)}
                          {canEdit ? (
                            <button
                              aria-label="Quitar jugador"
                              className={styles.removeChipButton}
                              onClick={() => removePlayer(teamBPlayer.id)}
                              onMouseDown={(event) => event.preventDefault()}
                              type="button"
                            >
                              ×
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        "Arrastra jugador"
                      )}
                    </div>
                  </td>
                  <td className={styles.goalsCol} style={{ backgroundColor: withAlpha(teamBColor, "33") }}>
                    <input
                      className={styles.goalsInput}
                      disabled={!canEdit}
                      min={0}
                      onChange={(event) => {
                        const goals = Number(event.target.value);
                        setRows((previousRows) =>
                          previousRows.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  teamBGoals: Number.isNaN(goals) ? 0 : goals,
                                }
                              : item,
                          ),
                        );
                      }}
                      type="number"
                      value={row.teamBGoals}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
          </div>

          {matchId && showSaveButton ? (
            <div className={styles.actions}>
              <button
                className={buttonStyles.primary}
                disabled={!canEdit || isSaving}
                onClick={() => {
                  void saveLineup();
                }}
                type="button"
              >
                Guardar tabla
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
});
