import type { MiniGameId } from '../../kernel/types/activity';

export interface ArcadeStationAnchor {
  id: string;
  gameId: Exclude<MiniGameId, 'gomoku'>;
  nameVi: string;
  hintVi: string;
  x: number;
  z: number;
  rotationY: number;
  interactRadius: number;
  primaryColor: string;
  screenColor: string;
}

/**
 * Compact non-blocking arcade stations placed neatly along the South wall of Zone A06
 * (X: [-4, 6], Z: [5, 12]), well clear of Gomoku table (-1, 8.5), sofa (3.25, 10.625),
 * plants, and walking aisles.
 */
export const ARCADE_STATIONS: readonly ArcadeStationAnchor[] = [
  {
    id: 'arcade-snake',
    gameId: 'snake',
    nameVi: 'Máy Arcade Snake',
    hintVi: 'Nhấn E để chơi Snake (A06)',
    x: -2.125,
    z: 11.125,
    rotationY: Math.PI,
    interactRadius: 1.9,
    primaryColor: '#15803d',
    screenColor: '#4ade80',
  },
  {
    id: 'arcade-tetris',
    gameId: 'tetris',
    nameVi: 'Máy Arcade Tetris',
    hintVi: 'Nhấn E để chơi Tetris (A06)',
    x: -1.0,
    z: 11.125,
    rotationY: Math.PI,
    interactRadius: 1.9,
    primaryColor: '#4338ca',
    screenColor: '#60a5fa',
  },
  {
    id: 'arcade-memory',
    gameId: 'memory',
    nameVi: 'Bàn Lật Thẻ Văn Phòng',
    hintVi: 'Nhấn E để chơi Lật Thẻ (A06)',
    x: 0.125,
    z: 11.125,
    rotationY: Math.PI,
    interactRadius: 1.9,
    primaryColor: '#be185d',
    screenColor: '#f472b6',
  },
] as const;
