import type { PlayerContract } from '@shared/contracts';
import { DisplayPreference, type PlayerPosicion, type PlayerVelocidad } from '@shared/enums';
import { PRIVATE_PLAYER_FIELDS, type PrivatePlayerField } from '@shared/player-private-fields';
import { useState, type Dispatch, type FormEventHandler, type SetStateAction } from 'react';
import { sileo } from 'sileo';
import { apiClient } from '../../../../api/client';

export interface RosterPlayerFormState {
  name: string;
  nickname: string;
  imageUrl: string;
  favoriteTeamSlug: string;
  displayPreference: DisplayPreference;
  ability: string;
  injury: string;
  misses: number;
  velocidad: PlayerVelocidad | '';
  posicion: PlayerPosicion | '';
}

function getPrivatePlayerFields<T extends Record<PrivatePlayerField, unknown>>(
  values: T,
): Pick<T, PrivatePlayerField> {
  return Object.fromEntries(PRIVATE_PLAYER_FIELDS.map((field) => [field, values[field]])) as Pick<
    T,
    PrivatePlayerField
  >;
}

function emptyRosterPlayerForm(): RosterPlayerFormState {
  return {
    name: '',
    nickname: '',
    imageUrl: '',
    favoriteTeamSlug: '',
    displayPreference: DisplayPreference.IMAGE,
    ability: '',
    injury: '',
    misses: 0,
    velocidad: '',
    posicion: '',
  };
}

export function useAddRosterPlayer(
  teamId: string | undefined,
  setRoster: Dispatch<SetStateAction<PlayerContract[]>>,
) {
  const [isAddingPlayer, setIsAddingPlayer] = useState(false);
  const [createdClaimCode, setCreatedClaimCode] = useState('');
  const [newPlayer, setNewPlayer] = useState<RosterPlayerFormState>(() => emptyRosterPlayerForm());
  const newPlayerName = newPlayer.name.trim();

  const addRosterPlayer: FormEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    if (teamId === undefined || !newPlayerName) {
      return;
    }

    setIsAddingPlayer(true);
    try {
      const response = await sileo.promise(
        apiClient.createTournamentTeamRosterPlayer(teamId, {
          name: newPlayerName,
          nickname: newPlayer.nickname.trim() || undefined,
          imageUrl: newPlayer.imageUrl.trim() || undefined,
          favoriteTeamSlug: newPlayer.favoriteTeamSlug || undefined,
          ...getPrivatePlayerFields({
            ability: newPlayer.ability.trim() ? Number(newPlayer.ability) : undefined,
            injury: newPlayer.injury.trim() || undefined,
            misses: newPlayer.misses,
            velocidad: newPlayer.velocidad || undefined,
            posicion: newPlayer.posicion || undefined,
          }),
        }),
        {
          loading: { title: 'Creando jugador...' },
          success: { title: 'Jugador creado' },
          error: { title: 'No se pudo crear el jugador' },
        },
      );
      setRoster((current) => [...current, response.player]);
      setCreatedClaimCode(response.claimCode);
      setNewPlayer(emptyRosterPlayerForm());
    } finally {
      setIsAddingPlayer(false);
    }
  };

  return { newPlayer, setNewPlayer, newPlayerName, isAddingPlayer, createdClaimCode, addRosterPlayer };
}
