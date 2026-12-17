import type { PlayerContract } from '@shared/contracts';
import { PlayerRole, TournamentFormat, TournamentType } from '@shared/enums';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, UsersRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { sileo } from 'sileo';
import { apiClient } from '../../../api/client';
import { useAppContext } from '../../../state/AppContext';
import styles from './CopyPlayersPage.module.css';

type SourcePlayer = Pick<PlayerContract, 'id' | 'name' | 'nickname'>;

type TournamentDraft = {
  name: string;
  type: TournamentType;
  format?: TournamentFormat;
};

function isTournamentDraft(value: unknown): value is TournamentDraft {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const draft = value as Partial<TournamentDraft>;
  return (
    typeof draft.name === 'string' &&
    (draft.type === TournamentType.USER || draft.type === TournamentType.TEAMS) &&
    (draft.type !== TournamentType.TEAMS ||
      draft.format === TournamentFormat.LIGA ||
      draft.format === TournamentFormat.COPA)
  );
}

export function CopyPlayersPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { createTournament, data, getMyRole, loadTournaments } = useAppContext();
  const draft = isTournamentDraft(location.state) ? location.state : null;
  const [isChoosingPlayers, setIsChoosingPlayers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sourceTournamentId, setSourceTournamentId] = useState('');
  const [sourcePlayers, setSourcePlayers] = useState<SourcePlayer[]>([]);
  const [selectedSourcePlayerIds, setSelectedSourcePlayerIds] = useState<Set<string>>(new Set());
  const [isLoadingSourcePlayers, setIsLoadingSourcePlayers] = useState(false);
  const [sourcePlayersError, setSourcePlayersError] = useState<string | null>(null);

  useEffect(() => {
    void loadTournaments();
  }, [loadTournaments]);

  useEffect(() => {
    let cancelled = false;

    setSelectedSourcePlayerIds(new Set());
    setSourcePlayers([]);
    setSourcePlayersError(null);

    if (!sourceTournamentId) {
      setIsLoadingSourcePlayers(false);
      return;
    }

    setIsLoadingSourcePlayers(true);
    void apiClient
      .getCopySourcePlayers(sourceTournamentId)
      .then((players) => {
        if (!cancelled) {
          setSourcePlayers(players);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSourcePlayersError('No se pudieron cargar los jugadores del torneo.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSourcePlayers(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sourceTournamentId]);

  if (!draft) {
    return <Navigate replace to="/tournaments/new" />;
  }

  const copyableTournaments = data.tournaments.filter((item) => {
    const role = getMyRole(item.id);
    return role === PlayerRole.OWNER || role === PlayerRole.ADMIN;
  });
  const allSourcePlayersSelected =
    sourcePlayers.length > 0 && selectedSourcePlayerIds.size === sourcePlayers.length;

  const create = async (sourcePlayerIds: string[] = []) => {
    setIsSubmitting(true);
    try {
      await sileo.promise(
        createTournament({
          ...draft,
          ...(sourceTournamentId && sourcePlayerIds.length > 0
            ? { sourceTournamentId, sourcePlayerIds }
            : {}),
        }),
        {
          loading: { title: 'Creando torneo...' },
          success: { title: 'Torneo creado' },
          error: { title: 'No se pudo guardar el torneo' },
        },
      );
      navigate('/tournaments', { replace: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={styles.page}>
      <div aria-hidden="true" className={styles.pitchDecoration} />
      <main className={styles.content}>
        <p className={styles.eyebrow}>Crear torneo · paso 2 de 2</p>
        <h1>{isChoosingPlayers ? 'Elegí los jugadores a traer' : '¿Querés traer jugadores de torneos pasados?'}</h1>
        <p className={styles.lead}>
          {isChoosingPlayers
            ? 'Elegí un torneo que administrás y marcá los jugadores que querés copiar.'
            : 'Podés empezar con una lista vacía o copiar solo los jugadores que necesitás. Sus perfiles y usuarios vinculados se conservan; equipos e historial no.'}
        </p>

        {!isChoosingPlayers ? (
          <section aria-labelledby="start-title" className={styles.panel}>
            <h2 id="start-title">Elegí cómo empezar</h2>
            <div className={styles.choices}>
              <button className={styles.choiceButton} onClick={() => setIsChoosingPlayers(true)} type="button">
                <UsersRound aria-hidden="true" size={22} />
                <span>
                  <strong>Traer jugadores</strong>
                  <small>Elegí un torneo y marcá jugadores individuales.</small>
                </span>
                <ArrowRight aria-hidden="true" size={20} />
              </button>
              <button
                className={styles.choiceButton}
                disabled={isSubmitting}
                onClick={() => void create()}
                type="button"
              >
                <Check aria-hidden="true" size={22} />
                <span>
                  <strong>Empezar sin jugadores</strong>
                  <small>Vas a poder sumarlos más adelante.</small>
                </span>
                {isSubmitting ? <LoaderCircle aria-hidden="true" className={styles.spinner} size={20} /> : null}
              </button>
            </div>
            <div className={styles.actions}>
              <button className={styles.backButton} onClick={() => navigate(-1)} type="button">
                <ArrowLeft aria-hidden="true" size={18} />
                Volver a datos del torneo
              </button>
            </div>
          </section>
        ) : (
          <section aria-labelledby="player-copy-title" className={styles.panel}>
            <h2 id="player-copy-title">Jugadores para el nuevo torneo</h2>
            <label className={styles.fieldLabel} htmlFor="source-tournament">
              Torneo de origen
              <select
                id="source-tournament"
                onChange={(event) => setSourceTournamentId(event.target.value)}
                value={sourceTournamentId}
              >
                <option value="">Elegí un torneo</option>
                {copyableTournaments.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            {sourceTournamentId ? (
              <div aria-live="polite" className={styles.playerList}>
                {isLoadingSourcePlayers ? <p className={styles.state}>Cargando jugadores...</p> : null}
                {sourcePlayersError ? <p className={styles.error}>{sourcePlayersError}</p> : null}
                {!isLoadingSourcePlayers && !sourcePlayersError ? (
                  <>
                    <label className={styles.selectAll}>
                      <input
                        checked={allSourcePlayersSelected}
                        disabled={sourcePlayers.length === 0}
                        onChange={(event) =>
                          setSelectedSourcePlayerIds(
                            event.target.checked
                              ? new Set(sourcePlayers.map((player) => player.id))
                              : new Set(),
                          )
                        }
                        type="checkbox"
                      />
                      Seleccionar todos ({selectedSourcePlayerIds.size}/{sourcePlayers.length})
                    </label>
                    {sourcePlayers.length === 0 ? <p className={styles.state}>Este torneo no tiene jugadores para copiar.</p> : null}
                    <div className={styles.playerChecklist}>
                      {sourcePlayers.map((player) => (
                        <label className={styles.playerOption} key={player.id}>
                          <input
                            checked={selectedSourcePlayerIds.has(player.id)}
                            onChange={(event) => {
                              setSelectedSourcePlayerIds((current) => {
                                const next = new Set(current);
                                if (event.target.checked) {
                                  next.add(player.id);
                                } else {
                                  next.delete(player.id);
                                }
                                return next;
                              });
                            }}
                            type="checkbox"
                          />
                          {player.nickname || player.name}
                        </label>
                      ))}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            <div className={styles.actions}>
              <button className={styles.backButton} onClick={() => setIsChoosingPlayers(false)} type="button">
                <ArrowLeft aria-hidden="true" size={18} />
                Volver
              </button>
              <button
                className={styles.primaryButton}
                disabled={isSubmitting}
                onClick={() => void create(Array.from(selectedSourcePlayerIds))}
                type="button"
              >
                {isSubmitting ? 'Creando torneo...' : 'Crear torneo'}
                {isSubmitting ? <LoaderCircle aria-hidden="true" className={styles.spinner} size={20} /> : <ArrowRight aria-hidden="true" size={20} />}
              </button>
            </div>
          </section>
        )}
      </main>
    </section>
  );
}
