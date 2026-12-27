/** Games with a finished component (see src/components/arena/games/registry.tsx). Cabinets only open these. */
export const PLAYABLE = new Set<string>(["speed-round", "daily-challenge",
  "survival", "tf-blitz", "flashcard-match", "memory-flip", "odd-one-out", "fill-the-gap", "word-scramble", "term-hangman", "word-search", "crossword", "definition-bingo",
  "tug-of-war", "buzzer-battle", "quiz-board", "connect-four", "spin-the-wheel", "answer-auction",
  "shift-the-curve", "diagram-builder", "supply-chain", "chain-reaction", "sort-it-out", "balance-it", "ledger-detective", "break-even-challenge", "ratio-racer", "depreciation-drop", "percent-pop", "exchange-express", "elasticity-slider", "pricing-game", "stock-market", "budget-balancer", "cash-flow-river", "invoice-inspector", "market-mayor", "run-the-business",
  "escape-room", "case-detective", "market-tycoon", "endless-runner", "boss-battle",
  "command-word-dash", "mark-it", "spot-the-mistake", "formula-forge",
]);
