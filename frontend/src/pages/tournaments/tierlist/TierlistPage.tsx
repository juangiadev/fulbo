import type { PlayerContract } from '@shared/contracts';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { apiClient } from '../../../api/client';
import { ContentSpinner } from '../../../components/ContentSpinner';
import { useTournamentPermissions } from '../../../hooks/useTournamentPermissions';
import { useAppContext } from '../../../state/AppContext';
import buttonStyles from '../../../styles/Button.module.css';
import styles from './TierlistPage.module.css';

const TIER_LEVELS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;

type RankingMetric = 'ability' | 'velocity' | 'position';

interface TierRow {
  label: string;
  value: string | number;
  players: PlayerContract[];
  order: number;
}

const RANKING_OPTIONS: Array<{ value: RankingMetric; label: string }> = [
  { value: 'ability', label: 'Habilidad' },
  { value: 'velocity', label: 'Velocidad' },
  { value: 'position', label: 'Posición' },
];

const VELOCITY_LEVELS = [
  { value: 'ALTA', label: 'Alta' },
  { value: 'MEDIA', label: 'Media' },
  { value: 'BAJA', label: 'Baja' },
  { value: 'undefined', label: 'Sin definir' },
] as const;

const POSITION_LEVELS = [
  { value: 'ARQUERO', label: 'Arquero' },
  { value: 'DEFENSIVO', label: 'Defensivo' },
  { value: 'OFENSIVO', label: 'Ofensivo' },
  { value: 'undefined', label: 'Sin definir' },
] as const;

function getTierRowBackground(metric: RankingMetric, value: string | number, order: number) {
  if (metric === 'velocity') {
    const isUndefined = value === 'undefined';
    const isMedium = value === 'MEDIA';
    const hue = value === 'ALTA' ? 132 : isMedium ? 48 : 0;
    const saturation = isUndefined ? 0 : 82;
    const lightness = isMedium ? 42 : isUndefined ? 34 : 38;
    return `linear-gradient(90deg, hsla(${hue}, ${saturation}%, ${lightness}%, 0.95) 0%, hsla(${hue}, ${saturation}%, ${Math.max(20, lightness - 12)}%, 0.88) 22%, rgba(16, 18, 24, 0.92) 100%)`;
  }

  if (metric === 'position') {
    const hue = value === 'undefined' ? 0 : 188;
    const saturation = value === 'undefined' ? 0 : 82;
    const lightness = value === 'undefined' ? 34 : 42;
    return `linear-gradient(90deg, hsla(${hue}, ${saturation}%, ${lightness}%, 0.95) 0%, hsla(${hue}, ${saturation}%, ${lightness - 12}%, 0.88) 22%, rgba(16, 18, 24, 0.92) 100%)`;
  }

  const hue = Math.max(0, 132 - order * 18);
  return `linear-gradient(90deg, hsla(${hue}, 82%, 42%, 0.95) 0%, hsla(${hue}, 74%, 30%, 0.88) 22%, rgba(16, 18, 24, 0.92) 100%)`;
}

export function TierlistPage() {
  const { tournamentId } = useParams();
  const { data } = useAppContext();
  const [players, setPlayers] = useState<PlayerContract[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [rankingMetric, setRankingMetric] = useState<RankingMetric>('ability');

  const tournament = data.tournaments.find((item) => item.id === tournamentId);
  const permissions = useTournamentPermissions(tournamentId);

  useEffect(() => {
    if (!tournamentId) {
      return;
    }

    queueMicrotask(() => setIsLoading(true));
    void apiClient
      .getPlayers(tournamentId)
      .then(setPlayers)
      .finally(() => setIsLoading(false));
  }, [tournamentId]);

  const tierRows = useMemo<TierRow[]>(() => {
    const levels =
      rankingMetric === 'ability'
        ? TIER_LEVELS.map((value) => ({ value, label: String(value) }))
        : rankingMetric === 'velocity'
          ? VELOCITY_LEVELS
          : POSITION_LEVELS;
    const groupedPlayers = new Map<string | number, PlayerContract[]>();

    for (const { value } of levels) {
      groupedPlayers.set(value, []);
    }

    for (const player of players) {
      const value =
        rankingMetric === 'ability'
          ? Math.min(10, Math.max(0, player.ability ?? 0))
          : rankingMetric === 'velocity'
            ? player.velocidad ?? 'undefined'
            : player.posicion ?? 'undefined';
      const row = groupedPlayers.get(value);
      if (row) {
        row.push(player);
      }
    }

    return levels.map(({ value, label }, order) => ({
      label,
      value,
      order,
      players: (groupedPlayers.get(value) ?? []).sort((left, right) => {
        const leftName = left.nickname?.trim() || left.name;
        const rightName = right.nickname?.trim() || right.name;
        return leftName.localeCompare(rightName, 'es');
      }),
    }));
  }, [players, rankingMetric]);

  if (!tournamentId || !tournament) {
    return <Navigate replace to="/tournaments" />;
  }

  if (!permissions.canViewTierlist) {
    return <Navigate replace to={`/tournaments/${tournamentId}`} />;
  }

  return (
    <section className={styles.section}>
      <div className={styles.headerRow}>
        <div>
          <h2>Tierlist</h2>
          <p className={styles.subtitle}>{tournament.name}</p>
        </div>
        <Link className={buttonStyles.ghost} to={`/tournaments/${tournamentId}`}>
          Volver
        </Link>
      </div>

      {isLoading ? (
        <ContentSpinner />
      ) : (
        <>
          <div aria-label="Ordenar por" className={styles.rankingTabs} role="tablist">
            {RANKING_OPTIONS.map((option) => (
              <button
                aria-selected={rankingMetric === option.value}
                className={rankingMetric === option.value ? styles.rankingTabActive : styles.rankingTab}
                key={option.value}
                onClick={() => setRankingMetric(option.value)}
                role="tab"
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className={styles.rows}>
            {tierRows.map((row) => (
              <article
                className={styles.row}
                key={String(row.value)}
                style={{ background: getTierRowBackground(rankingMetric, row.value, row.order) }}
              >
                <div className={styles.levelCell}>
                  <strong className={styles.levelValue}>{row.label}</strong>
                </div>

                <div className={styles.playersCell}>
                {row.players.length > 0 ? (
                  row.players.map((player) => (
                    <span className={styles.playerChip} key={player.id}>
                      {player.nickname?.trim() || player.name}
                    </span>
                  ))
                ) : (
                  <span className={styles.emptyState}>Sin jugadores en este nivel</span>
                )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
