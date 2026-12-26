import type { PlayerContract } from '@shared/contracts';
import { PlayerPosicion, PlayerVelocidad } from '@shared/enums';
import { Eye, EyeOff } from 'lucide-react';
import type { CSSProperties } from 'react';
import styles from './MatchLineupPlayer.module.css';

const velocityCells = {
  [PlayerVelocidad.BAJA]: { label: 'Baja', className: styles.velocityLow },
  [PlayerVelocidad.MEDIA]: { label: 'Media', className: styles.velocityMedium },
  [PlayerVelocidad.ALTA]: { label: 'Alta', className: styles.velocityHigh },
};

const positionCells = {
  [PlayerPosicion.ARQUERO]: { short: 'ARQ', label: 'Arquero', className: styles.positionGoalkeeper },
  [PlayerPosicion.DEFENSIVO]: { short: 'DEF', label: 'Defensor', className: styles.positionDefender },
  [PlayerPosicion.OFENSIVO]: { short: 'DEL', label: 'Delantero', className: styles.positionAttacker },
};

function getLineupColorStyle(hex: string | undefined): CSSProperties | undefined {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) {
    return undefined;
  }

  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;

  return {
    '--lineup-background': hex,
    // Choose whichever of black or white has higher contrast with this color.
    '--lineup-text': luminance > Math.sqrt(0.05 * 1.05) - 0.05 ? '#000' : '#fff',
  } as CSSProperties;
}

interface MatchLineupPlayerProps {
  name: string;
  teamColor?: string;
  privateDetails?: Pick<PlayerContract, 'ability' | 'velocidad' | 'posicion'>;
  showAbility?: boolean;
}

export function MatchLineupPlayer({
  name,
  teamColor,
  privateDetails,
  showAbility = true,
}: MatchLineupPlayerProps) {
  const velocity = privateDetails?.velocidad ? velocityCells[privateDetails.velocidad] : null;
  const position = privateDetails?.posicion ? positionCells[privateDetails.posicion] : null;

  return (
    <span
      className={`${styles.retroDetails} ${
        privateDetails ? (showAbility ? styles.withAbility : styles.withTraits) : ''
      }`}
      style={getLineupColorStyle(teamColor)}
    >
      <span className={`${styles.retroCell} ${styles.playerName}`}>{name}</span>
      {privateDetails && showAbility ? (
        <span className={`${styles.retroCell} ${styles.abilityCell}`}>
          <span className={styles.visuallyHidden}>Habilidad: {privateDetails.ability ?? 'Sin datos'}</span>
          <span aria-hidden="true">{privateDetails.ability ?? '—'}</span>
        </span>
      ) : null}
      {privateDetails ? (
        <>
          <span className={`${styles.retroCell} ${velocity?.className ?? ''}`}>
            <span className={styles.visuallyHidden}>Velocidad: {velocity?.label ?? 'Sin datos'}</span>
            <span aria-hidden="true">{velocity ? 'VEL' : '—'}</span>
          </span>
          <span className={`${styles.retroCell} ${position?.className ?? ''}`}>
            <span className={styles.visuallyHidden}>Posición: {position?.label ?? 'Sin datos'}</span>
            <span aria-hidden="true">{position?.short ?? '—'}</span>
          </span>
        </>
      ) : null}
    </span>
  );
}

interface MatchLineupAbilityToggleProps {
  showAbility: boolean;
  onToggle: () => void;
  className: string;
}

export function MatchLineupAbilityToggle({
  showAbility,
  onToggle,
  className,
}: MatchLineupAbilityToggleProps) {
  return (
    <button
      aria-label="Visibilidad de habilidades de jugadores"
      aria-pressed={showAbility}
      className={className}
      onClick={onToggle}
      type="button"
    >
      {showAbility ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
      {showAbility ? 'Ocultar habilidades' : 'Mostrar habilidades'}
    </button>
  );
}
