import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import {
  DisplayPreference,
  PlayerRole,
  TournamentFormat,
  TournamentType,
} from '../../../shared/src/enums';
import { PRIVATE_PLAYER_FIELDS } from '../../../shared/src/player-private-fields';
import { Repository } from 'typeorm';
import {
  assertTournamentEditor,
  assertTournamentOwner,
  canEditPlayer,
} from '../common/player-role.utils';
import {
  DEFAULT_PLAYER_ABILITY,
  Player,
  Tournament,
  User,
} from '../database/entities';
import { ClaimPlayerDto } from './dto/claim-player.dto';
import { CreatePlayerDto } from './dto/create-player.dto';
import { CreateGuestPlayerDto } from './dto/create-guest-player.dto';
import { LinkPlayerDto } from './dto/link-player.dto';
import { UpdatePlayerDto } from './dto/update-player.dto';
import { TournamentsService } from '../tournaments/tournaments.service';

@Injectable()
export class PlayersService {
  constructor(
    @InjectRepository(Player)
    private readonly playersRepository: Repository<Player>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    private readonly tournamentsService: TournamentsService,
  ) {}

  async findByTournament(
    tournamentId: string,
    auth0Id: string,
  ): Promise<Player[]> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );

    const ligaTournament = await this.findLigaRosterTournament(tournamentId);

    if (actor.role === PlayerRole.OWNER) {
      return this.playersRepository.find({
        where: { tournamentId },
        relations: { user: true },
        order: { createdAt: 'ASC' },
      });
    }

    if (actor.role === PlayerRole.ADMIN) {
      if (ligaTournament) {
        if (!actor.tournamentTeamId) {
          return [];
        }

        return this.playersRepository.find({
          where: { tournamentId, tournamentTeamId: actor.tournamentTeamId },
          relations: { user: true },
          order: { createdAt: 'ASC' },
        });
      }

      return this.playersRepository.find({
        where: { tournamentId },
        relations: { user: true },
        order: { createdAt: 'ASC' },
      });
    }

    if (ligaTournament && actor.tournamentTeamId) {
      return this.redactPrivatePlayerFields(
        await this.playersRepository.find({
          where: { tournamentId, tournamentTeamId: actor.tournamentTeamId },
          relations: { user: true },
          order: { createdAt: 'ASC' },
        }),
      );
    }

    const ownPlayer = await this.playersRepository.findOne({
      where: { id: actor.id },
      relations: { user: true },
    });

    return ownPlayer ? this.redactPrivatePlayerFields([ownPlayer]) : [];
  }

  async findOne(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
  ): Promise<Player> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    const target = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
      relations: { user: true },
    });

    if (!target) {
      throw new NotFoundException('Player not found');
    }

    const ligaRosterTournament = target.tournamentTeamId
      ? await this.findLigaRosterTournament(target.tournamentId)
      : null;

    if (ligaRosterTournament) {
      if (!this.canOpenLigaRosterPlayer(actor, target)) {
        throw new ForbiddenException('You are not allowed to view this player');
      }

      return this.canViewPrivatePlayerFields(actor, target)
        ? target
        : this.redactPrivatePlayerFields([target])[0];
    }

    if (
      actor.role === PlayerRole.OWNER ||
      actor.role === PlayerRole.ADMIN ||
      actor.id === target.id
    ) {
      return this.canViewPrivatePlayerFields(actor, target)
        ? target
        : this.redactPrivatePlayerFields([target])[0];
    }

    throw new ForbiddenException('You are not allowed to view this player');
  }

  async create(
    tournamentId: string,
    auth0Id: string,
    dto: CreatePlayerDto,
  ): Promise<Player> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    assertTournamentEditor(actor);

    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
    });
    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    const user = await this.usersRepository.findOne({
      where: { id: dto.userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const player = this.playersRepository.create({
      userId: user.id,
      tournamentId,
      name: dto.name ?? user.name,
      nickname: dto.nickname ?? user.nickname,
      imageUrl: dto.imageUrl ?? user.imageUrl,
      favoriteTeamSlug: dto.favoriteTeamSlug ?? user.favoriteTeamSlug,
      displayPreference: dto.displayPreference ?? user.displayPreference,
      role: dto.role ?? PlayerRole.USER,
      ability: dto.ability ?? DEFAULT_PLAYER_ABILITY,
      injury: dto.injury ?? null,
      misses: dto.misses ?? 0,
      velocidad: dto.velocidad ?? null,
      posicion: dto.posicion ?? null,
    });

    return this.playersRepository.save(player);
  }

  async createGuest(
    tournamentId: string,
    auth0Id: string,
    dto: CreateGuestPlayerDto,
  ): Promise<{ player: Player; claimCode: string }> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    assertTournamentEditor(actor);

    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
    });
    if (!tournament) {
      throw new NotFoundException('Tournament not found');
    }

    const claimCode = this.generateClaimCode();

    const player = await this.playersRepository.save(
      this.playersRepository.create({
        userId: null,
        tournamentId,
        name: dto.name,
        nickname: dto.nickname ?? null,
        imageUrl: dto.imageUrl ?? null,
        favoriteTeamSlug: dto.favoriteTeamSlug ?? null,
        displayPreference: DisplayPreference.IMAGE,
        role: PlayerRole.USER,
        ability: dto.ability ?? DEFAULT_PLAYER_ABILITY,
        injury: dto.injury ?? null,
        misses: dto.misses ?? 0,
        velocidad: dto.velocidad ?? null,
        posicion: dto.posicion ?? null,
        claimCodeHash: this.hashClaimCode(claimCode),
        claimCodeExpiresAt: this.claimExpirationDate(),
      }),
    );

    return { player, claimCode };
  }

  async update(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
    dto: UpdatePlayerDto,
  ): Promise<Player> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    const target = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
    });

    if (!target) {
      throw new NotFoundException('Player not found');
    }

    const ligaRosterTournament = target.tournamentTeamId
      ? await this.findLigaRosterTournament(target.tournamentId)
      : null;

    if (ligaRosterTournament) {
      const safeDto = this.buildLigaRosterUpdateDto(actor, target, dto);
      Object.assign(target, safeDto);
      return this.playersRepository.save(target);
    }

    if (!canEditPlayer(actor, target)) {
      throw new ForbiddenException('You are not allowed to edit this player');
    }

    if (dto.role && dto.role !== target.role) {
      if (actor.role === PlayerRole.ADMIN) {
        if (dto.role === PlayerRole.OWNER) {
          throw new ForbiddenException('Only owners can assign owner role');
        }

        if (![PlayerRole.ADMIN, PlayerRole.USER].includes(dto.role)) {
          throw new ForbiddenException('Invalid role change');
        }
      } else if (actor.role !== PlayerRole.OWNER) {
        throw new ForbiddenException('Only admins or owners can change roles');
      }

      if (
        actor.role === PlayerRole.OWNER &&
        dto.role === PlayerRole.OWNER &&
        actor.id !== target.id
      ) {
        const [updatedTarget] =
          await this.playersRepository.manager.transaction(async (manager) => {
            const actorInTournament = await manager.findOne(Player, {
              where: { id: actor.id, tournamentId },
            });

            const targetInTournament = await manager.findOne(Player, {
              where: { id: target.id, tournamentId },
            });

            if (!actorInTournament || !targetInTournament) {
              throw new NotFoundException('Player not found');
            }

            actorInTournament.role = PlayerRole.USER;
            targetInTournament.role = PlayerRole.OWNER;

            const savedActor = await manager.save(actorInTournament);
            const savedTarget = await manager.save(targetInTournament);

            return [savedTarget, savedActor] as const;
          });

        return updatedTarget;
      }
    }

    const safeDto = { ...dto } as Partial<Player>;
    delete safeDto.userId;
    if (![PlayerRole.OWNER, PlayerRole.ADMIN].includes(actor.role)) {
      this.omitPrivatePlayerFields(safeDto);
    }
    Object.assign(target, safeDto);
    return this.playersRepository.save(target);
  }

  async linkPlayerToUser(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
    dto: LinkPlayerDto,
  ): Promise<Player> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    assertTournamentEditor(actor);

    const player = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
    });
    if (!player) {
      throw new NotFoundException('Player not found');
    }

    await this.assertCanManageLigaRosterPlayer(actor, player);

    if (player.userId) {
      throw new BadRequestException('This player is already linked to a user');
    }

    const user = await this.usersRepository.findOne({
      where: { id: dto.userId },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.playersRepository.findOne({
      where: { tournamentId, userId: user.id },
    });
    if (existing) {
      throw new BadRequestException(
        'User already has a player in this tournament',
      );
    }

    player.userId = user.id;
    player.claimCodeHash = null;
    player.claimCodeExpiresAt = null;
    this.fillPlayerProfileFromUser(player, user);
    return this.playersRepository.save(player);
  }

  async claimPlayer(
    tournamentId: string,
    auth0Id: string,
    dto: ClaimPlayerDto,
  ): Promise<Player> {
    const user = await this.usersRepository.findOne({ where: { auth0Id } });
    if (!user) {
      throw new NotFoundException(
        'User not found. Call POST /users/me/sync first.',
      );
    }

    const existing = await this.playersRepository.findOne({
      where: { tournamentId, userId: user.id },
    });
    if (existing) {
      throw new BadRequestException(
        'You already have a player in this tournament',
      );
    }

    const player = await this.playersRepository.findOne({
      where: {
        tournamentId,
        claimCodeHash: this.hashClaimCode(dto.claimCode),
      },
    });

    if (!player) {
      throw new BadRequestException('Invalid claim code');
    }

    if (!player.claimCodeExpiresAt || player.claimCodeExpiresAt < new Date()) {
      throw new BadRequestException('Claim code expired');
    }

    if (player.userId) {
      throw new BadRequestException('This player is already linked');
    }

    player.userId = user.id;
    player.claimCodeHash = null;
    player.claimCodeExpiresAt = null;
    this.fillPlayerProfileFromUser(player, user);

    return this.playersRepository.save(player);
  }

  async claimPlayerByCode(
    auth0Id: string,
    dto: ClaimPlayerDto,
  ): Promise<Player> {
    const user = await this.usersRepository.findOne({ where: { auth0Id } });
    if (!user) {
      throw new NotFoundException(
        'User not found. Call POST /users/me/sync first.',
      );
    }

    const player = await this.playersRepository.findOne({
      where: { claimCodeHash: this.hashClaimCode(dto.claimCode) },
    });

    if (!player) {
      throw new BadRequestException('Invalid claim code');
    }

    if (!player.claimCodeExpiresAt || player.claimCodeExpiresAt < new Date()) {
      throw new BadRequestException('Claim code expired');
    }

    const existing = await this.playersRepository.findOne({
      where: { tournamentId: player.tournamentId, userId: user.id },
    });

    if (existing) {
      throw new BadRequestException(
        'You already have a player in this tournament',
      );
    }

    player.userId = user.id;
    player.claimCodeHash = null;
    player.claimCodeExpiresAt = null;
    this.fillPlayerProfileFromUser(player, user);

    return this.playersRepository.save(player);
  }

  async regenerateClaimCode(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
  ): Promise<{ claimCode: string; expiresAt: Date }> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    assertTournamentEditor(actor);

    const player = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    await this.assertCanManageLigaRosterPlayer(actor, player);

    if (player.userId) {
      throw new BadRequestException('Player already linked');
    }

    const claimCode = this.generateClaimCode();
    const expiresAt = this.claimExpirationDate();
    player.claimCodeHash = this.hashClaimCode(claimCode);
    player.claimCodeExpiresAt = expiresAt;
    await this.playersRepository.save(player);

    return { claimCode, expiresAt };
  }

  async getClaimCodeMeta(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
  ): Promise<{ expiresAt: Date | null }> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    assertTournamentEditor(actor);

    const player = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
    });

    if (!player) {
      throw new NotFoundException('Player not found');
    }

    await this.assertCanManageLigaRosterPlayer(actor, player);

    if (player.userId) {
      return { expiresAt: null };
    }

    return { expiresAt: player.claimCodeExpiresAt };
  }

  async remove(
    tournamentId: string,
    playerId: string,
    auth0Id: string,
  ): Promise<void> {
    const actor = await this.tournamentsService.findActorForTournament(
      tournamentId,
      auth0Id,
    );
    const target = await this.playersRepository.findOne({
      where: { id: playerId, tournamentId },
    });

    if (!target) {
      throw new NotFoundException('Player not found');
    }

    if (target.role === PlayerRole.OWNER) {
      throw new ForbiddenException('Owner player cannot be removed');
    }

    assertTournamentOwner(actor);

    await this.playersRepository.delete({ id: target.id });
  }

  private async findLigaRosterTournament(
    tournamentId: string,
  ): Promise<Tournament | null> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
    });

    if (
      tournament?.type === TournamentType.TEAMS &&
      tournament.format === TournamentFormat.LIGA
    ) {
      return tournament;
    }

    return null;
  }

  private buildLigaRosterUpdateDto(
    actor: Player,
    target: Player,
    dto: UpdatePlayerDto,
  ): Partial<Player> {
    if (this.canManageLigaRosterPlayer(actor, target)) {
      return this.omitRosterProtectedFields(dto);
    }

    throw new ForbiddenException('You are not allowed to edit this player');
  }

  private async assertCanManageLigaRosterPlayer(
    actor: Player,
    target: Player,
  ): Promise<void> {
    if (!target.tournamentTeamId) {
      return;
    }

    const ligaRosterTournament = await this.findLigaRosterTournament(
      target.tournamentId,
    );
    if (!ligaRosterTournament) {
      return;
    }

    if (!this.canManageLigaRosterPlayer(actor, target)) {
      throw new ForbiddenException('You are not allowed to manage this player');
    }
  }

  private canManageLigaRosterPlayer(actor: Player, target: Player): boolean {
    if (actor.role === PlayerRole.OWNER) {
      return true;
    }

    return Boolean(
      actor.role === PlayerRole.ADMIN &&
      actor.tournamentTeamId &&
      actor.tournamentTeamId === target.tournamentTeamId,
    );
  }

  private canOpenLigaRosterPlayer(actor: Player, target: Player): boolean {
    return (
      actor.role === PlayerRole.OWNER ||
      Boolean(
        actor.tournamentTeamId &&
        actor.tournamentTeamId === target.tournamentTeamId,
      )
    );
  }

  private omitRosterProtectedFields(dto: UpdatePlayerDto): Partial<Player> {
    const safeDto = { ...dto } as Partial<Player>;
    delete safeDto.userId;
    delete safeDto.tournamentId;
    delete safeDto.tournamentTeamId;
    delete safeDto.isTeamAdmin;
    delete safeDto.role;
    delete safeDto.claimCodeHash;
    delete safeDto.claimCodeExpiresAt;
    return safeDto;
  }

  private redactPrivatePlayerFields(players: Player[]): Player[] {
    return players.map((player) => {
      const response = { ...player } as Record<string, unknown>;
      for (const field of PRIVATE_PLAYER_FIELDS) {
        delete response[field];
      }
      // SAFETY: redaction only removes private fields from a complete Player.
      return response as unknown as Player;
    });
  }

  private canViewPrivatePlayerFields(actor: Player, target: Player): boolean {
    if (actor.role === PlayerRole.OWNER) {
      return true;
    }

    return Boolean(
      actor.role === PlayerRole.ADMIN &&
      (!target.tournamentTeamId ||
        actor.tournamentTeamId === target.tournamentTeamId),
    );
  }

  private omitPrivatePlayerFields(dto: Partial<Player>): void {
    for (const field of PRIVATE_PLAYER_FIELDS) {
      delete dto[field];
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

  private generateClaimCode(): string {
    return randomBytes(4).toString('hex').toUpperCase();
  }

  private hashClaimCode(claimCode: string): string {
    return createHash('sha256')
      .update(claimCode.trim().toUpperCase())
      .digest('hex');
  }

  private claimExpirationDate(): Date {
    const expiration = new Date();
    expiration.setDate(expiration.getDate() + 7);
    return expiration;
  }
}
