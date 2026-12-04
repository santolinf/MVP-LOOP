// Test worker: never posts a result (simulates a parser stuck on a hostile file).
import { setInterval } from "node:timers";

setInterval(() => {}, 1000);
