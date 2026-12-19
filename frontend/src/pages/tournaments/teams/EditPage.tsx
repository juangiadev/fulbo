import { TournamentFormat, TournamentType } from '@shared/enums';
import { ArrowLeft, Users } from 'lucide-react';
import { useEffect, useState, type FormEventHandler } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { sileo } from 'sileo';
import { apiClient } from '../../../api/client';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { useTournamentPermissions } from '../../../hooks/useTournamentPermissions';
import { canEditTeamRosterPlayer, canViewTeamRoster } from '../../../permissions/tournamentPermissions';
import { useAppContext } from '../../../state/AppContext';
import styles from './EditPage.module.css';
import { AddRosterPlayerForm } from './editor/AddRosterPlayerForm';
import { TeamIdentityForm } from './editor/TeamIdentityForm';
import { TeamRosterList } from './editor/TeamRosterList';
import { useAddRosterPlayer } from './editor/useAddRosterPlayer';
import { useTeamEditorData } from './editor/useTeamEditorData';

function BackToTeamsLink({ tournamentId }: { tournamentId: string }) {
  return (
    <Link className={styles.backLink} to={`/tournaments/${tournamentId}/teams`}>
      <ArrowLeft aria-hidden="true" size={18} />
      Volver a equipos
    </Link>
  );
}

export function EditPage() {
  const navigate = useNavigate();
  const { tournamentId, teamId } = useParams();
  const { currentUser, data } = useAppContext();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingPlayerId, setDeletingPlayerId] = useState<string | null>(null);
  const [confirmingPlayerId, setConfirmingPlayerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  const tournament = data.tournaments.find((item) => item.id === tournamentId);
  const permissions = useTournamentPermissions(tournamentId);
  const isLigaTeamTournament =
    tournament?.type === TournamentType.TEAMS && tournament.format === TournamentFormat.LIGA;
  const { team, roster, setTeams, setRoster, isLoading, hasLoadError, retry } = useTeamEditorData(
    tournamentId,
    teamId,
    tournament?.type,
    isLigaTeamTournament,
  );
  // Keep the add-player draft and claim code alive while the form is hidden.
  const { newPlayer, setNewPlayer, newPlayerName, isAddingPlayer, createdClaimCode, addRosterPlayer } =
    useAddRosterPlayer(team?.id, setRoster);

  const actorRosterPlayer = roster.find((player) => player.userId === currentUser.id) ?? null;
  const canViewOpenedRoster = isLigaTeamTournament
    ? canViewTeamRoster({
        actorRole: permissions.role,
        actorTournamentTeamId: actorRosterPlayer?.tournamentTeamId ?? null,
        targetTournamentTeamId: teamId ?? null,
      })
    : permissions.canManagePlayers;
  const canEditOpenedRoster = isLigaTeamTournament
    ? canEditTeamRosterPlayer({
        actorRole: permissions.role,
        actorTournamentTeamId: actorRosterPlayer?.tournamentTeamId ?? null,
        targetTournamentTeamId: teamId ?? null,
      })
    : permissions.canManagePlayers;
  const canManageTeamIdentity = isLigaTeamTournament ? canEditOpenedRoster : permissions.canManagePlayers;
  const canAddRosterPlayers = isLigaTeamTournament && permissions.isOwner;
  const canDeleteRosterPlayers = isLigaTeamTournament && permissions.canDeletePlayers;
  const canOpenTeam = canViewOpenedRoster || canEditOpenedRoster;

  useEffect(() => {
    if (!team) {
      return;
    }

    setName(team.name);
    setImageUrl(team.imageUrl ?? '');
  }, [team]);

  if (
    !tournamentId ||
    !teamId ||
    !tournament ||
    tournament.type !== TournamentType.TEAMS ||
    tournament.membershipStatus === 'PENDING'
  ) {
    return <Navigate replace to={tournamentId ? `/tournaments/${tournamentId}` : '/tournaments'} />;
  }

  if (!isLoading && !canOpenTeam) {
    return <Navigate replace to={`/tournaments/${tournamentId}/teams`} />;
  }

  if (isLoading) {
    return (
      <section className={styles.page}>
        <BackToTeamsLink tournamentId={tournamentId} />
        <div aria-live="polite" className={styles.loadingState} role="status">
          <span aria-hidden="true" className={styles.loadingBadge} />
          <span>Cargando editor del equipo...</span>
        </div>
      </section>
    );
  }

  if (hasLoadError) {
    return (
      <section className={styles.page}>
        <BackToTeamsLink tournamentId={tournamentId} />
        <div className={styles.stateCard}>
          <Users aria-hidden="true" size={31} strokeWidth={1.6} />
          <h1>No pudimos cargar el editor</h1>
          <p>Revisá tu conexión e intentá nuevamente.</p>
          <button onClick={retry} type="button">
            Reintentar
          </button>
        </div>
      </section>
    );
  }

  if (!team) {
    return <Navigate replace to={`/tournaments/${tournamentId}/teams`} />;
  }

  const trimmedName = name.trim();
  const trimmedImageUrl = imageUrl.trim();
  const confirmingPlayer = roster.find((player) => player.id === confirmingPlayerId);

  const saveTeamIdentity: FormEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();

    if (!trimmedName) {
      return;
    }

    setIsSubmitting(true);
    try {
      await sileo.promise(
        apiClient.updateTournamentTeam(team.id, {
          name: trimmedName,
          imageUrl: trimmedImageUrl || null,
        }),
        {
          loading: { title: 'Guardando equipo...' },
          success: { title: 'Equipo actualizado' },
          error: { title: 'No se pudo actualizar el equipo' },
        },
      );

      setTeams((current) =>
        current.map((item) =>
          item.id === team.id
            ? { ...item, name: trimmedName, imageUrl: trimmedImageUrl || null }
            : item,
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={styles.page}>
      <div aria-hidden="true" className={styles.pitchDecoration} />

      <BackToTeamsLink tournamentId={tournamentId} />

      <header className={styles.hero}>
        <p className={styles.eyebrow}>Edición de equipo</p>
        <h1>
          Definí cómo se ve
          <span>{team.name}.</span>
        </h1>
        <p>{tournament.name}</p>
      </header>

      {canManageTeamIdentity ? (
        <TeamIdentityForm
          imageUrl={imageUrl}
          isSubmitting={isSubmitting}
          name={name}
          onCancel={() => navigate(`/tournaments/${tournamentId}/teams`)}
          onImageUrlChange={setImageUrl}
          onNameChange={setName}
          onSubmit={saveTeamIdentity}
        />
      ) : null}

      {isLigaTeamTournament ? (
        <section aria-labelledby="team-roster-title" className={styles.formSections}>
          <TeamRosterList
            actorRole={permissions.role}
            actorTournamentTeamId={actorRosterPlayer?.tournamentTeamId ?? null}
            canDeleteRosterPlayers={canDeleteRosterPlayers}
            deletingPlayerId={deletingPlayerId}
            onRequestDelete={setConfirmingPlayerId}
            roster={roster}
            teamName={team.name}
            tournamentId={tournamentId}
          />

          {canAddRosterPlayers ? (
            <AddRosterPlayerForm
              createdClaimCode={createdClaimCode}
              isAddingPlayer={isAddingPlayer}
              newPlayer={newPlayer}
              newPlayerName={newPlayerName}
              onChange={setNewPlayer}
              onSubmit={addRosterPlayer}
              teamName={team.name}
            />
          ) : null}
        </section>
      ) : null}

      {confirmingPlayer ? (
        <ConfirmModal
          confirmText="Eliminar"
          isConfirming={deletingPlayerId === confirmingPlayer.id}
          message={`Esta acción elimina a ${confirmingPlayer.nickname || confirmingPlayer.name} del plantel.`}
          onCancel={() => setConfirmingPlayerId(null)}
          onConfirm={async () => {
            setDeletingPlayerId(confirmingPlayer.id);
            try {
              await sileo.promise(apiClient.removeTournamentTeamRosterPlayer(team.id, confirmingPlayer.id), {
                loading: { title: 'Eliminando jugador...' },
                success: { title: 'Jugador eliminado' },
                error: { title: 'No se pudo eliminar el jugador' },
              });
              setRoster((current) => current.filter((player) => player.id !== confirmingPlayer.id));
              setConfirmingPlayerId(null);
            } finally {
              setDeletingPlayerId(null);
            }
          }}
          title="Confirmar eliminación"
        />
      ) : null}
    </section>
  );
}
