// Test worker: allocates until the heap limit kills it (simulates a decompression bomb).
const hoard = [];
for (;;) hoard.push(new Array(100_000).fill({ x: Math.random() }));
