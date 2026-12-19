import assert from "node:assert/strict";
import { test } from "node:test";
import { balanceMatchTeams } from "./balanceMatchTeams.ts";

const fixedRandom = () => 0.9;
const standings = ["leader", "second", "third", "fourth"];
const player = (id, ability, posicion = "DEFENSIVO") => ({
  id,
  ability,
  velocidad: "MEDIA",
  posicion,
});

function assertLineup(result, selectedIds, leaderTeamIds) {
  const { teamAPlayerIds, teamBPlayerIds } = result;
  assert.deepEqual([...teamAPlayerIds, ...teamBPlayerIds].sort(), [...selectedIds].sort());
  assert.ok(Math.abs(teamAPlayerIds.length - teamBPlayerIds.length) <= 1);
  const leaderTeam = teamAPlayerIds.includes("leader") ? teamAPlayerIds : teamBPlayerIds;
  assert.deepEqual([...leaderTeam].sort(), [...leaderTeamIds].sort());
  assert.equal(result.leaderMatchup, "applied");
}

const topPlayers = [
  player("third", 2),
  player("fourth", 9),
  player("second", 1),
  player("leader", 10),
];
const allTopIds = topPlayers.map(({ id }) => id);

test("default balancing keeps its fixed-RNG lineup and output shape", () => {
  assert.deepEqual(balanceMatchTeams(allTopIds, topPlayers, fixedRandom), {
    teamAPlayerIds: ["second", "leader"],
    teamBPlayerIds: ["third", "fourth"],
  });
});

test("opposes the official leader to both challengers even when it costs balance", () => {
  const result = balanceMatchTeams(allTopIds, topPlayers, fixedRandom, standings);
  assertLineup(result, allTopIds, ["leader", "fourth"]);
});

for (const challenger of ["second", "third"]) {
  test(`opposes the leader to ${challenger} when the other challenger is absent`, () => {
    const players = [
      player("leader", 10),
      player(challenger, 1),
      player("fourth", 9),
      player("other", 2),
    ];
    const ids = players.map(({ id }) => id);
    const result = balanceMatchTeams(ids, players, fixedRandom, standings);
    assertLineup(result, ids, ["leader", "other"]);
  });
}

for (const [description, ids] of [
  ["the leader is absent", ["second", "third", "fourth"]],
  ["no top-three challenger is selected", ["leader", "fourth"]],
  ["only the leader is selected", ["leader"]],
]) {
  test(`uses the regular lineup and reports no matchup when ${description}`, () => {
    const regular = balanceMatchTeams(ids, topPlayers, fixedRandom);
    const optedIn = balanceMatchTeams(ids, topPlayers, fixedRandom, standings);
    assert.deepEqual(optedIn, { ...regular, leaderMatchup: "no-matchup" });
  });
}

test("uses the regular lineup when opposition conflicts with the keeper split", () => {
  const players = [
    player("leader", 10),
    player("second", 1, "ARQUERO"),
    player("third", 2, "ARQUERO"),
    player("fourth", 9),
  ];
  const ids = players.map(({ id }) => id);
  const regular = balanceMatchTeams(ids, players, fixedRandom);
  const optedIn = balanceMatchTeams(ids, players, fixedRandom, standings);

  assert.deepEqual(optedIn, { ...regular, leaderMatchup: "infeasible" });
  for (const team of [optedIn.teamAPlayerIds, optedIn.teamBPlayerIds]) {
    assert.equal(team.length, 2);
    assert.equal(team.filter((id) => id === "second" || id === "third").length, 1);
  }
});

test("chooses the lowest balance score among valid opposition lineups", () => {
  const players = [
    player("leader", 10),
    player("second", 1, "ARQUERO"),
    player("third", 2),
    player("fourth", 9),
    player("fifth", 5, "ARQUERO"),
    player("sixth", 3),
  ];
  const ids = players.map(({ id }) => id);
  const result = balanceMatchTeams(ids, players, fixedRandom, standings);
  assertLineup(result, ids, ["leader", "fifth", "sixth"]);
  assert.equal(result.teamAPlayerIds.length, 3);
  assert.equal(result.teamBPlayerIds.length, 3);
});
