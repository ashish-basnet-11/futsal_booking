import { createContext, use, useState, type ReactNode } from 'react';

// TEMPORARY: the two sample players from the API's DevSeed. Login replaces this file.
export const PLAYERS = [
  { id: '00000000-0000-0000-0000-00000000000a', name: 'Player A' },
  { id: '00000000-0000-0000-0000-00000000000b', name: 'Player B' },
];

type Player = (typeof PLAYERS)[number];
const PlayerContext = createContext<{ player: Player; setPlayer: (player: Player) => void } | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [player, setPlayer] = useState(PLAYERS[0]);
  return <PlayerContext value={{ player, setPlayer }}>{children}</PlayerContext>;
}

export function usePlayer() {
  const value = use(PlayerContext);
  if (!value) throw new Error('usePlayer needs a PlayerProvider above it');
  return value;
}
