import type { PlayerContract } from '@shared/contracts';
import {
  DisplayPreference,
  PlayerPosicion,
  PlayerRole,
  PlayerVelocidad,
  TournamentFormat,
  TournamentType,
} from '@shared/enums';
import { PRIVATE_PLAYER_FIELDS } from '@shared/player-private-fields';
import { FAVORITE_TEAMS } from '@shared/favorite-teams';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Clock3,
  Eye,
  HeartPulse,
  Image,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  Shirt,
  SlidersHorizontal,
  UserRound,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { sileo } from 'sileo';
import { apiClient } from '../../../api/client';
import { DisplayPreferenceSelect } from '../../../components/DisplayPreferenceSelect';
import { FavoriteTeamSelect } from '../../../components/FavoriteTeamSelect';
import { PlayerAvatar, type PlayerAvatarPlayer } from '../../../components/PlayerAvatar';
import { useTournamentPermissions } from '../../../hooks/useTournamentPermissions';
import {
  canEditTeamRosterPlayer,
  canEditTournamentPlayer,
} from '../../../permissions/tournamentPermissions';
import { useAppContext } from '../../../state/AppContext';
import styles from './EditPage.module.css';

const PLAYER_NAME_MAX_LENGTH = 120;

const ROLE_LABELS: Record<PlayerRole, string> = {
  [PlayerRole.OWNER]: 'Organizador',
  [PlayerRole.ADMIN]: 'Administrador',
  [PlayerRole.USER]: 'Jugador',
};

const PREVIEW_AVATAR_CLASS_NAMES = {
  avatar: styles.previewAvatar,
  avatarFallback: styles.previewAvatarFallback,
  avatarTeam: styles.previewAvatarTeam,
};

export function EditPage() {
  const navigate = useNavigate();
  const { tournamentId, playerId } = useParams();
  const { currentUser, data, loadTournaments } = useAppContext();
  const [player, setPlayer] = useState<PlayerContract | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actorRosterPlayer, setActorRosterPlayer] = useState<PlayerContract | null>(null);

  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [favoriteTeamSlug, setFavoriteTeamSlug] = useState('');
  const [displayPreference, setDisplayPreference] = useState<DisplayPreference>(DisplayPreference.IMAGE);
  const [playerRole, setPlayerRole] = useState<PlayerRole>(PlayerRole.USER);
  const [ability, setAbility] = useState('');
  const [injury, setInjury] = useState('');
  const [misses, setMisses] = useState(0);
  const [velocidad, setVelocidad] = useState<PlayerVelocidad | ''>('');
  const [posicion, setPosicion] = useState<PlayerPosicion | ''>('');

  const tournament = data.tournaments.find((item) => item.id === tournamentId);
  const permissions = useTournamentPermissions(tournamentId);

  useEffect(() => {
    if (!tournamentId) {
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setIsLoading(true);
        setHasLoadError(false);
      }
    });

    if (!playerId) {
      return;
    }

    void (async () => {
      const nextPlayer = await apiClient.getPlayer(tournamentId, playerId);
      const nextIsLigaRosterPlayer = Boolean(
        nextPlayer.tournamentTeamId &&
          tournament?.type === TournamentType.TEAMS &&
          tournament.format === TournamentFormat.LIGA,
      );
      const nextActorRosterPlayer = nextIsLigaRosterPlayer
        ? (await apiClient.getPlayers(tournamentId)).find((item) => item.userId === currentUser.id) ?? null
        : null;

      if (!cancelled) {
        setPlayer(nextPlayer);
        setActorRosterPlayer(nextActorRosterPlayer);
      }
    })()
      .catch(() => {
        if (!cancelled) {
          setHasLoadError(true);
          setActorRosterPlayer(null);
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
  }, [currentUser.id, playerId, reloadKey, tournament?.format, tournament?.type, tournamentId]);

  const isSelf = player?.userId === currentUser.id;
  const isLigaRosterPlayer = Boolean(
    player?.tournamentTeamId &&
      tournament?.type === TournamentType.TEAMS &&
      tournament.format === TournamentFormat.LIGA,
  );
  const returnPath = isLigaRosterPlayer
    ? `/tournaments/${tournamentId}/teams/${player?.tournamentTeamId}/edit`
    : `/tournaments/${tournamentId}/players`;
  const returnLabel = isLigaRosterPlayer ? 'Volver al equipo' : 'Volver al plantel';
  const canEditThisPlayer = player
    ? isLigaRosterPlayer
      ? canEditTeamRosterPlayer({
          actorRole: permissions.role,
          actorTournamentTeamId: actorRosterPlayer?.tournamentTeamId ?? null,
          targetTournamentTeamId: player.tournamentTeamId,
        })
      : canEditTournamentPlayer({
          actorRole: permissions.role,
          actorUserId: currentUser.id,
          targetRole: player.role,
          targetUserId: player.userId,
        })
    : false;
  const canEditPrivateFields = isLigaRosterPlayer
    ? canEditThisPlayer
    : permissions.canViewPlayerPrivateDetails && canEditThisPlayer;
  const canChangeRole = Boolean(
    !isLigaRosterPlayer && player?.userId && canEditPrivateFields && !(permissions.isOwner && isSelf),
  );
  const canAssignOwner = Boolean(!isLigaRosterPlayer && permissions.isOwner && !isSelf && player?.userId);

  useEffect(() => {
    if (!player) {
      return;
    }

    setName(player.name);
    setNickname(player.nickname ?? '');
    setImageUrl(player.imageUrl ?? '');
    setFavoriteTeamSlug(player.favoriteTeamSlug ?? '');
    setDisplayPreference(player.displayPreference);
    setPlayerRole(player.role);
    setAbility(player.ability?.toString() ?? '');
    setInjury(player.injury ?? '');
    setMisses(player.misses);
    setVelocidad(player.velocidad ?? '');
    setPosicion(player.posicion ?? '');
  }, [player]);

  if (!tournamentId || !playerId || !tournament || tournament.membershipStatus === 'PENDING') {
    return <Navigate replace to="/tournaments" />;
  }

  if (isLoading) {
    return (
      <section className={styles.page}>
        <Link className={styles.backLink} to={returnPath}>
          <ArrowLeft aria-hidden="true" size={18} />
          {returnLabel}
        </Link>
        <div aria-live="polite" className={styles.loadingState} role="status">
          <span aria-hidden="true" className={styles.loadingAvatar} />
          <span>Cargando editor del jugador...</span>
        </div>
      </section>
    );
  }

  if (hasLoadError) {
    return (
      <section className={styles.page}>
        <Link className={styles.backLink} to={returnPath}>
          <ArrowLeft aria-hidden="true" size={18} />
          {returnLabel}
        </Link>
        <div className={styles.stateCard}>
          <Users aria-hidden="true" size={31} strokeWidth={1.6} />
          <h1>No pudimos cargar el editor</h1>
          <p>Revisá tu conexión e intentá nuevamente.</p>
          <button onClick={() => setReloadKey((value) => value + 1)} type="button">
            Reintentar
          </button>
        </div>
      </section>
    );
  }

  if (!player || !canEditThisPlayer) {
    return <Navigate replace to={returnPath} />;
  }

  const trimmedName = name.trim();
  const previewPlayer: PlayerAvatarPlayer = {
    name: trimmedName || 'Jugador',
    nickname: nickname.trim() || null,
    imageUrl: imageUrl.trim() || null,
    favoriteTeamSlug: favoriteTeamSlug || null,
    displayPreference,
  };
  const selectedTeam = FAVORITE_TEAMS.find((team) => team.slug === favoriteTeamSlug);
  const displayName = previewPlayer.nickname || previewPlayer.name;
  const imageDescription = imageUrl.trim()
    ? 'Se usa cuando elegís foto de perfil. Si no carga, se muestra la inicial.'
    : 'Si elegís foto sin una URL, se muestra la inicial del jugador.';
  const teamDescription = selectedTeam
    ? `Escudo seleccionado: ${selectedTeam.name}.`
    : 'Elegí un equipo para usar su escudo como presentación.';
  const displayPreferenceDescription =
    displayPreference === DisplayPreference.FAVORITE_TEAM
      ? selectedTeam
        ? `Las pantallas mostrarán el escudo de ${selectedTeam.name}.`
        : 'Sin equipo favorito, se usará la foto o la inicial.'
      : imageUrl.trim()
        ? 'Las pantallas mostrarán la foto de perfil.'
        : 'Sin foto de perfil, las pantallas mostrarán la inicial.';

  return (
    <section className={styles.page}>
      <div aria-hidden="true" className={styles.pitchDecoration} />

      <Link className={styles.backLink} to={returnPath}>
        <ArrowLeft aria-hidden="true" size={18} />
        {returnLabel}
      </Link>

      <header className={styles.hero}>
        <p className={styles.eyebrow}>{isSelf ? 'Tu perfil en el torneo' : 'Edición de jugador'}</p>
        <h1>
          Definí cómo se ve
          <span>{player.nickname || player.name}.</span>
        </h1>
        <p>{tournament.name}</p>
      </header>

      <form
        className={styles.formLayout}
        onSubmit={async (event) => {
          event.preventDefault();

          if (!trimmedName) {
            return;
          }

          setIsSubmitting(true);
          try {
            const payload: Partial<PlayerContract> = {
              name: trimmedName,
              nickname: nickname.trim() || null,
              imageUrl: imageUrl.trim() || null,
              favoriteTeamSlug: favoriteTeamSlug || null,
              displayPreference,
            };

            if (canEditPrivateFields) {
              const privateFieldValues = {
                ability: ability.trim() ? Number(ability) : null,
                injury: injury.trim() || null,
                misses,
                velocidad: velocidad || null,
                posicion: posicion || null,
              };
              Object.assign(
                payload,
                Object.fromEntries(
                  PRIVATE_PLAYER_FIELDS.map((field) => [field, privateFieldValues[field]]),
                ),
              );
            }

            if (canChangeRole) {
              payload.role = playerRole;
            }

            await sileo.promise(apiClient.updatePlayer(tournamentId, player.id, payload), {
              loading: { title: 'Guardando jugador...' },
              success: { title: 'Jugador actualizado' },
              error: { title: 'No se pudo actualizar el jugador' },
            });

            await loadTournaments();
            navigate(returnPath, { replace: true });
          } finally {
            setIsSubmitting(false);
          }
        }}
      >
        <div className={styles.formSections}>
          <section aria-labelledby="identity-title" className={styles.formCard}>
            <div className={styles.cardHeading}>
              <span aria-hidden="true" className={styles.cardIcon}>
                <UserRound size={22} />
              </span>
              <div>
                <p className={styles.eyebrow}>Perfil público</p>
                <h2 id="identity-title">Identidad del jugador</h2>
                <p>Estos datos son visibles dentro del torneo.</p>
              </div>
            </div>

            <div className={styles.fieldsGrid}>
              <label>
                Nombre
                <input
                  disabled={isSubmitting}
                  maxLength={PLAYER_NAME_MAX_LENGTH}
                  onChange={(event) => setName(event.target.value)}
                  required
                  value={name}
                />
              </label>
              <label>
                Apodo
                <input
                  disabled={isSubmitting}
                  maxLength={PLAYER_NAME_MAX_LENGTH}
                  onChange={(event) => setNickname(event.target.value)}
                  value={nickname}
                />
              </label>
            </div>
          </section>

          <section aria-labelledby="presentation-title" className={styles.formCard}>
            <div className={styles.cardHeading}>
              <span aria-hidden="true" className={styles.cardIcon}>
                <Image size={22} />
              </span>
              <div>
                <p className={styles.eyebrow}>Presentación visual</p>
                <h2 id="presentation-title">Foto o escudo</h2>
                <p>Elegí cómo aparece el jugador en tablas y tarjetas.</p>
              </div>
            </div>

            <div className={styles.fieldsGrid}>
              <label className={styles.fullField}>
                Foto de perfil
                <input
                  aria-describedby="player-image-help"
                  disabled={isSubmitting}
                  onChange={(event) => setImageUrl(event.target.value)}
                  placeholder="https://..."
                  type="url"
                  value={imageUrl}
                />
                <span className={styles.fieldHint} id="player-image-help">
                  {imageDescription}
                </span>
              </label>

              <div className={styles.teamField}>
                <span>Equipo favorito</span>
                <FavoriteTeamSelect
                  describedBy="player-team-help"
                  disabled={isSubmitting}
                  onChange={setFavoriteTeamSlug}
                  value={favoriteTeamSlug}
                />
                <span className={styles.fieldHint} id="player-team-help">
                  {teamDescription}
                </span>
              </div>

              <div className={styles.displayField}>
                <span>Preferencia de visualización</span>
                <DisplayPreferenceSelect
                  describedBy="player-display-preference-help"
                  disabled={isSubmitting}
                  onChange={setDisplayPreference}
                  value={displayPreference}
                />
                <span
                  aria-live="polite"
                  className={styles.fieldHint}
                  id="player-display-preference-help"
                >
                  {displayPreferenceDescription}
                </span>
              </div>
            </div>
          </section>

          {canEditPrivateFields ? (
            <section aria-labelledby="private-fields-title" className={styles.privateCard}>
              <div className={styles.cardHeading}>
                <span aria-hidden="true" className={`${styles.cardIcon} ${styles.privateIcon}`}>
                  <ShieldCheck size={22} />
                </span>
                <div>
                  <p className={styles.privateEyebrow}>
                    <LockKeyhole aria-hidden="true" size={14} />
                    Solo gestión
                  </p>
                  <h2 id="private-fields-title">Información interna</h2>
                  <p>Solo administradores y organizadores pueden ver y editar estos campos.</p>
                </div>
              </div>

              <div className={styles.fieldsGrid}>
                <label>
                  Rol
                  {canChangeRole ? (
                    <select
                      disabled={isSubmitting}
                      onChange={(event) => setPlayerRole(event.target.value as PlayerRole)}
                      value={playerRole}
                    >
                      <option value={PlayerRole.USER}>Jugador</option>
                      <option value={PlayerRole.ADMIN}>Administrador</option>
                      {canAssignOwner ? <option value={PlayerRole.OWNER}>Organizador</option> : null}
                    </select>
                  ) : (
                    <span className={styles.readOnlyField}>{ROLE_LABELS[player.role]}</span>
                  )}
                  <span className={styles.fieldHint}>
                    {!player.userId
                      ? 'Los invitados sin vincular mantienen el rol de jugador.'
                      : permissions.isOwner && isSelf
                        ? 'La propiedad se transfiere desde el perfil de otro jugador vinculado.'
                        : 'El rol define qué puede administrar dentro del torneo.'}
                  </span>
                </label>

                <label>
                  Habilidad
                  <span className={styles.inputWithIcon}>
                    <Activity aria-hidden="true" size={17} />
                    <input
                      disabled={isSubmitting}
                      max={10}
                      min={1}
                      onChange={(event) => setAbility(event.target.value)}
                      type="number"
                      value={ability}
                    />
                  </span>
                  <span className={styles.fieldHint}>Valor interno entre 1 y 10.</span>
                </label>

                <label>
                  Lesión
                  <span className={styles.inputWithIcon}>
                    <HeartPulse aria-hidden="true" size={17} />
                    <input
                      disabled={isSubmitting}
                      onChange={(event) => setInjury(event.target.value)}
                      placeholder="Sin lesión"
                      value={injury}
                    />
                  </span>
                </label>

                <label>
                  Faltas
                  <span className={styles.inputWithIcon}>
                    <Clock3 aria-hidden="true" size={17} />
                    <input
                      disabled={isSubmitting}
                      min={0}
                      onChange={(event) => setMisses(Number(event.target.value))}
                      required
                      type="number"
                      value={misses}
                    />
                  </span>
                </label>

                <label>
                  Velocidad
                  <select
                    disabled={isSubmitting}
                    onChange={(event) => setVelocidad(event.target.value as PlayerVelocidad | '')}
                    value={velocidad}
                  >
                    <option value="">Sin definir</option>
                    <option value={PlayerVelocidad.BAJA}>Baja</option>
                    <option value={PlayerVelocidad.MEDIA}>Media</option>
                    <option value={PlayerVelocidad.ALTA}>Alta</option>
                  </select>
                </label>

                <label>
                  Posición
                  <select
                    disabled={isSubmitting}
                    onChange={(event) => setPosicion(event.target.value as PlayerPosicion | '')}
                    value={posicion}
                  >
                    <option value="">Sin definir</option>
                    <option value={PlayerPosicion.ARQUERO}>Arquero</option>
                    <option value={PlayerPosicion.DEFENSIVO}>Defensivo</option>
                    <option value={PlayerPosicion.OFENSIVO}>Ofensivo</option>
                  </select>
                </label>
              </div>
            </section>
          ) : null}
        </div>

        <aside className={styles.previewColumn}>
          <div className={styles.previewCard}>
            <div className={styles.previewTopline}>
              <span>Vista previa</span>
              <Eye aria-hidden="true" size={17} />
            </div>
            <div className={styles.previewBody}>
              <span className={styles.previewAvatarWrap}>
                <PlayerAvatar classNames={PREVIEW_AVATAR_CLASS_NAMES} player={previewPlayer} />
              </span>
              <p>{ROLE_LABELS[playerRole]}</p>
              <h2>{displayName}</h2>
              {nickname.trim() ? <span>{trimmedName}</span> : null}
              <small>
                <Shirt aria-hidden="true" size={14} />
                {displayPreference === DisplayPreference.FAVORITE_TEAM
                  ? selectedTeam?.name ?? 'Sin equipo favorito'
                  : 'Foto de perfil'}
              </small>
            </div>
          </div>

          <div className={styles.formActions}>
            <button
              className={styles.cancelButton}
              disabled={isSubmitting}
              onClick={() => navigate(returnPath)}
              type="button"
            >
              Cancelar
            </button>
            <button
              className={styles.saveButton}
              disabled={isSubmitting || !trimmedName}
              type="submit"
            >
              <span>{isSubmitting ? 'Guardando...' : 'Guardar cambios'}</span>
              {isSubmitting ? (
                <LoaderCircle aria-hidden="true" className={styles.spinner} size={20} />
              ) : (
                <ArrowRight aria-hidden="true" size={20} />
              )}
            </button>
          </div>

          <p className={styles.saveHint}>
            <SlidersHorizontal aria-hidden="true" size={15} />
            Los cambios se aplicarán en todas las pantallas del torneo.
          </p>
        </aside>
      </form>
    </section>
  );
}
