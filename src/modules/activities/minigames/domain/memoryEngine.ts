export interface MemoryCard {
  id: string;
  pairId: string;
  labelVi: string;
  accentColor: string;
  symbol: string;
  flipped: boolean;
  matched: boolean;
}

export interface MemoryGameState {
  cards: MemoryCard[];
  flippedIndices: number[];
  movesCount: number;
  matchesFound: number;
  totalPairs: number;
  score: number;
  locked: boolean;
  completed: boolean;
}

const OFFICE_CARD_PAIRS: ReadonlyArray<{
  pairId: string;
  labelVi: string;
  accentColor: string;
  symbol: string;
}> = [
  { pairId: 'coffee', labelVi: 'Cà phê', accentColor: '#d97706', symbol: 'CF' },
  { pairId: 'laptop', labelVi: 'Laptop', accentColor: '#2563eb', symbol: 'LP' },
  { pairId: 'cactus', labelVi: 'Xương rồng', accentColor: '#16a34a', symbol: 'XR' },
  { pairId: 'corgi', labelVi: 'Corgi', accentColor: '#ea580c', symbol: 'CG' },
  { pairId: 'lamp', labelVi: 'Đèn bàn', accentColor: '#ca8a04', symbol: 'DB' },
  { pairId: 'headset', labelVi: 'Tai nghe', accentColor: '#7c3aed', symbol: 'TN' },
  { pairId: 'gift', labelVi: 'Hộp quà', accentColor: '#db2777', symbol: 'HQ' },
  { pairId: 'trophy', labelVi: 'Cúp vàng', accentColor: '#0f766e', symbol: 'CV' },
];

export function createInitialMemoryState(rng: () => number = Math.random): MemoryGameState {
  const deck: MemoryCard[] = [];
  for (const pair of OFFICE_CARD_PAIRS) {
    deck.push({
      id: `${pair.pairId}-a`,
      pairId: pair.pairId,
      labelVi: pair.labelVi,
      accentColor: pair.accentColor,
      symbol: pair.symbol,
      flipped: false,
      matched: false,
    });
    deck.push({
      id: `${pair.pairId}-b`,
      pairId: pair.pairId,
      labelVi: pair.labelVi,
      accentColor: pair.accentColor,
      symbol: pair.symbol,
      flipped: false,
      matched: false,
    });
  }

  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }

  return {
    cards: deck,
    flippedIndices: [],
    movesCount: 0,
    matchesFound: 0,
    totalPairs: OFFICE_CARD_PAIRS.length,
    score: 0,
    locked: false,
    completed: false,
  };
}

export function flipMemoryCard(state: MemoryGameState, index: number): MemoryGameState {
  if (state.completed || state.locked) return state;
  const target = state.cards[index];
  if (!target || target.flipped || target.matched) return state;
  if (state.flippedIndices.includes(index)) return state;

  const nextCards = state.cards.map((c, idx) => (idx === index ? { ...c, flipped: true } : c));
  const nextFlipped = [...state.flippedIndices, index];

  if (nextFlipped.length < 2) {
    return {
      ...state,
      cards: nextCards,
      flippedIndices: nextFlipped,
    };
  }

  const [firstIdx, secondIdx] = nextFlipped;
  const first = nextCards[firstIdx];
  const second = nextCards[secondIdx];
  const nextMoves = state.movesCount + 1;

  if (first.pairId === second.pairId) {
    const matchedCards = nextCards.map((c, idx) =>
      idx === firstIdx || idx === secondIdx ? { ...c, matched: true, flipped: true } : c,
    );
    const nextMatches = state.matchesFound + 1;
    const completed = nextMatches >= state.totalPairs;
    const efficiencyBonus = completed ? Math.max(0, (24 - nextMoves) * 12) : 0;
    return {
      ...state,
      cards: matchedCards,
      flippedIndices: [],
      movesCount: nextMoves,
      matchesFound: nextMatches,
      score: state.score + 25 + efficiencyBonus,
      locked: false,
      completed,
    };
  }

  return {
    ...state,
    cards: nextCards,
    flippedIndices: nextFlipped,
    movesCount: nextMoves,
    locked: true,
  };
}

export function resolveMemoryMismatch(state: MemoryGameState): MemoryGameState {
  if (!state.locked || state.flippedIndices.length !== 2) return state;
  const [a, b] = state.flippedIndices;
  const nextCards = state.cards.map((c, idx) =>
    idx === a || idx === b ? { ...c, flipped: false } : c,
  );
  return {
    ...state,
    cards: nextCards,
    flippedIndices: [],
    locked: false,
  };
}
