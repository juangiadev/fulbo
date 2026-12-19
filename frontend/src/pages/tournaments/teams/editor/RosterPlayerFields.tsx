import { PlayerPosicion, PlayerVelocidad } from '@shared/enums';
import { Activity, Clock3, HeartPulse } from 'lucide-react';
import { DisplayPreferenceSelect } from '../../../../components/DisplayPreferenceSelect';
import { FavoriteTeamSelect } from '../../../../components/FavoriteTeamSelect';
import styles from '../EditPage.module.css';
import type { RosterPlayerFormState } from './useAddRosterPlayer';

const PLAYER_NAME_MAX_LENGTH = 120;

export function RosterPlayerFields({
  canEditPrivateFields,
  disabled,
  form,
  onChange,
}: {
  canEditPrivateFields: boolean;
  disabled: boolean;
  form: RosterPlayerFormState;
  onChange: (form: RosterPlayerFormState) => void;
}) {
  return (
    <>
      <div className={styles.fieldsGrid}>
        <label>
          Nombre
          <input
            disabled={disabled}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
            required
            value={form.name}
          />
        </label>
        <label>
          Apodo
          <input
            disabled={disabled}
            maxLength={PLAYER_NAME_MAX_LENGTH}
            onChange={(event) => onChange({ ...form, nickname: event.target.value })}
            value={form.nickname}
          />
        </label>
        <label className={styles.fullField}>
          Foto de perfil
          <input
            disabled={disabled}
            onChange={(event) => onChange({ ...form, imageUrl: event.target.value })}
            placeholder="https://..."
            type="url"
            value={form.imageUrl}
          />
        </label>
        <div className={styles.teamField}>
          <span>Equipo favorito</span>
          <FavoriteTeamSelect
            disabled={disabled}
            onChange={(favoriteTeamSlug) => onChange({ ...form, favoriteTeamSlug })}
            value={form.favoriteTeamSlug}
          />
        </div>
        <div className={styles.displayField}>
          <span>Preferencia de visualización</span>
          <DisplayPreferenceSelect
            disabled={disabled}
            onChange={(displayPreference) => onChange({ ...form, displayPreference })}
            value={form.displayPreference}
          />
        </div>
      </div>

      {canEditPrivateFields ? (
        <div className={styles.fieldsGrid}>
          <label>
            Habilidad
            <span>
              <Activity aria-hidden="true" size={17} />
              <input
                disabled={disabled}
                max={10}
                min={1}
                onChange={(event) => onChange({ ...form, ability: event.target.value })}
                type="number"
                value={form.ability}
              />
            </span>
            <span className={styles.fieldHint}>Valor interno entre 1 y 10.</span>
          </label>
          <label>
            Lesión
            <span>
              <HeartPulse aria-hidden="true" size={17} />
              <input
                disabled={disabled}
                onChange={(event) => onChange({ ...form, injury: event.target.value })}
                placeholder="Sin lesión"
                value={form.injury}
              />
            </span>
          </label>
          <label>
            Faltas
            <span>
              <Clock3 aria-hidden="true" size={17} />
              <input
                disabled={disabled}
                min={0}
                onChange={(event) => onChange({ ...form, misses: Number(event.target.value) })}
                required
                type="number"
                value={form.misses}
              />
            </span>
          </label>
          <label>
            Velocidad
            <select
              disabled={disabled}
              onChange={(event) => onChange({ ...form, velocidad: event.target.value as PlayerVelocidad | '' })}
              value={form.velocidad}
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
              disabled={disabled}
              onChange={(event) => onChange({ ...form, posicion: event.target.value as PlayerPosicion | '' })}
              value={form.posicion}
            >
              <option value="">Sin definir</option>
              <option value={PlayerPosicion.ARQUERO}>Arquero</option>
              <option value={PlayerPosicion.DEFENSIVO}>Defensivo</option>
              <option value={PlayerPosicion.OFENSIVO}>Ofensivo</option>
            </select>
          </label>
        </div>
      ) : null}
    </>
  );
}
