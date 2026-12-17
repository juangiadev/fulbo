import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import type {
  ImportTournamentPlayersRequest,
  ImportTournamentPlayersResult,
} from '../../../shared/src/contracts';
import {
  DisplayPreference,
  MatchStatus,
  PlayerRole,
  TeamResult,
  TournamentFormat,
  TournamentType,
} from '../../../shared/src/enums';
import { PRIVATE_PLAYER_FIELDS } from '../../../shared/src/player-private-fields';
import { In, Repository } from 'typeorm';
import {
  DEFAULT_PLAYER_ABILITY,
  Match,
  Player,
  PlayerTeam,
  Team,
  Tournament,
  TournamentInvite,
  TournamentJoinRequest,
  TournamentTeam,
  User,
} from '../database/entities';
import { JoinRequestStatus } from '../database/entities/tournament-join-request.entity';
import { assertTournamentOwner } from '../common/player-role.utils';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { JoinTournamentDto } from './dto/join-tournament.dto';
import { LinkJoinRequestDto } from './dto/link-join-request.dto';
import { UpdateTournamentDto } from './dto/update-tournament.dto';

@Injectable()
export class TournamentsService {
  constructor(
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    @InjectRepository(Player)
    private readonly playersRepository: Repository<Player>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(TournamentInvite)
    private readonly invitesRepository: Repository<TournamentInvite>,
    @InjectRepository(TournamentJoinRequest)
    private readonly joinRequestsRepository: Repository<TournamentJoinRequest>,
    @InjectRepository(PlayerTeam)
    private readonly playerTeamsRepository: Repository<PlayerTeam>,
    @InjectRepository(Match)
    private readonly matchesRepository: Repository<Match>,
  ) {}

  async create(auth0Id: string, dto: CreateTournamentDto): Promise<Tournament> {
    const user = await this.getUserFromAuth0(auth0Id);
    const { sourceTournamentId, sourcePlayerIds, ...tournamentDto } = dto;
    const type = tournamentDto.type ?? TournamentType.USER;
    if (type === TournamentType.TEAMS && !tournamentDto.format) {
      throw new BadRequestException('Team tournaments require a format');
    }

    const tournamentValues = {
      ...tournamentDto,
      type,
      format: type === TournamentType.TEAMS ? tournamentDto.format : null,
    };

    if (!sourceTournamentId && !sourcePlayerIds?.length) {
      const tournament = await this.tournamentsRepository.save(
        this.tournamentsRepository.create(tournamentValues),
      );

      await this.playersRepository.save(
        this.playersRepository.create({
          userId: user.id,
          tournamentId: tournament.id,
          role: PlayerRole.OWNER,
          name: user.name,
          nickname: user.nickname,
          imageUrl: user.imageUrl,
          favoriteTeamSlug: user.favoriteTeamSlug,
          displayPreference: user.displayPreference,
          ability: DEFAULT_PLAYER_ABILITY,
        }),
      );

      return tournament;
    }

    if (!sourceTournamentId || !sourcePlayerIds?.length) {
      throw new BadRequestException(
        'A source tournament and at least one player are required for copying',
      );
    }

    if (new Set(sourcePlayerIds).size !== sourcePlayerIds.length) {
      throw new BadRequestException('Selected source players must be unique');
    }

    const sourceActor = await this.findActorForTournament(
      sourceTournamentId,
      auth0Id,
    );
    this.assertTournamentAdmin(sourceActor);

    return this.playersRepository.manager.transaction(async (manager) => {
      const sourcePlayers = await manager.find(Player, {
        where: {
          tournamentId: sourceTournamentId,
          id: In(sourcePlayerIds),
        },
      });
      if (sourcePlayers.length !== sourcePlayerIds.length) {
        throw new BadRequestException(
          'Every selected player must belong to the source tournament',
        );
      }

      const tournament = await manager.save(
        Tournament,
        this.tournamentsRepository.create(tournamentValues),
      );
      const owner = this.playersRepository.create({
        userId: user.id,
        tournamentId: tournament.id,
        role: PlayerRole.OWNER,
        name: user.name,
        nickname: user.nickname,
        imageUrl: user.imageUrl,
        favoriteTeamSlug: user.favoriteTeamSlug,
        displayPreference: user.displayPreference,
        ability: DEFAULT_PLAYER_ABILITY,
      });
      await manager.save(Player, owner);

      const existingUserIds = new Set([user.id]);
      const copiedPlayers = sourcePlayers.flatMap((player) => {
        if (player.userId && existingUserIds.has(player.userId)) {
          return [];
        }

        if (player.userId) {
          existingUserIds.add(player.userId);
        }

        return [
          this.playersRepository.create({
            userId: player.userId,
            tournamentId: tournament.id,
            name: player.name,
            nickname: player.nickname,
            imageUrl: player.imageUrl,
            favoriteTeamSlug: player.favoriteTeamSlug,
            displayPreference: player.displayPreference,
            role:
              player.role === PlayerRole.OWNER ? PlayerRole.ADMIN : player.role,
            ability: player.ability,
            injury: player.injury,
            misses: player.misses,
            velocidad: player.velocidad,
            posicion: player.posicion,
            claimCodeHash: null,
            claimCodeExpiresAt: null,
          }),
        ];
      });

      if (copiedPlayers.length > 0) {
        await manager.save(Player, copiedPlayers);
      }

      return tournament;
    });
  }

  async getCopySourcePlayers(
    tournamentId: string,
    auth0Id: string,
  ): Promise<Array<{ id: string; name: string; nickname: string | null }>> {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    this.assertTournamentAdmin(actor);

    const players = await this.playersRepository.find({
      where: { tournamentId },
      select: { id: true, name: true, nickname: true },
      order: { createdAt: 'ASC' },
    });

    return players.map((player) => ({
      id: player.id,
      name: player.name,
      nickname: player.nickname,
    }));
  }

  async findAll(auth0Id: string): Promise<Tournament[]> {
    const user = await this.getUserFromAuth0(auth0Id);

    const memberTournaments = await this.tournamentsRepository
      .createQueryBuilder('tournament')
      .innerJoin('tournament.players', 'player', 'player.userId = :userId', {
        userId: user.id,
      })
      .orderBy('tournament.createdAt', 'DESC')
      .getMany();

    const pendingRequests = await this.joinRequestsRepository.find({
      where: { userId: user.id, status: JoinRequestStatus.PENDING },
      relations: { tournament: true },
      order: { createdAt: 'DESC' },
    });

    const byTournamentId = new Map<string, Tournament>();

    memberTournaments.forEach((tournament) => {
      byTournamentId.set(tournament.id, {
        ...tournament,
        membershipStatus: 'MEMBER',
      } as Tournament);
    });

    pendingRequests.forEach((request) => {
      if (!byTournamentId.has(request.tournamentId)) {
        byTournamentId.set(request.tournamentId, {
          ...request.tournament,
          membershipStatus: 'PENDING',
        } as Tournament);
      }
    });

    return Array.from(byTournamentId.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async findOne(id: string, auth0Id: string): Promise<Tournament> {
    const actor = await this.findActorForTournament(id, auth0Id);

    const tournament = await this.tournamentsRepository.findOne({
      where: { id },
      relations: { players: true, matches: true },
    });

    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    tournament.players = tournament.players.map((player) =>
      this.canViewPrivatePlayerFields(actor, player, tournament)
        ? player
        : this.redactPrivatePlayerFields(player),
    );

    return tournament;
  }

  async importPlayers(
    targetTournamentId: string,
    auth0Id: string,
    dto: ImportTournamentPlayersRequest,
  ): Promise<ImportTournamentPlayersResult> {
    if (targetTournamentId === dto.sourceTournamentId) {
      throw new BadRequestException(
        'Source and target tournaments must be different',
      );
    }

    const [targetTournament, sourceTournament] = await Promise.all([
      this.getTournamentOrThrow(targetTournamentId),
      this.getTournamentOrThrow(dto.sourceTournamentId),
    ]);

    const [targetActor, sourceActor] = await Promise.all([
      this.findActorForTournament(targetTournament.id, auth0Id),
      this.findActorForTournament(sourceTournament.id, auth0Id),
    ]);

    this.assertTournamentAdmin(targetActor);
    this.assertTournamentAdmin(sourceActor);

    return this.playersRepository.manager.transaction(async (manager) => {
      const [sourcePlayers, targetPlayers] = await Promise.all([
        manager.find(Player, {
          where: { tournamentId: sourceTournament.id },
          order: { createdAt: 'ASC' },
        }),
        manager.find(Player, {
          where: { tournamentId: targetTournament.id },
        }),
      ]);

      const existingUserIds = new Set(
        targetPlayers
          .map((player) => player.userId)
          .filter((userId): userId is string => Boolean(userId)),
      );
      let skippedLinkedUserCount = 0;

      const importedPlayers = sourcePlayers.flatMap((player) => {
        if (player.userId && existingUserIds.has(player.userId)) {
          skippedLinkedUserCount += 1;
          return [];
        }

        if (player.userId) {
          existingUserIds.add(player.userId);
        }

        return [
          this.playersRepository.create({
            userId: player.userId,
            tournamentId: targetTournament.id,
            name: player.name,
            nickname: player.nickname,
            imageUrl: player.imageUrl,
            favoriteTeamSlug: player.favoriteTeamSlug,
            displayPreference: player.displayPreference,
            role:
              player.role === PlayerRole.OWNER ? PlayerRole.ADMIN : player.role,
            ability: player.ability,
            injury: player.injury,
            misses: player.misses,
            velocidad: player.velocidad,
            posicion: player.posicion,
            claimCodeHash: null,
            claimCodeExpiresAt: null,
          }),
        ];
      });

      if (importedPlayers.length > 0) {
        await manager.save(Player, importedPlayers);
      }

      return {
        targetTournamentId: targetTournament.id,
        sourceTournamentId: sourceTournament.id,
        importedCount: importedPlayers.length,
        skippedLinkedUserCount,
      };
    });
  }

  private canViewPrivatePlayerFields(
    actor: Player,
    target: Player,
    tournament: Tournament,
  ): boolean {
    if (actor.role === PlayerRole.OWNER) {
      return true;
    }

    return Boolean(
      actor.role === PlayerRole.ADMIN &&
      (tournament.format !== TournamentFormat.LIGA ||
        actor.tournamentTeamId === target.tournamentTeamId),
    );
  }

  private redactPrivatePlayerFields(player: Player): Player {
    const response = { ...player } as Record<string, unknown>;
    for (const field of PRIVATE_PLAYER_FIELDS) {
      delete response[field];
    }
    // SAFETY: redaction only removes private fields from a complete Player.
    return response as unknown as Player;
  }

  async update(
    id: string,
    auth0Id: string,
    dto: UpdateTournamentDto,
  ): Promise<Tournament> {
    const actor = await this.findActorForTournament(id, auth0Id);
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      throw new ForbiddenException(
        'Only owner or admins can update tournaments',
      );
    }

    const tournament = await this.findOne(id, auth0Id);
    Object.assign(tournament, dto);
    return this.tournamentsRepository.save(tournament);
  }

  async remove(id: string, auth0Id: string): Promise<void> {
    const actor = await this.findActorForTournament(id, auth0Id);
    assertTournamentOwner(actor);
    await this.tournamentsRepository.delete({ id });
  }

  async findActorForTournament(
    tournamentId: string,
    auth0Id: string,
  ): Promise<Player> {
    const player = await this.playersRepository
      .createQueryBuilder('player')
      .innerJoinAndSelect('player.user', 'user')
      .where('player.tournamentId = :tournamentId', { tournamentId })
      .andWhere('user.auth0Id = :auth0Id', { auth0Id })
      .getOne();

    if (!player) {
      throw new ForbiddenException('You are not a member of this tournament');
    }

    return player;
  }

  async regenerateInviteCode(tournamentId: string, auth0Id: string) {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      throw new ForbiddenException(
        'Only owner or admins can manage invite codes',
      );
    }

    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
    });
    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    const code = this.generateToken();
    const invite = await this.invitesRepository.findOne({
      where: { tournamentId },
    });

    const upserted = this.invitesRepository.create({
      id: invite?.id,
      tournamentId,
      codeHash: this.hashToken(code),
      expiresAt: this.expirationIn7Days(),
    });

    const saved = await this.invitesRepository.save(upserted);
    return { code, expiresAt: saved.expiresAt };
  }

  async getInviteMeta(tournamentId: string, auth0Id: string) {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      throw new ForbiddenException(
        'Only owner or admins can view invite metadata',
      );
    }

    const invite = await this.invitesRepository.findOne({
      where: { tournamentId },
    });
    return {
      expiresAt: invite?.expiresAt ?? null,
    };
  }

  async joinByTournamentCode(auth0Id: string, dto: JoinTournamentDto) {
    const user = await this.getUserFromAuth0(auth0Id);
    const tokenHash = this.hashToken(dto.code);

    const invite = await this.invitesRepository.findOne({
      where: { codeHash: tokenHash },
    });
    if (!invite || invite.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired tournament code');
    }

    const existingPlayer = await this.playersRepository.findOne({
      where: { tournamentId: invite.tournamentId, userId: user.id },
    });

    if (existingPlayer) {
      throw new BadRequestException(
        'You are already a member of this tournament',
      );
    }

    const existingPending = await this.joinRequestsRepository.findOne({
      where: {
        tournamentId: invite.tournamentId,
        userId: user.id,
        status: JoinRequestStatus.PENDING,
      },
    });

    if (!existingPending) {
      await this.joinRequestsRepository.save(
        this.joinRequestsRepository.create({
          tournamentId: invite.tournamentId,
          userId: user.id,
          status: JoinRequestStatus.PENDING,
        }),
      );
    }

    return {
      tournamentId: invite.tournamentId,
      status: 'PENDING',
    };
  }

  async getJoinRequests(tournamentId: string, auth0Id: string) {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      throw new ForbiddenException(
        'Only owner or admins can view join requests',
      );
    }

    const requests = await this.joinRequestsRepository.find({
      where: { tournamentId, status: JoinRequestStatus.PENDING },
      relations: { user: true },
      order: { createdAt: 'ASC' },
    });

    return requests.map((request) => ({
      id: request.id,
      userId: request.userId,
      user: {
        id: request.user.id,
        name: request.user.name,
        email: request.user.email,
      },
      createdAt: request.createdAt,
    }));
  }

  async linkJoinRequest(
    tournamentId: string,
    requestId: string,
    auth0Id: string,
    dto: LinkJoinRequestDto,
  ) {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      throw new ForbiddenException(
        'Only owner or admins can link join requests',
      );
    }

    const request = await this.joinRequestsRepository.findOne({
      where: { id: requestId, tournamentId, status: JoinRequestStatus.PENDING },
      relations: { user: true },
    });

    if (!request) {
      throw new NotFoundException('Join request not found');
    }

    const player = await this.playersRepository.findOne({
      where: { id: dto.playerId, tournamentId },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    if (player.userId) {
      throw new BadRequestException('Selected player is already linked');
    }

    const existing = await this.playersRepository.findOne({
      where: { tournamentId, userId: request.userId },
    });

    if (existing) {
      throw new BadRequestException(
        'User already has a player in this tournament',
      );
    }

    player.userId = request.userId;
    player.claimCodeHash = null;
    player.claimCodeExpiresAt = null;
    this.fillPlayerProfileFromUser(player, request.user);
    await this.playersRepository.save(player);

    request.status = JoinRequestStatus.APPROVED;
    await this.joinRequestsRepository.save(request);

    return { success: true };
  }

  async removeJoinRequest(
    tournamentId: string,
    requestId: string,
    auth0Id: string,
  ): Promise<void> {
    const actor = await this.findActorForTournament(tournamentId, auth0Id);
    assertTournamentOwner(actor);

    const request = await this.joinRequestsRepository.findOne({
      where: { id: requestId, tournamentId, status: JoinRequestStatus.PENDING },
    });

    if (!request) {
      throw new NotFoundException('Join request not found');
    }

    await this.joinRequestsRepository.delete({ id: request.id });
  }

  async getSummary(tournamentId: string, auth0Id: string) {
    await this.findActorForTournament(tournamentId, auth0Id);

    const tournament = await this.getTournamentOrThrow(tournamentId);
    if (
      tournament.type === TournamentType.TEAMS &&
      tournament.format === TournamentFormat.LIGA
    ) {
      return this.getTeamLigaSummary(tournamentId);
    }

    const players = await this.playersRepository.find({
      where: { tournamentId },
    });
    const matches = await this.matchesRepository.find({
      where: { tournamentId },
    });
    const finishedMatches = matches.filter(
      (match) => match.status === MatchStatus.FINISHED,
    );
    const matchIds = finishedMatches.map((match) => match.id);

    if (players.length === 0) {
      return {
        tournamentId,
        standings: [],
        leaderPlayerId: null,
        leaderTeamId: null,
        topScorerPlayerId: null,
        scorerRanking: [],
      };
    }

    const statsByPlayerId = new Map<
      string,
      {
        playerId: string;
        displayName: string;
        mvp: number;
        points: number;
        goals: number;
        win: number;
        draw: number;
        loose: number;
        matchesPlayed: number;
        recentForm: Array<{
          matchId: string;
          matchday: number;
          kickoffAt: string;
          result: TeamResult;
        }>;
      }
    >();

    players.forEach((player) => {
      statsByPlayerId.set(player.id, {
        playerId: player.id,
        displayName: player.nickname ?? player.name,
        mvp: 0,
        points: 0,
        goals: 0,
        win: 0,
        draw: 0,
        loose: 0,
        matchesPlayed: 0,
        recentForm: [],
      });
    });

    const mvpByPlayerId = finishedMatches.reduce<Map<string, number>>(
      (accumulator, match) => {
        if (!match.mvpPlayerId) {
          return accumulator;
        }

        accumulator.set(
          match.mvpPlayerId,
          (accumulator.get(match.mvpPlayerId) ?? 0) + 1,
        );
        return accumulator;
      },
      new Map<string, number>(),
    );

    mvpByPlayerId.forEach((mvpCount, playerId) => {
      const stats = statsByPlayerId.get(playerId);
      if (stats) {
        stats.mvp = mvpCount;
      }
    });

    if (matchIds.length > 0) {
      const rows = await this.playerTeamsRepository
        .createQueryBuilder('pt')
        .innerJoinAndSelect('pt.team', 'team')
        .innerJoinAndSelect('team.match', 'match')
        .where('match.tournamentId = :tournamentId', { tournamentId })
        .andWhere('match.status = :status', { status: MatchStatus.FINISHED })
        .orderBy('match.kickoffAt', 'DESC')
        .addOrderBy('match.createdAt', 'DESC')
        .getMany();

      const teamGoalsByTeamId = new Map<string, number>();
      const teamIdsByMatchId = new Map<string, Set<string>>();

      rows.forEach((row) => {
        teamGoalsByTeamId.set(
          row.teamId,
          (teamGoalsByTeamId.get(row.teamId) ?? 0) + row.goals,
        );

        if (!teamIdsByMatchId.has(row.team.matchId)) {
          teamIdsByMatchId.set(row.team.matchId, new Set());
        }
        teamIdsByMatchId.get(row.team.matchId)?.add(row.teamId);
      });

      const teamResultByTeamId = new Map<string, TeamResult>();

      teamIdsByMatchId.forEach((teamIdsSet) => {
        const teamIds = Array.from(teamIdsSet);
        if (teamIds.length < 2) {
          teamIds.forEach((teamId) => {
            teamResultByTeamId.set(teamId, TeamResult.PENDING);
          });
          return;
        }

        const [teamAId, teamBId] = teamIds;
        const teamAGoals = teamGoalsByTeamId.get(teamAId) ?? 0;
        const teamBGoals = teamGoalsByTeamId.get(teamBId) ?? 0;

        if (teamAGoals > teamBGoals) {
          teamResultByTeamId.set(teamAId, TeamResult.WINNER);
          teamResultByTeamId.set(teamBId, TeamResult.LOSER);
          return;
        }

        if (teamBGoals > teamAGoals) {
          teamResultByTeamId.set(teamAId, TeamResult.LOSER);
          teamResultByTeamId.set(teamBId, TeamResult.WINNER);
          return;
        }

        teamResultByTeamId.set(teamAId, TeamResult.DRAW);
        teamResultByTeamId.set(teamBId, TeamResult.DRAW);
      });

      const matchesCountByPlayer = new Map<string, Set<string>>();

      rows.forEach((row) => {
        const stats = statsByPlayerId.get(row.playerId);
        if (!stats) {
          return;
        }

        stats.goals += row.goals;

        const team = row.team;
        const teamResult = teamResultByTeamId.get(team.id) ?? team.result;

        if (teamResult === TeamResult.WINNER) {
          stats.points += 3;
          stats.win += 1;
        }
        if (teamResult === TeamResult.DRAW) {
          stats.points += 1;
          stats.draw += 1;
        }
        if (teamResult === TeamResult.LOSER) {
          stats.loose += 1;
        }

        if (!matchesCountByPlayer.has(row.playerId)) {
          matchesCountByPlayer.set(row.playerId, new Set());
        }
        matchesCountByPlayer.get(row.playerId)?.add(team.matchId);

        if (stats.recentForm.length < 5) {
          stats.recentForm.push({
            matchId: team.matchId,
            matchday: team.match.matchday,
            kickoffAt: team.match.kickoffAt.toISOString(),
            result: teamResult,
          });
        }
      });

      matchesCountByPlayer.forEach((matchSet, playerId) => {
        const stats = statsByPlayerId.get(playerId);
        if (stats) {
          stats.matchesPlayed = matchSet.size;
        }
      });
    }

    const ordered = Array.from(statsByPlayerId.values()).sort((a, b) => {
      if (b.points !== a.points) {
        return b.points - a.points;
      }
      if (b.goals !== a.goals) {
        return b.goals - a.goals;
      }
      return b.matchesPlayed - a.matchesPlayed;
    });

    const standings = ordered.map((row, index) => ({
      ...row,
      position: index + 1,
    }));
    const leader = standings[0] ?? null;

    const topScorer = standings.reduce<(typeof standings)[number] | null>(
      (best, current) => {
        if (!best) {
          return current;
        }
        if (current.goals > best.goals) {
          return current;
        }
        if (current.goals === best.goals && current.position < best.position) {
          return current;
        }
        return best;
      },
      null,
    );

    return {
      tournamentId,
      standings,
      leaderPlayerId: leader?.playerId ?? null,
      leaderTeamId: null,
      topScorerPlayerId: topScorer?.playerId ?? null,
      scorerRanking: [],
    };
  }

  private async getTeamLigaSummary(tournamentId: string) {
    const tournamentTeams = await this.matchesRepository.manager
      .getRepository(TournamentTeam)
      .find({ where: { tournamentId }, order: { createdAt: 'ASC' } });

    const statsByTeamId = new Map(
      tournamentTeams.map((team) => [
        team.id,
        {
          playerId: team.id,
          tournamentTeamId: team.id,
          displayName: team.name,
          imageUrl: team.imageUrl,
          mvp: 0,
          points: 0,
          goals: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          win: 0,
          draw: 0,
          loose: 0,
          matchesPlayed: 0,
          recentForm: [] as Array<{
            matchId: string;
            matchday: number;
            kickoffAt: string;
            result: TeamResult;
          }>,
        },
      ]),
    );

    const finishedMatches = await this.matchesRepository.find({
      where: { tournamentId, status: MatchStatus.FINISHED },
      relations: { teams: true },
      order: { kickoffAt: 'DESC', createdAt: 'DESC' },
    });

    finishedMatches.forEach((match) => {
      const matchTeams = match.teams
        .filter((team): team is Team & { tournamentTeamId: string } =>
          Boolean(team.tournamentTeamId),
        )
        .slice(0, 2);

      if (matchTeams.length < 2) {
        return;
      }

      const [teamA, teamB] = matchTeams;
      const teamAStats = statsByTeamId.get(teamA.tournamentTeamId);
      const teamBStats = statsByTeamId.get(teamB.tournamentTeamId);
      if (!teamAStats || !teamBStats) {
        return;
      }

      const teamAGoals = teamA.goals ?? 0;
      const teamBGoals = teamB.goals ?? 0;
      const teamAResult = this.resolveTeamResult(teamAGoals, teamBGoals);
      const teamBResult = this.resolveTeamResult(teamBGoals, teamAGoals);

      this.applyTeamLigaMatchStats(
        teamAStats,
        match,
        teamAGoals,
        teamBGoals,
        teamAResult,
      );
      this.applyTeamLigaMatchStats(
        teamBStats,
        match,
        teamBGoals,
        teamAGoals,
        teamBResult,
      );
    });

    const standings = Array.from(statsByTeamId.values())
      .sort((a, b) => {
        if (b.points !== a.points) {
          return b.points - a.points;
        }
        if (b.goalsFor !== a.goalsFor) {
          return b.goalsFor - a.goalsFor;
        }
        if (b.goalsAgainst !== a.goalsAgainst) {
          return a.goalsAgainst - b.goalsAgainst;
        }
        return a.displayName.localeCompare(b.displayName);
      })
      .map((row, index) => ({ ...row, position: index + 1 }));

    const scorerRanking = await this.getTeamLigaScorerRanking(tournamentId);

    return {
      tournamentId,
      standings,
      leaderPlayerId: null,
      leaderTeamId: standings[0]?.playerId ?? null,
      topScorerPlayerId: scorerRanking[0]?.playerId ?? null,
      scorerRanking,
    };
  }

  private async getTeamLigaScorerRanking(tournamentId: string) {
    const scorerRows =
      (await this.playerTeamsRepository.find({
        where: {
          team: {
            match: {
              tournamentId,
              status: MatchStatus.FINISHED,
            },
          },
        },
        relations: {
          player: true,
          team: {
            match: true,
          },
        },
      })) ?? [];

    const scorersByPlayerId = new Map<
      string,
      {
        playerId: string;
        name: string;
        imageUrl: string | null;
        goals: number;
        matchesPlayed: number;
      }
    >();

    scorerRows.forEach((row) => {
      const player = row.player;
      const match = row.team?.match;
      if (
        !player ||
        match?.tournamentId !== tournamentId ||
        match.status !== MatchStatus.FINISHED
      ) {
        return;
      }

      const existing = scorersByPlayerId.get(row.playerId) ?? {
        playerId: row.playerId,
        name: player.name,
        imageUrl: player.imageUrl,
        goals: 0,
        matchesPlayed: 0,
      };

      existing.goals += row.goals;
      existing.matchesPlayed += 1;
      scorersByPlayerId.set(row.playerId, existing);
    });

    return Array.from(scorersByPlayerId.values())
      .filter((row) => row.goals > 0)
      .sort((a, b) => {
        if (b.goals !== a.goals) {
          return b.goals - a.goals;
        }
        if (a.matchesPlayed !== b.matchesPlayed) {
          return a.matchesPlayed - b.matchesPlayed;
        }

        const nameComparison = a.name.localeCompare(b.name);
        if (nameComparison !== 0) {
          return nameComparison;
        }

        return a.playerId.localeCompare(b.playerId);
      })
      .map((row, index) => ({ ...row, position: index + 1 }));
  }

  private applyTeamLigaMatchStats(
    stats: {
      points: number;
      goals: number;
      goalsFor: number;
      goalsAgainst: number;
      win: number;
      draw: number;
      loose: number;
      matchesPlayed: number;
      recentForm: Array<{
        matchId: string;
        matchday: number;
        kickoffAt: string;
        result: TeamResult;
      }>;
    },
    match: Match,
    goalsFor: number,
    goalsAgainst: number,
    result: TeamResult,
  ): void {
    stats.matchesPlayed += 1;
    stats.goals += goalsFor;
    stats.goalsFor += goalsFor;
    stats.goalsAgainst += goalsAgainst;

    if (result === TeamResult.WINNER) {
      stats.points += 3;
      stats.win += 1;
    } else if (result === TeamResult.DRAW) {
      stats.points += 1;
      stats.draw += 1;
    } else if (result === TeamResult.LOSER) {
      stats.loose += 1;
    }

    if (stats.recentForm.length < 5) {
      stats.recentForm.push({
        matchId: match.id,
        matchday: match.matchday,
        kickoffAt: match.kickoffAt.toISOString(),
        result,
      });
    }
  }

  private resolveTeamResult(
    goalsFor: number,
    goalsAgainst: number,
  ): TeamResult {
    if (goalsFor > goalsAgainst) {
      return TeamResult.WINNER;
    }
    if (goalsFor < goalsAgainst) {
      return TeamResult.LOSER;
    }
    return TeamResult.DRAW;
  }

  private async getUserFromAuth0(auth0Id: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { auth0Id } });
    if (!user) {
      throw new NotFoundException(
        'User not found. Call POST /users/me/sync first.',
      );
    }
    return user;
  }

  private async getTournamentOrThrow(id: string): Promise<Tournament> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id },
    });

    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    return tournament;
  }

  private assertTournamentAdmin(player: Player): void {
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(player.role)) {
      throw new ForbiddenException(
        'Only owner or admins can import tournament players',
      );
    }
  }

  private fillPlayerProfileFromUser(player: Player, user: User): void {
    if (!player.name?.trim() && user.name) {
      player.name = user.name;
    }

    if (!player.nickname && user.nickname) {
      player.nickname = user.nickname;
    }

    if (!player.imageUrl && user.imageUrl) {
      player.imageUrl = user.imageUrl;
    }

    if (!player.favoriteTeamSlug && user.favoriteTeamSlug) {
      player.favoriteTeamSlug = user.favoriteTeamSlug;
    }

    if (
      player.displayPreference === DisplayPreference.IMAGE &&
      !player.imageUrl &&
      user.displayPreference === DisplayPreference.FAVORITE_TEAM &&
      user.favoriteTeamSlug
    ) {
      player.displayPreference = DisplayPreference.FAVORITE_TEAM;
    }
  }

  private generateToken(): string {
    return randomBytes(4).toString('hex').toUpperCase();
  }

  private hashToken(token: string): string {
    return createHash('sha256')
      .update(token.trim().toUpperCase())
      .digest('hex');
  }

  private expirationIn7Days(): Date {
    const expiration = new Date();
    expiration.setDate(expiration.getDate() + 7);
    return expiration;
  }
}
