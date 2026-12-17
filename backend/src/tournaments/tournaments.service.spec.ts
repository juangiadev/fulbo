import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { validate } from 'class-validator';
import {
  DisplayPreference,
  PlayerRole,
  PlayerPosicion,
  PlayerVelocidad,
  MatchStatus,
  TeamResult,
  TournamentFormat,
  TournamentType,
} from '../../../shared/src/enums';
import {
  DEFAULT_PLAYER_ABILITY,
  Match,
  Player,
  PlayerTeam,
  Team,
  Tournament,
  TournamentTeam,
  User,
} from '../database/entities';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { TournamentsService } from './tournaments.service';

type TransactionManager = {
  find: jest.Mock;
  save: jest.Mock;
};

type TransactionCallback = (manager: TransactionManager) => Promise<unknown>;

type MockRepository = {
  create: jest.MockedFunction<(value: unknown) => unknown>;
  createQueryBuilder: jest.Mock;
  delete: jest.Mock;
  find: jest.Mock;
  findOne: jest.Mock;
  manager: {
    getRepository: jest.Mock;
    transaction: jest.MockedFunction<
      (callback: TransactionCallback) => Promise<unknown>
    >;
  };
  save: jest.MockedFunction<(value: unknown) => Promise<unknown>>;
};

const createRepositoryMock = (): MockRepository => ({
  create: jest.fn((value: unknown): unknown => value),
  createQueryBuilder: jest.fn(),
  delete: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  manager: {
    getRepository: jest.fn(),
    transaction: jest.fn(),
  },
  save: jest.fn((value: unknown) => Promise.resolve(value)),
});

const createPlayer = (overrides: Partial<Player>): Player =>
  ({
    id: overrides.id ?? 'player-id',
    userId: overrides.userId ?? null,
    tournamentId: overrides.tournamentId ?? 'tournament-id',
    name: overrides.name ?? 'Player',
    nickname: overrides.nickname ?? null,
    imageUrl: overrides.imageUrl ?? null,
    favoriteTeamSlug: overrides.favoriteTeamSlug ?? null,
    displayPreference: overrides.displayPreference ?? DisplayPreference.IMAGE,
    role: overrides.role ?? PlayerRole.USER,
    ability: overrides.ability ?? null,
    injury: overrides.injury ?? null,
    misses: overrides.misses ?? 0,
    velocidad: overrides.velocidad ?? null,
    posicion: overrides.posicion ?? null,
    claimCodeHash: overrides.claimCodeHash ?? null,
    claimCodeExpiresAt: overrides.claimCodeExpiresAt ?? null,
    createdAt: overrides.createdAt ?? new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: overrides.updatedAt ?? new Date('2026-01-01T00:00:00.000Z'),
    user: overrides.user ?? null,
    tournament: overrides.tournament as Tournament,
    playerTeams: overrides.playerTeams ?? [],
  }) as Player;

const createPlayerTeam = (overrides: {
  player: Player;
  team: Team & { match: Match };
  goals: number;
  id?: string;
}): PlayerTeam =>
  ({
    id: overrides.id ?? `${overrides.player.id}-${overrides.team.id}`,
    playerId: overrides.player.id,
    teamId: overrides.team.id,
    goals: overrides.goals,
    injury: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    player: overrides.player,
    team: overrides.team,
  }) as PlayerTeam;

describe('TournamentsService', () => {
  let service: TournamentsService;
  let tournamentsRepository: MockRepository;
  let playersRepository: MockRepository;
  let usersRepository: MockRepository;
  let invitesRepository: MockRepository;
  let joinRequestsRepository: MockRepository;
  let playerTeamsRepository: MockRepository;
  let matchesRepository: MockRepository;

  beforeEach(() => {
    tournamentsRepository = createRepositoryMock();
    playersRepository = createRepositoryMock();
    usersRepository = createRepositoryMock();
    invitesRepository = createRepositoryMock();
    joinRequestsRepository = createRepositoryMock();
    playerTeamsRepository = createRepositoryMock();
    matchesRepository = createRepositoryMock();

    service = new TournamentsService(
      tournamentsRepository as never,
      playersRepository as never,
      usersRepository as never,
      invitesRepository as never,
      joinRequestsRepository as never,
      playerTeamsRepository as never,
      matchesRepository as never,
    );
  });

  describe('create tournament domain fields', () => {
    const createOwner = (): User =>
      ({
        id: 'user-1',
        auth0Id: 'auth0|owner',
        name: 'Owner',
        nickname: null,
        imageUrl: null,
        favoriteTeamSlug: null,
        displayPreference: DisplayPreference.IMAGE,
      }) as User;

    it('normalizes omitted type and format to a user tournament without format', async () => {
      const user = createOwner();
      const tournament = { id: 'tournament-1', name: 'League' } as Tournament;

      usersRepository.findOne.mockResolvedValue(user);
      tournamentsRepository.save.mockResolvedValue(tournament);
      playersRepository.save.mockImplementation((player) =>
        Promise.resolve(player),
      );

      await service.create('auth0|owner', { name: 'League' });

      expect(tournamentsRepository.create).toHaveBeenCalledWith({
        name: 'League',
        type: TournamentType.USER,
        format: null,
      });
      expect(playersRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: user.id,
          tournamentId: tournament.id,
          role: PlayerRole.OWNER,
          ability: DEFAULT_PLAYER_ABILITY,
        }),
      );
    });

    it('clears format for user tournaments even when clients send one', async () => {
      const user = createOwner();
      const tournament = { id: 'tournament-1', name: 'League' } as Tournament;

      usersRepository.findOne.mockResolvedValue(user);
      tournamentsRepository.save.mockResolvedValue(tournament);
      playersRepository.save.mockImplementation((player) =>
        Promise.resolve(player),
      );

      await service.create('auth0|owner', {
        name: 'League',
        type: TournamentType.USER,
        format: TournamentFormat.COPA,
      });

      expect(tournamentsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'League',
          type: TournamentType.USER,
          format: null,
        }),
      );
    });

    it('passes explicit team type and format through to persistence', async () => {
      const user = createOwner();
      const tournament = {
        id: 'tournament-1',
        name: 'Cup',
        type: TournamentType.TEAMS,
        format: TournamentFormat.COPA,
      } as Tournament;

      usersRepository.findOne.mockResolvedValue(user);
      tournamentsRepository.save.mockResolvedValue(tournament);
      playersRepository.save.mockImplementation((player) =>
        Promise.resolve(player),
      );

      await service.create('auth0|owner', {
        name: 'Cup',
        type: TournamentType.TEAMS,
        format: TournamentFormat.COPA,
      });

      expect(tournamentsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Cup',
          type: TournamentType.TEAMS,
          format: TournamentFormat.COPA,
        }),
      );
    });

    it('accepts user tournaments without a team format or with null format', async () => {
      const dto = new CreateTournamentDto();
      dto.name = 'League';
      dto.type = TournamentType.USER;

      await expect(validate(dto)).resolves.toHaveLength(0);

      dto.format = null;

      await expect(validate(dto)).resolves.toHaveLength(0);
    });

    it('requires team tournaments to declare a valid format', async () => {
      const missingFormatDto = new CreateTournamentDto();
      missingFormatDto.name = 'Cup';
      missingFormatDto.type = TournamentType.TEAMS;

      await expect(validate(missingFormatDto)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'format' }),
        ]),
      );

      const nullFormatDto = new CreateTournamentDto();
      nullFormatDto.name = 'Cup';
      nullFormatDto.type = TournamentType.TEAMS;
      nullFormatDto.format = null;

      await expect(validate(nullFormatDto)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'format' }),
        ]),
      );

      const invalidFormatDto = new CreateTournamentDto();
      invalidFormatDto.name = 'Cup';
      invalidFormatDto.type = TournamentType.TEAMS;
      invalidFormatDto.format = 'GROUPS' as TournamentFormat;

      await expect(validate(invalidFormatDto)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'format' }),
        ]),
      );
    });
  });

  describe('create tournament with selected source players', () => {
    const createOwner = (): User =>
      ({
        id: 'user-owner',
        auth0Id: 'auth0|owner',
        name: 'Owner',
        nickname: null,
        imageUrl: null,
        favoriteTeamSlug: null,
        displayPreference: DisplayPreference.IMAGE,
      }) as User;

    it('creates fresh selected players transactionally and skips the creator', async () => {
      const owner = createOwner();
      usersRepository.findOne.mockResolvedValue(owner);
      jest.spyOn(service, 'findActorForTournament').mockResolvedValue(
        createPlayer({
          tournamentId: 'source-1',
          role: PlayerRole.ADMIN,
        }),
      );

      const savedPlayers: Player[] = [];
      playersRepository.manager.transaction.mockImplementation((callback) => {
        const manager = {
          find: jest.fn().mockResolvedValue([
            createPlayer({
              id: 'source-owner',
              tournamentId: 'source-1',
              userId: owner.id,
              role: PlayerRole.OWNER,
            }),
            createPlayer({
              id: 'source-admin',
              tournamentId: 'source-1',
              userId: 'user-admin',
              role: PlayerRole.ADMIN,
              ability: 7,
              injury: 'Molestia',
              misses: 2,
              velocidad: PlayerVelocidad.MEDIA,
              posicion: PlayerPosicion.DEFENSIVO,
            }),
          ]),
          save: jest.fn((entity, value) => {
            if (entity === Tournament) {
              return Promise.resolve({
                id: 'target-1',
                name: 'New tournament',
              } as Tournament);
            }
            if (entity === Player) {
              const players = value as Player | Player[];
              savedPlayers.push(
                ...(Array.isArray(players) ? players : [players]),
              );
            }
            return Promise.resolve(value);
          }),
        };
        return callback(manager);
      });
      tournamentsRepository.create.mockImplementation((value) => value);
      playersRepository.create.mockImplementation((value) => value);

      await service.create('auth0|owner', {
        name: 'New tournament',
        sourceTournamentId: 'source-1',
        sourcePlayerIds: ['source-owner', 'source-admin'],
      });

      expect(savedPlayers).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            tournamentId: 'target-1',
            userId: owner.id,
            role: PlayerRole.OWNER,
          }),
          expect.objectContaining({
            tournamentId: 'target-1',
            userId: 'user-admin',
            role: PlayerRole.ADMIN,
            ability: 7,
            injury: 'Molestia',
            misses: 2,
            velocidad: PlayerVelocidad.MEDIA,
            posicion: PlayerPosicion.DEFENSIVO,
            claimCodeHash: null,
            claimCodeExpiresAt: null,
          }),
        ]),
      );
      expect(savedPlayers).toHaveLength(2);
      expect(savedPlayers).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'source-owner' }),
          expect.objectContaining({ id: 'source-admin' }),
        ]),
      );
    });

    it('rejects duplicate selections before creating a target tournament', async () => {
      usersRepository.findOne.mockResolvedValue(createOwner());

      await expect(
        service.create('auth0|owner', {
          name: 'New tournament',
          sourceTournamentId: 'source-1',
          sourcePlayerIds: ['source-player', 'source-player'],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(tournamentsRepository.save).not.toHaveBeenCalled();
    });

    it('rejects selected players that do not belong to the source tournament', async () => {
      usersRepository.findOne.mockResolvedValue(createOwner());
      jest.spyOn(service, 'findActorForTournament').mockResolvedValue(
        createPlayer({
          tournamentId: 'source-1',
          role: PlayerRole.OWNER,
        }),
      );
      playersRepository.manager.transaction.mockImplementation((callback) =>
        callback({
          find: jest.fn().mockResolvedValue([]),
          save: jest.fn(),
        }),
      );

      await expect(
        service.create('auth0|owner', {
          name: 'New tournament',
          sourceTournamentId: 'source-1',
          sourcePlayerIds: ['missing-player'],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(tournamentsRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('copy source player list', () => {
    it('returns an ordered minimal player projection to source admins', async () => {
      jest.spyOn(service, 'findActorForTournament').mockResolvedValue(
        createPlayer({
          tournamentId: 'source-1',
          role: PlayerRole.ADMIN,
        }),
      );
      playersRepository.find.mockResolvedValue([
        createPlayer({
          id: 'player-1',
          tournamentId: 'source-1',
          name: 'Ana',
          nickname: 'Ani',
          imageUrl: 'https://example.test/ana.png',
        }),
        createPlayer({
          id: 'player-2',
          tournamentId: 'source-1',
          name: 'Bruno',
          nickname: null,
          ability: 9,
        }),
      ]);

      await expect(
        service.getCopySourcePlayers('source-1', 'auth0|admin'),
      ).resolves.toEqual([
        { id: 'player-1', name: 'Ana', nickname: 'Ani' },
        { id: 'player-2', name: 'Bruno', nickname: null },
      ]);

      expect(playersRepository.find).toHaveBeenCalledWith({
        where: { tournamentId: 'source-1' },
        select: { id: true, name: true, nickname: true },
        order: { createdAt: 'ASC' },
      });
    });

    it('rejects source players who are not tournament admins', async () => {
      jest.spyOn(service, 'findActorForTournament').mockResolvedValue(
        createPlayer({
          tournamentId: 'source-1',
          role: PlayerRole.USER,
        }),
      );

      await expect(
        service.getCopySourcePlayers('source-1', 'auth0|player'),
      ).rejects.toThrow(ForbiddenException);

      expect(playersRepository.find).not.toHaveBeenCalled();
    });
  });

  it('rejects imports from the same tournament', async () => {
    await expect(
      service.importPlayers('tournament-1', 'auth0|owner', {
        sourceTournamentId: 'tournament-1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('downgrades imported owners to admins and clears guest claim data', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.OWNER }))
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.ADMIN }));

    tournamentsRepository.findOne
      .mockResolvedValueOnce({ id: 'target-1' })
      .mockResolvedValueOnce({ id: 'source-1' });

    const savedPlayers: Player[] = [];
    playersRepository.manager.transaction.mockImplementation((callback) => {
      const manager = {
        find: jest
          .fn()
          .mockResolvedValueOnce([
            createPlayer({
              id: 'source-owner',
              tournamentId: 'source-1',
              userId: 'user-owner',
              role: PlayerRole.OWNER,
            }),
            createPlayer({
              id: 'source-admin',
              tournamentId: 'source-1',
              userId: 'user-admin',
              role: PlayerRole.ADMIN,
              ability: 7,
              misses: 2,
              velocidad: PlayerVelocidad.MEDIA,
              posicion: PlayerPosicion.DEFENSIVO,
            }),
            createPlayer({
              id: 'source-guest',
              tournamentId: 'source-1',
              role: PlayerRole.USER,
              userId: null,
              claimCodeHash: 'stale-claim',
              claimCodeExpiresAt: new Date('2026-06-15T00:00:00.000Z'),
            }),
          ])
          .mockResolvedValueOnce([]),
        save: jest.fn((_entity, players: Player[]) => {
          savedPlayers.push(...players);
          return Promise.resolve(players);
        }),
      };

      return callback(manager);
    });

    await expect(
      service.importPlayers('target-1', 'auth0|owner', {
        sourceTournamentId: 'source-1',
      }),
    ).resolves.toEqual({
      importedCount: 3,
      skippedLinkedUserCount: 0,
      sourceTournamentId: 'source-1',
      targetTournamentId: 'target-1',
    });

    expect(savedPlayers).toHaveLength(3);
    expect(savedPlayers[0]).toMatchObject({
      tournamentId: 'target-1',
      userId: 'user-owner',
      role: PlayerRole.ADMIN,
      ability: null,
    });
    expect(savedPlayers[1]).toMatchObject({
      tournamentId: 'target-1',
      userId: 'user-admin',
      role: PlayerRole.ADMIN,
      ability: 7,
      misses: 2,
      velocidad: PlayerVelocidad.MEDIA,
      posicion: PlayerPosicion.DEFENSIVO,
    });
    expect(savedPlayers[2]).toMatchObject({
      tournamentId: 'target-1',
      userId: null,
      ability: null,
      claimCodeHash: null,
      claimCodeExpiresAt: null,
    });
  });

  it('skips linked users already present in the target tournament', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.ADMIN }))
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.ADMIN }));

    tournamentsRepository.findOne
      .mockResolvedValueOnce({ id: 'target-1' })
      .mockResolvedValueOnce({ id: 'source-1' });

    const savedPlayers: Player[] = [];
    playersRepository.manager.transaction.mockImplementation((callback) => {
      const manager = {
        find: jest
          .fn()
          .mockResolvedValueOnce([
            createPlayer({
              id: 'linked-source',
              tournamentId: 'source-1',
              userId: 'user-1',
            }),
            createPlayer({
              id: 'guest-source',
              tournamentId: 'source-1',
              userId: null,
              name: 'Guest clone',
            }),
          ])
          .mockResolvedValueOnce([
            createPlayer({
              id: 'target-existing',
              tournamentId: 'target-1',
              userId: 'user-1',
            }),
          ]),
        save: jest.fn((_entity, players: Player[]) => {
          savedPlayers.push(...players);
          return Promise.resolve(players);
        }),
      };

      return callback(manager);
    });

    await expect(
      service.importPlayers('target-1', 'auth0|owner', {
        sourceTournamentId: 'source-1',
      }),
    ).resolves.toEqual({
      importedCount: 1,
      skippedLinkedUserCount: 1,
      sourceTournamentId: 'source-1',
      targetTournamentId: 'target-1',
    });

    expect(savedPlayers).toHaveLength(1);
    expect(savedPlayers[0]).toMatchObject({
      tournamentId: 'target-1',
      userId: null,
      name: 'Guest clone',
    });
  });

  it('returns a null leaderTeamId for user tournament summaries without standings', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValue(
        createPlayer({ role: PlayerRole.OWNER, tournamentId: 'tournament-1' }),
      );

    tournamentsRepository.findOne.mockResolvedValue({
      id: 'tournament-1',
      type: TournamentType.USER,
      format: null,
    } as Tournament);
    playersRepository.find.mockResolvedValue([]);
    matchesRepository.find.mockResolvedValue([]);

    await expect(
      service.getSummary('tournament-1', 'auth0|owner'),
    ).resolves.toEqual({
      tournamentId: 'tournament-1',
      standings: [],
      leaderPlayerId: null,
      leaderTeamId: null,
      topScorerPlayerId: null,
      scorerRanking: [],
    });
  });

  it('builds Liga standings from tournament teams and total goals', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValue(
        createPlayer({ role: PlayerRole.OWNER, tournamentId: 'tournament-1' }),
      );

    tournamentsRepository.findOne.mockResolvedValue({
      id: 'tournament-1',
      type: TournamentType.TEAMS,
      format: TournamentFormat.LIGA,
    } as Tournament);

    const tournamentTeams = [
      {
        id: 'team-a',
        tournamentId: 'tournament-1',
        name: 'Equipo A',
        imageUrl: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        id: 'team-b',
        tournamentId: 'tournament-1',
        name: 'Equipo B',
        imageUrl: null,
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    ] as TournamentTeam[];

    matchesRepository.manager.getRepository.mockReturnValue({
      find: jest.fn().mockResolvedValue(tournamentTeams),
    });
    matchesRepository.find.mockResolvedValue([
      {
        id: 'match-1',
        matchday: 1,
        kickoffAt: new Date('2026-02-01T00:00:00.000Z'),
        status: MatchStatus.FINISHED,
        teams: [
          { tournamentTeamId: 'team-a', goals: 3 } as Team,
          { tournamentTeamId: 'team-b', goals: 1 } as Team,
        ],
      } as Match,
    ]);

    await expect(
      service.getSummary('tournament-1', 'auth0|owner'),
    ).resolves.toMatchObject({
      tournamentId: 'tournament-1',
      leaderPlayerId: null,
      leaderTeamId: 'team-a',
      topScorerPlayerId: null,
      standings: [
        {
          tournamentTeamId: 'team-a',
          displayName: 'Equipo A',
          points: 3,
          goals: 3,
          goalsFor: 3,
          goalsAgainst: 1,
          win: 1,
          draw: 0,
          loose: 0,
          matchesPlayed: 1,
          position: 1,
          recentForm: [expect.objectContaining({ result: TeamResult.WINNER })],
        },
        {
          tournamentTeamId: 'team-b',
          displayName: 'Equipo B',
          points: 0,
          goals: 1,
          goalsFor: 1,
          goalsAgainst: 3,
          win: 0,
          draw: 0,
          loose: 1,
          matchesPlayed: 1,
          position: 2,
          recentForm: [expect.objectContaining({ result: TeamResult.LOSER })],
        },
      ],
    });
  });

  it('builds Liga scorer ranking from finished historical player appearances', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValue(
        createPlayer({ role: PlayerRole.OWNER, tournamentId: 'tournament-1' }),
      );

    tournamentsRepository.findOne.mockResolvedValue({
      id: 'tournament-1',
      type: TournamentType.TEAMS,
      format: TournamentFormat.LIGA,
    } as Tournament);

    const tournamentTeams = [
      {
        id: 'team-a',
        tournamentId: 'tournament-1',
        name: 'Equipo A',
        imageUrl: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        id: 'team-b',
        tournamentId: 'tournament-1',
        name: 'Equipo B',
        imageUrl: null,
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    ] as TournamentTeam[];

    const activeScorer = createPlayer({
      id: 'player-active',
      name: 'Zeta Active',
      imageUrl: 'https://example.test/zeta.png',
      tournamentId: 'tournament-1',
      tournamentTeamId: 'team-a',
    });
    const historicalScorer = createPlayer({
      id: 'player-historical',
      name: 'Alpha Historical',
      imageUrl: 'https://example.test/alpha.png',
      tournamentId: 'tournament-1',
      tournamentTeamId: null,
    });
    const zeroGoalParticipant = createPlayer({
      id: 'player-zero',
      name: 'Zero Participant',
      tournamentId: 'tournament-1',
      tournamentTeamId: 'team-b',
    });
    const unfinishedOnly = createPlayer({
      id: 'player-unfinished',
      name: 'Unfinished Goals',
      tournamentId: 'tournament-1',
    });

    const finishedMatchOne = {
      id: 'match-1',
      matchday: 1,
      kickoffAt: new Date('2026-02-01T00:00:00.000Z'),
      status: MatchStatus.FINISHED,
      tournamentId: 'tournament-1',
    } as Match;
    const finishedMatchTwo = {
      id: 'match-2',
      matchday: 2,
      kickoffAt: new Date('2026-02-08T00:00:00.000Z'),
      status: MatchStatus.FINISHED,
      tournamentId: 'tournament-1',
    } as Match;
    const pendingMatch = {
      id: 'match-3',
      matchday: 3,
      kickoffAt: new Date('2026-02-15T00:00:00.000Z'),
      status: MatchStatus.PENDING,
      tournamentId: 'tournament-1',
    } as Match;

    const teamAOne = {
      id: 'team-a-match-1',
      matchId: finishedMatchOne.id,
      tournamentTeamId: 'team-a',
      goals: 3,
      match: finishedMatchOne,
    } as Team & { match: Match };
    const teamBOne = {
      id: 'team-b-match-1',
      matchId: finishedMatchOne.id,
      tournamentTeamId: 'team-b',
      goals: 1,
      match: finishedMatchOne,
    } as Team & { match: Match };
    const teamATwo = {
      id: 'team-a-match-2',
      matchId: finishedMatchTwo.id,
      tournamentTeamId: 'team-a',
      goals: 1,
      match: finishedMatchTwo,
    } as Team & { match: Match };
    const teamAUnfinished = {
      id: 'team-a-match-3',
      matchId: pendingMatch.id,
      tournamentTeamId: 'team-a',
      goals: 9,
      match: pendingMatch,
    } as Team & { match: Match };

    matchesRepository.manager.getRepository.mockReturnValue({
      find: jest.fn().mockResolvedValue(tournamentTeams),
    });
    matchesRepository.find.mockResolvedValue([
      {
        ...finishedMatchOne,
        teams: [teamAOne, teamBOne],
      },
      {
        ...finishedMatchTwo,
        teams: [teamATwo, { ...teamBOne, id: 'team-b-match-2', goals: 0 }],
      },
    ]);
    playerTeamsRepository.find.mockResolvedValue([
      createPlayerTeam({ player: activeScorer, team: teamAOne, goals: 2 }),
      createPlayerTeam({ player: activeScorer, team: teamATwo, goals: 1 }),
      createPlayerTeam({
        player: historicalScorer,
        team: teamBOne,
        goals: 3,
      }),
      createPlayerTeam({
        player: zeroGoalParticipant,
        team: teamBOne,
        goals: 0,
      }),
      createPlayerTeam({
        player: unfinishedOnly,
        team: teamAUnfinished,
        goals: 9,
      }),
    ]);

    await expect(
      service.getSummary('tournament-1', 'auth0|owner'),
    ).resolves.toMatchObject({
      tournamentId: 'tournament-1',
      topScorerPlayerId: 'player-historical',
      scorerRanking: [
        {
          position: 1,
          playerId: 'player-historical',
          name: 'Alpha Historical',
          imageUrl: 'https://example.test/alpha.png',
          goals: 3,
          matchesPlayed: 1,
        },
        {
          position: 2,
          playerId: 'player-active',
          name: 'Zeta Active',
          imageUrl: 'https://example.test/zeta.png',
          goals: 3,
          matchesPlayed: 2,
        },
      ],
    });
  });

  it('orders Liga scorer ties by player name and id deterministically', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValue(
        createPlayer({ role: PlayerRole.OWNER, tournamentId: 'tournament-1' }),
      );

    tournamentsRepository.findOne.mockResolvedValue({
      id: 'tournament-1',
      type: TournamentType.TEAMS,
      format: TournamentFormat.LIGA,
    } as Tournament);

    matchesRepository.manager.getRepository.mockReturnValue({
      find: jest.fn().mockResolvedValue([]),
    });
    matchesRepository.find.mockResolvedValue([]);

    const match = {
      id: 'match-1',
      matchday: 1,
      kickoffAt: new Date('2026-02-01T00:00:00.000Z'),
      status: MatchStatus.FINISHED,
      tournamentId: 'tournament-1',
    } as Match;
    const team = {
      id: 'team-match-1',
      matchId: match.id,
      tournamentTeamId: 'team-a',
      goals: 6,
      match,
    } as Team & { match: Match };

    const beta = createPlayer({
      id: 'player-beta',
      name: 'Beta',
      tournamentId: 'tournament-1',
    });
    const alphaLaterId = createPlayer({
      id: 'player-z-alpha',
      name: 'Alpha',
      tournamentId: 'tournament-1',
    });
    const alphaEarlierId = createPlayer({
      id: 'player-a-alpha',
      name: 'Alpha',
      tournamentId: 'tournament-1',
    });

    playerTeamsRepository.find.mockResolvedValue([
      createPlayerTeam({ player: beta, team, goals: 2 }),
      createPlayerTeam({ player: alphaLaterId, team, goals: 2 }),
      createPlayerTeam({ player: alphaEarlierId, team, goals: 2 }),
    ]);

    await expect(
      service.getSummary('tournament-1', 'auth0|owner'),
    ).resolves.toMatchObject({
      topScorerPlayerId: 'player-a-alpha',
      scorerRanking: [
        expect.objectContaining({ position: 1, playerId: 'player-a-alpha' }),
        expect.objectContaining({ position: 2, playerId: 'player-z-alpha' }),
        expect.objectContaining({ position: 3, playerId: 'player-beta' }),
      ],
    });
  });

  it('rejects imports when the actor is not owner or admin in both tournaments', async () => {
    jest
      .spyOn(service, 'findActorForTournament')
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.OWNER }))
      .mockResolvedValueOnce(createPlayer({ role: PlayerRole.USER }));

    tournamentsRepository.findOne
      .mockResolvedValueOnce({ id: 'target-1' })
      .mockResolvedValueOnce({ id: 'source-1' });

    await expect(
      service.importPlayers('target-1', 'auth0|owner', {
        sourceTournamentId: 'source-1',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
