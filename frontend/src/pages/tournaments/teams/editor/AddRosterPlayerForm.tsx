import { ArrowRight, CheckCircle2, Clipboard, LoaderCircle, UserRoundPlus } from 'lucide-react';
import type { FormEventHandler } from 'react';
import { sileo } from 'sileo';
import styles from '../EditPage.module.css';
import { RosterPlayerFields } from './RosterPlayerFields';
import type { RosterPlayerFormState } from './useAddRosterPlayer';

interface AddRosterPlayerFormProps {
  teamName: string;
  newPlayer: RosterPlayerFormState;
  newPlayerName: string;
  isAddingPlayer: boolean;
  createdClaimCode: string;
  onChange: (form: RosterPlayerFormState) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
}

export function AddRosterPlayerForm({
  teamName,
  newPlayer,
  newPlayerName,
  isAddingPlayer,
  createdClaimCode,
  onChange,
  onSubmit,
}: AddRosterPlayerFormProps) {
  return (
    <section aria-labelledby="add-roster-player-title" className={styles.formCard}>
      <div className={styles.cardHeading}>
        <span aria-hidden="true" className={styles.cardIcon}>
          <UserRoundPlus size={22} />
        </span>
        <div>
          <p className={styles.eyebrow}>Nuevo jugador</p>
          <h2 id="add-roster-player-title">Sumá un jugador a {teamName}</h2>
          <p>Creá el perfil y compartí el código personal para que lo reclame.</p>
        </div>
      </div>

      <form className={styles.formSections} onSubmit={onSubmit}>
        <RosterPlayerFields
          canEditPrivateFields
          disabled={isAddingPlayer}
          form={newPlayer}
          onChange={onChange}
        />

        {createdClaimCode ? (
          <div className={styles.formCard}>
            <div className={styles.cardHeading}>
              <span aria-hidden="true" className={styles.cardIcon}>
                <CheckCircle2 size={22} />
              </span>
              <div>
                <p className={styles.eyebrow}>Código personal</p>
                <h3>{createdClaimCode}</h3>
                <p>Compartilo con el jugador para que reclame su perfil.</p>
              </div>
            </div>
            <button
              className={styles.cancelButton}
              onClick={async () => {
                await navigator.clipboard.writeText(createdClaimCode);
                sileo.info({ title: 'Código copiado' });
              }}
              type="button"
            >
              <Clipboard aria-hidden="true" size={18} />
              Copiar código
            </button>
          </div>
        ) : null}

        <button className={styles.saveButton} disabled={isAddingPlayer || !newPlayerName} type="submit">
          <span>{isAddingPlayer ? 'Creando jugador...' : 'Crear jugador'}</span>
          {isAddingPlayer ? (
            <LoaderCircle aria-hidden="true" className={styles.spinner} size={20} />
          ) : (
            <ArrowRight aria-hidden="true" size={20} />
          )}
        </button>
      </form>
    </section>
  );
}
