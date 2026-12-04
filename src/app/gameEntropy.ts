export const gameEntropy = {
  id: () => crypto.randomUUID(),
  random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000,
};
