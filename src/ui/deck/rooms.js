/**
 * Every module and category is a room with its own four colors: the first lies where the words
 * are, the other three run into each other. DAY is for the light theme, NIGHT for the dark one.
 */
export const DAY = {
  timer: ['#ffe08a', '#ffb36b', '#ff8fa8', '#ffd0a0'],
  calc: ['#ffc4da', '#ff9fb5', '#ffbf7d', '#d9a8ff'],
  servers: ['#ffd3a1', '#ff9d9d', '#d98cf5', '#ffb679'],
  bolt: ['#c9b8ff', '#8fa8ff', '#7fd4ff', '#ffb8e0'],
  db: ['#a9dcff', '#86a8ff', '#b48dff', '#c6efff'],
  replicas: ['#c2c6ff', '#a08bff', '#ff9fd0', '#9fcbff'],
  shards: ['#9fe4ff', '#7db0ff', '#a48bff', '#d3f0ff'],
  rings: ['#e3c0ff', '#b48aff', '#ff9ccb', '#ffd7ae'],
  nodes: ['#ffe28f', '#ffb774', '#ff8f9e', '#ffcfe0'],
  queue: ['#ffd1b0', '#ff9e94', '#ffcf6e', '#ffb0d6'],
  ring: ['#a6d8ff', '#7ea4ff', '#a98dff', '#c9f1ff'],
  plug: ['#ffe58a', '#ffbe5e', '#ff9377', '#fff0b8'],
  lock: ['#b9c6ff', '#8b9aff', '#a8dcff', '#dcc0ff'],
  monitor: ['#a5e6ff', '#7fb4ff', '#8f8cff', '#d2dcff'],
  puzzle: ['#b9d2ff', '#a392ff', '#ff9dc9', '#c4ecff'],
  chat: ['#ffdf94', '#ffab7a', '#ff8fb4', '#ffd3c0'],
  play: ['#b4dcff', '#8a9dff', '#c18cff', '#ffc2dd'],
  pin: ['#a4dfff', '#84abff', '#b79bff', '#ffd9a8'],
  bars: ['#ffd9a6', '#ff9f8c', '#ff8fc0', '#ffe39a'],
  card: ['#c4ccff', '#9b8bff', '#7cc6ff', '#ffbfe2'],
};

export const NIGHT = {
  timer: ['#26102b', '#c4334f', '#8f2fb0', '#df5a45'],
  calc: ['#28102f', '#b02c78', '#6b34c4', '#d4506a'],
  servers: ['#26102c', '#bd3a5c', '#7a35c2', '#dd6048'],
  bolt: ['#17143a', '#4a3bd0', '#2f7fd6', '#9a3b9c'],
  db: ['#101a3d', '#2f5fd8', '#6a3fd6', '#1d8bc8'],
  replicas: ['#1a1440', '#5a41d0', '#b43f8c', '#2f6fd0'],
  shards: ['#0f1c40', '#2a72d8', '#5a48dc', '#1f9bd0'],
  rings: ['#22123c', '#7a3bd0', '#c2447f', '#4a46d8'],
  nodes: ['#28112c', '#c23a58', '#8a34bc', '#df6250'],
  queue: ['#28112a', '#c03c5c', '#9436a8', '#e0664c'],
  ring: ['#0f1a3e', '#2f62d8', '#6343d6', '#2196d0'],
  plug: ['#26122e', '#b93a66', '#6f38c6', '#dd6a50'],
  lock: ['#141840', '#4654d8', '#2b84cf', '#7c3fc4'],
  monitor: ['#0e1c3e', '#2374d2', '#4f4bdc', '#25a4cf'],
  puzzle: ['#16183e', '#5546d6', '#a83f90', '#2c86cc'],
  chat: ['#27112e', '#c43a60', '#8b35bd', '#df6450'],
  play: ['#13183e', '#4657d8', '#8a3fcc', '#2b8bd0'],
  pin: ['#0f1c40', '#2f6cd8', '#6e45d6', '#b6458f'],
  bars: ['#28112a', '#c23f55', '#a23495', '#e0694c'],
  card: ['#16163e', '#5543d6', '#2a86d2', '#a43f94'],
};

/** Inline style that gives one element the colors of a room, whatever room is open. */
export const roomVars = (name) => DAY[name].map((color, i) => `--r${i}:${color}`).join(';');
