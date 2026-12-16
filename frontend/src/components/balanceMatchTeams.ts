import type { PlayerContract } from "@shared/contracts";

const DEFAULT_ABILITY = 5;
const MIN_ABILITY = 1;
const MAX_ABILITY = 10;

type BalanceablePlayer = Pick<
  PlayerContract,
  "id" | "ability" | "velocidad" | "posicion"
>;

export interface BalancedMatchTeams {
  teamAPlayerIds: string[];
  teamBPlayerIds: string[];
}

export function getEffectivePlayerAbility(
  ability: number | null | undefined,
): number {
  return typeof ability === "number" &&
    Number.isInteger(ability) &&
    ability >= MIN_ABILITY &&
    ability <= MAX_ABILITY
    ? ability
    : DEFAULT_ABILITY;
}

function shufflePlayers(
  players: BalanceablePlayer[],
  random: () => number,
): BalanceablePlayer[] {
  const shuffled = [...players];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }

  return shuffled;
}

function getEffectivePlayerSpeed(
  speed: BalanceablePlayer["velocidad"],
): number {
  switch (speed) {
    case "BAJA":
      return 1;
    case "ALTA":
      return 3;
    case "MEDIA":
    default:
      return 2;
  }
}

function isGoalkeeper(player: BalanceablePlayer): boolean {
  return player.posicion === "ARQUERO";
}

function getBalanceScore(
  teamA: readonly BalanceablePlayer[],
  teamB: readonly BalanceablePlayer[],
): number {
  const average = (
    team: readonly BalanceablePlayer[],
    value: (player: BalanceablePlayer) => number,
  ) => team.reduce((sum, player) => sum + value(player), 0) / team.length;
  const distribution = (
    team: readonly BalanceablePlayer[],
    position: "DEFENSIVO" | "OFENSIVO",
  ) => team.filter((player) => player.posicion === position).length / team.length;

  // Each factor is normalized to a 0..1 difference before being weighted equally.
  const abilityDifference =
    Math.abs(
      average(teamA, (player) => getEffectivePlayerAbility(player.ability)) -
        average(teamB, (player) => getEffectivePlayerAbility(player.ability)),
    ) / (MAX_ABILITY - MIN_ABILITY);
  const speedDifference =
    Math.abs(
      average(teamA, (player) => getEffectivePlayerSpeed(player.velocidad)) -
        average(teamB, (player) => getEffectivePlayerSpeed(player.velocidad)),
    ) / 2;
  const positionDifference =
    (Math.abs(distribution(teamA, "DEFENSIVO") - distribution(teamB, "DEFENSIVO")) +
      Math.abs(distribution(teamA, "OFENSIVO") - distribution(teamB, "OFENSIVO"))) /
    2;

  return abilityDifference + speedDifference + positionDifference;
}

export function balanceMatchTeams(
  selectedPlayerIds: readonly string[],
  players: readonly BalanceablePlayer[],
  random: () => number = Math.random,
): BalancedMatchTeams {
  const playersById = new Map(players.map((player) => [player.id, player]));
  const selectedPlayers = Array.from(new Set(selectedPlayerIds))
    .map((playerId) => playersById.get(playerId))
    .filter((player): player is BalanceablePlayer => Boolean(player));

  if (selectedPlayers.length === 0) {
    return { teamAPlayerIds: [], teamBPlayerIds: [] };
  }

  const shuffledPlayers = shufflePlayers(selectedPlayers, random);
  const largerTeamSize = Math.ceil(shuffledPlayers.length / 2);
  const smallerTeamSize = Math.floor(shuffledPlayers.length / 2);
  const teamASize =
    shuffledPlayers.length % 2 === 1 && random() < 0.5
      ? largerTeamSize
      : smallerTeamSize;

  if (shuffledPlayers.length === 1) {
    return teamASize === 1
      ? { teamAPlayerIds: [shuffledPlayers[0].id], teamBPlayerIds: [] }
      : { teamAPlayerIds: [], teamBPlayerIds: [shuffledPlayers[0].id] };
  }

  const goalkeeperCount = shuffledPlayers.filter(isGoalkeeper).length;
  const optimalTeams: BalanceablePlayer[][] = [];
  let bestScore = Number.POSITIVE_INFINITY;

  const considerTeam = (teamA: BalanceablePlayer[]): void => {
    const teamAIdSet = new Set(teamA.map((player) => player.id));
    const teamB = shuffledPlayers.filter((player) => !teamAIdSet.has(player.id));
    const teamAGoalkeeperCount = teamA.filter(isGoalkeeper).length;

    // With two or more selected goalkeepers, both teams must receive one.
    if (
      goalkeeperCount >= 2 &&
      (teamAGoalkeeperCount === 0 || teamAGoalkeeperCount === goalkeeperCount)
    ) {
      return;
    }

    const score = getBalanceScore(teamA, teamB);
    if (score < bestScore) {
      bestScore = score;
      optimalTeams.length = 0;
      optimalTeams.push(teamA);
    } else if (score === bestScore) {
      optimalTeams.push(teamA);
    }
  };

  const chooseTeamMembers = (
    startIndex: number,
    teamA: BalanceablePlayer[],
  ): void => {
    if (teamA.length === teamASize) {
      considerTeam(teamA);
      return;
    }

    const remainingNeeded = teamASize - teamA.length;
    for (
      let playerIndex = startIndex;
      playerIndex <= shuffledPlayers.length - remainingNeeded;
      playerIndex += 1
    ) {
      chooseTeamMembers(playerIndex + 1, [
        ...teamA,
        shuffledPlayers[playerIndex],
      ]);
    }
  };

  chooseTeamMembers(0, []);
  const teamA = optimalTeams[Math.floor(random() * optimalTeams.length)];
  const teamAIdSet = new Set(teamA.map((player) => player.id));
  const teamB = shuffledPlayers.filter((player) => !teamAIdSet.has(player.id));

  if (teamA.length === teamB.length && random() < 0.5) {
    return {
      teamAPlayerIds: teamB.map((player) => player.id),
      teamBPlayerIds: teamA.map((player) => player.id),
    };
  }

  return {
    teamAPlayerIds: teamA.map((player) => player.id),
    teamBPlayerIds: teamB.map((player) => player.id),
  };
}
