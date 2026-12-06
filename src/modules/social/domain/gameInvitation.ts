import type { MiniGameId } from '../../../kernel/types/activity';

export const INVITABLE_GAMES = {
  gomoku: 'Cờ Caro với bot',
  snake: 'Rắn săn mồi',
  tetris: 'Xếp gạch',
  memory: 'Lật thẻ',
} satisfies Record<MiniGameId, string>;

export function gameInvitation(game: MiniGameId, recipient: string): string {
  return `Mời ${recipient} thử ${INVITABLE_GAMES[game]} và so điểm! [game:${game}]`;
}

export function readGameInvitation(text: string): { message: string; game: MiniGameId } | undefined {
  const match = /^(.*) \[game:(gomoku|snake|tetris|memory)\]$/.exec(text);
  if (match) return { message: match[1], game: match[2] as MiniGameId };
}
