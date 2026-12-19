import type { PlayerContract } from '@shared/contracts';
import type { PlayerRole } from '@shared/enums';
import { ArrowUpRight, Pencil, Trash2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PlayerAvatar } from '../../../../components/PlayerAvatar';
import { canEditTeamRosterPlayer, canViewTeamRoster } from '../../../../permissions/tournamentPermissions';
import styles from '../EditPage.module.css';

const PREVIEW_AVATAR_CLASS_NAMES = {
  avatar: styles.previewImage,
  avatarFallback: styles.previewFallback,
  avatarTeam: styles.previewImage,
};

interface TeamRosterListProps {
  teamName: string;
  tournamentId: string;
  roster: PlayerContract[];
  actorRole: PlayerRole | null;
  actorTournamentTeamId: string | null;
  canDeleteRosterPlayers: boolean;
  deletingPlayerId: string | null;
  onRequestDelete: (playerId: string) => void;
}

export function TeamRosterList({
  teamName,
  tournamentId,
  roster,
  actorRole,
  actorTournamentTeamId,
  canDeleteRosterPlayers,
  deletingPlayerId,
  onRequestDelete,
}: TeamRosterListProps) {
  return (
    <section className={styles.formCard}>
      <div className={styles.cardHeading}>
        <span aria-hidden="true" className={styles.cardIcon}>
          <Users size={22} />
        </span>
        <div>
          <p className={styles.eyebrow}>Plantel de Liga</p>
          <h2 id="team-roster-title">Jugadores de {teamName}</h2>
          <p>Gestioná este plantel sin cambiar los equipos de otros clubes.</p>
        </div>
      </div>

      {roster.length === 0 ? (
        <div className={styles.stateCard}>
          <Users aria-hidden="true" size={31} strokeWidth={1.6} />
          <h3>Este equipo todavía no tiene jugadores</h3>
          <p>Creá el primer perfil para compartir su código personal.</p>
        </div>
      ) : (
        <div className={styles.rosterCardsGrid}>
          {roster.map((player) => {
            const displayName = player.nickname || player.name;
            const canViewPlayer = canViewTeamRoster({
              actorRole,
              actorTournamentTeamId,
              targetTournamentTeamId: player.tournamentTeamId,
            });
            const canEditPlayer = canEditTeamRosterPlayer({
              actorRole,
              actorTournamentTeamId,
              targetTournamentTeamId: player.tournamentTeamId,
            });

            return (
              <article className={styles.rosterPlayerCard} key={player.id}>
                <div className={styles.rosterPlayerIdentity}>
                  <span className={styles.rosterAvatarWrap}>
                    <PlayerAvatar classNames={PREVIEW_AVATAR_CLASS_NAMES} player={player} />
                  </span>
                  <h3>{displayName}</h3>
                </div>

                <div className={styles.rosterCardActions}>
                  {canViewPlayer ? (
                    <Link
                      className={styles.rosterInfoAction}
                      to={`/tournaments/${tournamentId}/players/${player.id}`}
                    >
                      <span>Ver</span>
                      <ArrowUpRight aria-hidden="true" size={18} />
                    </Link>
                  ) : null}

                  {canEditPlayer ? (
                    <Link
                      aria-label={`Editar a ${displayName}`}
                      className={styles.rosterIconAction}
                      to={`/tournaments/${tournamentId}/players/${player.id}/edit`}
                    >
                      <Pencil aria-hidden="true" size={17} />
                    </Link>
                  ) : null}

                  {canDeleteRosterPlayers ? (
                    <button
                      aria-label={`Eliminar a ${displayName}`}
                      className={`${styles.rosterIconAction} ${styles.rosterDeleteAction}`}
                      disabled={deletingPlayerId === player.id}
                      onClick={() => onRequestDelete(player.id)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={17} />
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
