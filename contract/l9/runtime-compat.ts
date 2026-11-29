// Compact runtime 0.21 (Ledger 9), with the one call the Ledger 8 code uses in its old form:
// createCircuitContext(address, coinPublicKeyOrZswapState, contractState, privateState) became a single options
// object with a circuitId. The compiled circuits do not check that id (only the constructor sets one), so calls in the
// old form get a neutral id. Everything else is the 0.21 runtime unchanged.
import * as rt from "./node_modules/@midnight-ntwrk/compact-runtime/dist/index.js";

export * from "./node_modules/@midnight-ntwrk/compact-runtime/dist/index.js";

export const createCircuitContext = (...a: any[]): any =>
  a.length === 1 && a[0] && typeof a[0] === "object" && "contractAddress" in a[0]
    ? (rt.createCircuitContext as any)(a[0])
    : (rt.createCircuitContext as any)({ circuitId: "call", contractAddress: a[0], coinPublicKeyOrZswapState: a[1], contractState: a[2], privateState: a[3] });
