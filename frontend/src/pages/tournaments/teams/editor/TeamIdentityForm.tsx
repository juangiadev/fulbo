import { ArrowRight, Eye, Image, LoaderCircle, Shield } from 'lucide-react';
import type { FormEventHandler } from 'react';
import styles from '../EditPage.module.css';

const TEAM_NAME_MAX_LENGTH = 120;

function getTeamInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'E';
}

interface TeamIdentityFormProps {
  name: string;
  imageUrl: string;
  isSubmitting: boolean;
  onNameChange: (name: string) => void;
  onImageUrlChange: (imageUrl: string) => void;
  onCancel: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
}

export function TeamIdentityForm({
  name,
  imageUrl,
  isSubmitting,
  onNameChange,
  onImageUrlChange,
  onCancel,
  onSubmit,
}: TeamIdentityFormProps) {
  const trimmedName = name.trim();
  const trimmedImageUrl = imageUrl.trim();
  const previewName = trimmedName || 'Equipo';

  return (
    <form className={styles.formLayout} onSubmit={onSubmit}>
      <div className={styles.formSections}>
        <section aria-labelledby="team-identity-title" className={styles.formCard}>
          <div className={styles.cardHeading}>
            <span aria-hidden="true" className={styles.cardIcon}>
              <Shield size={22} />
            </span>
            <div>
              <p className={styles.eyebrow}>Datos públicos</p>
              <h2 id="team-identity-title">Identidad del equipo</h2>
              <p>Estos datos aparecen en partidos, tablas y tarjetas del torneo.</p>
            </div>
          </div>

          <div className={styles.fieldsGrid}>
            <label>
              Nombre
              <input
                disabled={isSubmitting}
                maxLength={TEAM_NAME_MAX_LENGTH}
                onChange={(event) => onNameChange(event.target.value)}
                required
                value={name}
              />
            </label>
          </div>
        </section>

        <section aria-labelledby="team-image-title" className={styles.formCard}>
          <div className={styles.cardHeading}>
            <span aria-hidden="true" className={styles.cardIcon}>
              <Image size={22} />
            </span>
            <div>
              <p className={styles.eyebrow}>Presentación visual</p>
              <h2 id="team-image-title">Escudo o imagen</h2>
              <p>Usá una URL para identificar al equipo. Si no carga, mostramos la inicial.</p>
            </div>
          </div>

          <div className={styles.fieldsGrid}>
            <label className={styles.fullField}>
              URL de imagen
              <input
                aria-describedby="team-image-help"
                disabled={isSubmitting}
                onChange={(event) => onImageUrlChange(event.target.value)}
                placeholder="https://..."
                type="url"
                value={imageUrl}
              />
              <span className={styles.fieldHint} id="team-image-help">
                Campo opcional. Pegá un enlace público al escudo o foto del equipo.
              </span>
            </label>
          </div>
        </section>
      </div>

      <aside className={styles.previewColumn}>
        <div className={styles.previewCard}>
          <div className={styles.previewTopline}>
            <span>Vista previa</span>
            <Eye aria-hidden="true" size={17} />
          </div>
          <div className={styles.previewBody}>
            <span className={styles.previewBadgeWrap}>
              {trimmedImageUrl ? (
                <img alt="" className={styles.previewImage} src={trimmedImageUrl} />
              ) : (
                <span className={styles.previewFallback}>{getTeamInitial(previewName)}</span>
              )}
            </span>
            <p>Equipo de Liga</p>
            <h2>{previewName}</h2>
            <small>{trimmedImageUrl ? 'Imagen personalizada' : 'Inicial automática'}</small>
          </div>
        </div>

        <div className={styles.formActions}>
          <button
            className={styles.cancelButton}
            disabled={isSubmitting}
            onClick={onCancel}
            type="button"
          >
            Cancelar
          </button>
          <button className={styles.saveButton} disabled={isSubmitting || !trimmedName} type="submit">
            <span>{isSubmitting ? 'Guardando...' : 'Guardar cambios'}</span>
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className={styles.spinner} size={20} />
            ) : (
              <ArrowRight aria-hidden="true" size={20} />
            )}
          </button>
        </div>
      </aside>
    </form>
  );
}
