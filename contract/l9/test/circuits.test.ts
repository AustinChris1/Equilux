/**
 * Circuit-level tests for Equilux v4 on Ledger 9 (Compact 0.36.1, runtime 0.21, where circuits are async): these drive the COMPILER-GENERATED
 * contract module (build/contract/index.js) through @midnight-ntwrk/compact-runtime
 * (real persistentHash, real Merkle tree, real disclose semantics, real ledger
 * state transitions). `pnpm compile` (or `pnpm compile:fast`) must have run first.
 *
 * v4 is batched: the payroll is committed and opened 16 rows at a time, and each
 * report is proven as begin → one batch per 16 records → finish, over sealed
 * running totals. The harness drives those steps the way the employer's software
 * does, keeping the sealed totals privately.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCircuitContext,
  createConstructorContext,
  sampleContractAddress,
  type CircuitContext,
} from "@midnight-ntwrk/compact-runtime";
import { Contract, ledger, pureCircuits, type Ledger, type Witnesses } from "../../build/contract/index.js";
import {
  addLevelBatch, addPayBatch, addVarBatch, assignBands, buildClaim, buildLevelClaim, buildVariableClaim, chunk, padOpenings, padRecords, padRows,
  zeroLevelTotals, zeroPayTotals, zeroVarTotals,
  type LevelClaim, type LevelTotals, type PayRecord, type PayTotals, type ReportClaim, type RowOpening, type VariableClaim, type VarTotals,
} from "../../deploy/claims.js";

type Slot = ReturnType<typeof padRecords>[number];

interface PrivateState {
  employeeSecret: Uint8Array;
  employeeRecord: [bigint, bigint, bigint, bigint, bigint];
  rowNonce: Uint8Array;
  employerSecret: Uint8Array;
  providerSecret: Uint8Array;
  councilSecret: Uint8Array;
  openings: RowOpening[];
  payroll: Slot[];
  claim: ReportClaim;
  variableClaim: VariableClaim;
  paySeal: { totals: PayTotals; claim: ReportClaim; salt: Uint8Array };
  variableSeal: { totals: VarTotals; claim: VariableClaim; salt: Uint8Array };
  levelClaim: LevelClaim;
  levelSeal: { totals: LevelTotals; claim: LevelClaim; salt: Uint8Array };
  nextSalt: Uint8Array;
}

const bytes32 = (seed: string): Uint8Array => {
  const b = new Uint8Array(32);
  for (let i = 0; i < seed.length && i < 32; i++) b[i] = seed.charCodeAt(i);
  return b;
};

const EMPLOYER_SK = bytes32("employer-secret");
const PROVIDER_SK = bytes32("payroll-provider-secret");
const COUNCIL_SK = bytes32("works-council-secret");
const COIN_PK = "0".repeat(64);

const rec = (name: string, salary: number, gender: 0 | 1, category: number, variable = 0, level = 0): PayRecord => ({
  salary: BigInt(salary), variable: BigInt(variable), gender: BigInt(gender), category: BigInt(category), level: BigInt(level), sk: bytes32(name),
});

// Basic pay: Engineering (0) and Sales (1) have ≥3 of each gender → disclosed;
// Operations (2) has one woman and one man → suppressed.
// Variable pay: 5 women and 7 men receive it. In Sales both groups have 3
// recipients → disclosed; in Engineering only 2 women do → suppressed.
// Job levels (for the level report): 0 under 50k, 1 for 50-59k, 2 for 60-69k, 3 from 70k. Engineering's
// women all sit on level 2 and its men on level 3: the level mix shows it, which is the point of publishing it.
const TEAM: PayRecord[] = [
  rec("ada", 60_000, 0, 0, 3_000, 2), rec("bea", 62_000, 0, 0, 4_000, 2), rec("cai", 64_000, 0, 0, 0, 2),
  rec("dan", 70_000, 1, 0, 6_000, 3), rec("eli", 72_000, 1, 0, 7_000, 3), rec("fox", 74_000, 1, 0, 5_000, 3),
  rec("gia", 50_000, 0, 1, 2_000, 1), rec("hal", 52_000, 0, 1, 2_500, 1), rec("ivy", 54_000, 0, 1, 3_000, 1),
  rec("jon", 53_000, 1, 1, 2_500, 1), rec("kai", 54_000, 1, 1, 3_500, 1), rec("leo", 55_000, 1, 1, 3_000, 1),
  rec("mia", 40_000, 0, 2, 0, 0), rec("ned", 45_000, 1, 2, 1_000, 0),
];

/** A deterministic company of n people across four categories, men paid a little more on average. */
function company(n: number): PayRecord[] {
  let s = 0x2f6b1d3;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const base = [62_000, 51_000, 41_000, 88_000];
  return Array.from({ length: n }, (_, i) => {
    const category = i % 4;
    const gender = (i * 7 + (i >> 3)) % 2 as 0 | 1;
    const salary = Math.round((base[category] * (0.85 + rnd() * 0.3) * (gender ? 1.06 : 1)) / 100) * 100;
    const variable = rnd() < 0.6 ? Math.round((salary * (0.03 + rnd() * 0.07)) / 50) * 50 : 0;
    const level = Math.min(3, Math.floor(rnd() * 3.2 + (gender ? 0.5 : 0)));
    return rec(`emp-${i}`, salary, gender, category, variable, level);
  });
}

// The nonce the provider prints on each employee's payslip.
const nonceOf = (r: PayRecord) => {
  const n = new Uint8Array(32);
  n.set(r.sk.slice(0, 28), 4);
  n.set([0x72, 0x6f, 0x77, 0x3a]); // "row:"
  return n;
};
const row = (r: PayRecord, nonce = nonceOf(r)) => pureCircuits.payrollRow(r.salary, r.variable, r.gender, r.category, r.level, nonce);
const openingsOf = (team: PayRecord[]) => padOpenings(team.map((r) => ({ salary: r.salary, variable: r.variable, gender: r.gender, category: r.category, level: r.level, nonce: nonceOf(r) })));

const witnesses: Witnesses<PrivateState> = {
  employeeSecret: ({ privateState }) => [privateState, privateState.employeeSecret],
  employeeRecord: ({ privateState }) => [privateState, privateState.employeeRecord],
  payrollRowNonce: ({ privateState }) => [privateState, privateState.rowNonce],
  employerSecret: ({ privateState }) => [privateState, privateState.employerSecret],
  providerSecret: ({ privateState }) => [privateState, privateState.providerSecret],
  councilSecret: ({ privateState }) => [privateState, privateState.councilSecret],
  payrollOpenings: ({ privateState }) => [privateState, privateState.openings],
  payrollRecords: ({ privateState }) => [privateState, privateState.payroll],
  reportClaim: ({ privateState }) => [privateState, privateState.claim],
  variableClaim: ({ privateState }) => [privateState, privateState.variableClaim],
  paySeal: ({ privateState }) => [privateState, privateState.paySeal],
  variableSeal: ({ privateState }) => [privateState, privateState.variableSeal],
  freshSalt: ({ privateState }) => [privateState, privateState.nextSalt],
  levelClaim: ({ privateState }) => [privateState, privateState.levelClaim],
  levelSeal: ({ privateState }) => [privateState, privateState.levelSeal],
};

let saltCounter = 0;
const nextSalt = () => bytes32(`salt-${++saltCounter}`);

class Harness {
  readonly contract = new Contract<PrivateState, Witnesses<PrivateState>>(witnesses);
  ctx!: CircuitContext<PrivateState>;

  /** Runtime 0.21: the constructor and every circuit are asynchronous. */
  static async create() {
    const h = new Harness();
    const initialPS: PrivateState = {
      employeeSecret: new Uint8Array(32),
      employeeRecord: [0n, 0n, 0n, 0n, 0n],
      rowNonce: new Uint8Array(32),
      employerSecret: EMPLOYER_SK,
      providerSecret: PROVIDER_SK,
      councilSecret: COUNCIL_SK,
      openings: padOpenings([]),
      payroll: padRecords([]),
      claim: buildClaim([]),
      variableClaim: buildVariableClaim([]),
      paySeal: { totals: zeroPayTotals(), claim: buildClaim([]), salt: new Uint8Array(32) },
      variableSeal: { totals: zeroVarTotals(), claim: buildVariableClaim([]), salt: new Uint8Array(32) },
      levelClaim: buildLevelClaim([]),
      levelSeal: { totals: zeroLevelTotals(), claim: buildLevelClaim([]), salt: new Uint8Array(32) },
      nextSalt: new Uint8Array(32),
    };
    const { currentContractState, currentPrivateState, currentZswapLocalState } = await h.contract.initialState(
      createConstructorContext(initialPS, COIN_PK),
      pureCircuits.publicKey(EMPLOYER_SK),
      pureCircuits.publicKey(PROVIDER_SK),
      pureCircuits.publicKey(COUNCIL_SK),
    );
    h.ctx = createCircuitContext(sampleContractAddress(), currentZswapLocalState, currentContractState, currentPrivateState);
    return h;
  }

  get ledger(): Ledger {
    return ledger(this.ctx.callContext.currentQueryContext.state);
  }

  private setPS(patch: Partial<PrivateState>) {
    // runtime 0.21 keeps the private state inside the call context
    this.ctx = { ...this.ctx, callContext: { ...this.ctx.callContext, currentPrivateState: { ...this.ctx.callContext.currentPrivateState!, ...patch } } };
  }

  async declareHeadcount(n: number, providerSk = PROVIDER_SK) {
    this.setPS({ providerSecret: providerSk });
    this.ctx = (await this.contract.impureCircuits.declareRoster(this.ctx, BigInt(n))).context;
  }

  async addRows(team: PayRecord[], providerSk = PROVIDER_SK, count = team.length) {
    this.setPS({ providerSecret: providerSk });
    this.ctx = (await this.contract.impureCircuits.addPayrollRows(this.ctx, padRows(team.map((r) => row(r))), BigInt(count))).context;
  }

  /** The provider declares the headcount and commits every row, 16 per batch; by default the council then opens them all. */
  async declareRoster(team: PayRecord[], providerSk = PROVIDER_SK, headcount = team.length, confirm = true) {
    await this.declareHeadcount(headcount, providerSk);
    for (const b of chunk(team)) await this.addRows(b, providerSk);
    if (confirm) for (const b of chunk(team)) await this.confirm(openingsOf(b));
  }

  /** The works council opens up to 16 committed rows. */
  async confirm(openings: RowOpening[], councilSk = COUNCIL_SK) {
    this.setPS({ councilSecret: councilSk, openings });
    this.ctx = (await this.contract.impureCircuits.confirmPayroll(this.ctx)).context;
  }

  /** The employee seals their record, opening it against their payroll row. */
  async enroll(r: PayRecord, nonce: Uint8Array = nonceOf(r)): Promise<Uint8Array> {
    this.setPS({ employeeSecret: r.sk, employeeRecord: [r.salary, r.variable, r.gender, r.category, r.level], rowNonce: nonce });
    const res = await this.contract.impureCircuits.enroll(this.ctx);
    this.ctx = res.context;
    return res.result;
  }

  // ── the pay report, step by step ──

  async beginPay(claim: ReportClaim, employerSk = EMPLOYER_SK) {
    const salt = nextSalt();
    this.setPS({ claim, employerSecret: employerSk, nextSalt: salt });
    this.ctx = (await this.contract.impureCircuits.beginReport(this.ctx)).context;
    this.setPS({ paySeal: { totals: zeroPayTotals(), claim, salt } });
  }

  /** One batch. `sealTotals` lets a test present different totals than the real ones. */
  async payBatch(batch: PayRecord[], sealTotals?: PayTotals) {
    const prev = this.ctx.callContext.currentPrivateState!.paySeal;
    const salt = nextSalt();
    this.setPS({ payroll: padRecords(batch), nextSalt: salt, paySeal: sealTotals ? { ...prev, totals: sealTotals } : prev });
    this.ctx = (await this.contract.impureCircuits.reportBatch(this.ctx)).context;
    this.setPS({ paySeal: { totals: addPayBatch(prev.totals, prev.claim, batch), claim: prev.claim, salt } });
  }

  async finishPay() {
    const res = await this.contract.impureCircuits.finishReport(this.ctx);
    this.ctx = res.context;
    return res.result;
  }

  async publish(records: PayRecord[], claim: ReportClaim = buildClaim(records), employerSk = EMPLOYER_SK) {
    await this.beginPay(claim, employerSk);
    for (const b of chunk(records)) await this.payBatch(b);
    return this.finishPay();
  }

  // ── the variable-pay report, step by step ──

  async beginVar(claim: VariableClaim, employerSk = EMPLOYER_SK) {
    const salt = nextSalt();
    this.setPS({ variableClaim: claim, employerSecret: employerSk, nextSalt: salt });
    this.ctx = (await this.contract.impureCircuits.beginVariableReport(this.ctx)).context;
    this.setPS({ variableSeal: { totals: zeroVarTotals(), claim, salt } });
  }

  async varBatch(batch: PayRecord[], bands: bigint[]) {
    const prev = this.ctx.callContext.currentPrivateState!.variableSeal;
    const salt = nextSalt();
    this.setPS({ payroll: padRecords(batch, bands), nextSalt: salt });
    this.ctx = (await this.contract.impureCircuits.variableBatch(this.ctx)).context;
    this.setPS({ variableSeal: { totals: addVarBatch(prev.totals, prev.claim, batch, bands), claim: prev.claim, salt } });
  }

  async finishVar() {
    const res = await this.contract.impureCircuits.finishVariableReport(this.ctx);
    this.ctx = res.context;
    return res.result;
  }

  async publishVariable(records: PayRecord[], claim: VariableClaim = buildVariableClaim(records), bands = assignBands(records), employerSk = EMPLOYER_SK) {
    await this.beginVar(claim, employerSk);
    const batches = chunk(records), bandBatches = chunk(bands);
    for (const [i, b] of batches.entries()) await this.varBatch(b, bandBatches[i]);
    return this.finishVar();
  }

  // ── the level report ──

  async publishLevels(records: PayRecord[], claim: LevelClaim = buildLevelClaim(records), employerSk = EMPLOYER_SK) {
    let salt = nextSalt();
    this.setPS({ levelClaim: claim, employerSecret: employerSk, nextSalt: salt });
    this.ctx = (await this.contract.impureCircuits.beginLevelReport(this.ctx)).context;
    let seal = { totals: zeroLevelTotals(), claim, salt };
    for (const b of chunk(records)) {
      salt = nextSalt();
      this.setPS({ payroll: padRecords(b), levelSeal: seal, nextSalt: salt });
      this.ctx = (await this.contract.impureCircuits.levelBatch(this.ctx)).context;
      seal = { totals: addLevelBatch(seal.totals, b), claim, salt };
    }
    this.setPS({ levelSeal: seal });
    const res = await this.contract.impureCircuits.finishLevelReport(this.ctx);
    this.ctx = res.context;
    return res.result;
  }

  async checkReceipt(cm: Uint8Array): Promise<boolean> {
    const path = this.ledger.commitments.findPathForLeaf(cm);
    if (!path) return false;
    const res = await this.contract.impureCircuits.checkReceipt(this.ctx, path);
    this.ctx = res.context;
    return res.result;
  }

  /** Full honest setup: payroll rows committed and opened, everyone enrolled. */
  async onboard(team: PayRecord[]) {
    await this.declareRoster(team);
    for (const r of team) await this.enroll(r);
  }
}

describe("roster and roles", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); });

  it("initializes public state with three role keys and no roster", async () => {
    expect(h.ledger.round).toBe(1n);
    expect(h.ledger.rosterDeclared).toBe(false);
    expect(h.ledger.declaredHeadcount).toBe(0n);
    expect(h.ledger.employerPk).toEqual(pureCircuits.publicKey(EMPLOYER_SK));
    expect(h.ledger.providerPk).toEqual(pureCircuits.publicKey(PROVIDER_SK));
    expect(h.ledger.councilPk).toEqual(pureCircuits.publicKey(COUNCIL_SK));
    expect(h.ledger.payrollConfirmed).toBe(false);
    expect(h.ledger.latestReport.is_some).toBe(false);
    expect(h.ledger.latestVariableReport.is_some).toBe(false);
  });

  it("only the payroll provider can declare and commit the payroll, not the employer", async () => {
    await expect((async () => await h.declareHeadcount(4, bytes32("intruder")))()).rejects.toThrow(/not the payroll provider/);
    await expect((async () => await h.declareHeadcount(4, EMPLOYER_SK))()).rejects.toThrow(/not the payroll provider/);
    await h.declareHeadcount(4);
    await expect((async () => await h.addRows(TEAM.slice(0, 4), EMPLOYER_SK))()).rejects.toThrow(/not the payroll provider/);
    await h.addRows(TEAM.slice(0, 4));
    expect(h.ledger.declaredHeadcount).toBe(4n);
    expect(h.ledger.payrollRows.size()).toBe(4n);
    expect(h.ledger.rosterDeclared).toBe(true);
    expect(h.ledger.payrollRows.member(row(TEAM[0]))).toBe(true);
  });

  it("the headcount is declared once and must fit the instance (512)", async () => {
    await expect((async () => await h.declareHeadcount(0))()).rejects.toThrow(/must not be empty/);
    await expect((async () => await h.declareHeadcount(513))()).rejects.toThrow(/512-person/);
    await h.declareHeadcount(512);
    await expect((async () => await h.declareHeadcount(3))()).rejects.toThrow(/already declared/);
  });

  it("rows are committed in batches until the headcount is reached, never past it", async () => {
    await h.declareHeadcount(20);
    await h.addRows(TEAM.slice(0, 10));
    expect(h.ledger.committedRows).toBe(10n);
    expect(h.ledger.rosterDeclared).toBe(false);
    await expect((async () => await h.addRows(TEAM.slice(0, 1).map((r) => ({ ...r, sk: bytes32("x") })), PROVIDER_SK, 11))()).rejects.toThrow(/more payroll rows than the declared headcount/);
    await h.addRows([...TEAM.slice(10), ...company(6)]);
    expect(h.ledger.committedRows).toBe(20n);
    expect(h.ledger.rosterDeclared).toBe(true);
    await expect((async () => await h.addRows([rec("late", 1, 0, 0)]))()).rejects.toThrow(/already committed/);
  });

  it("rejects a payroll with the same row twice, within or across batches", async () => {
    await h.declareHeadcount(4);
    await expect((async () => await h.addRows([TEAM[0], TEAM[0]]))()).rejects.toThrow(/duplicate payroll row/);
    await h.addRows([TEAM[0]]);
    await expect((async () => await h.addRows([TEAM[0]]))()).rejects.toThrow(/duplicate payroll row/);
  });

  it("padding past the batch count is ignored", async () => {
    await h.declareHeadcount(2);
    await h.addRows(TEAM.slice(0, 2));
    expect(h.ledger.payrollRows.size()).toBe(2n);
  });

  it("enrollment needs a confirmed roster and stops at its headcount", async () => {
    await expect((async () => await h.enroll(TEAM[0]))()).rejects.toThrow(/roster not yet declared/);
    await h.declareRoster(TEAM.slice(0, 2));
    await h.enroll(TEAM[0]);
    await h.enroll(TEAM[1]);
    // a third person matches no payroll row: the rows are the cap
    await expect((async () => await h.enroll(TEAM[2]))()).rejects.toThrow(/does not match any payroll row/);
    expect(h.ledger.enrolled).toBe(2n);
  });
});

describe("binding: every counted record is a provider payroll row", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.declareRoster(TEAM); });

  it("an employee's record opens to their payroll row and claims it", async () => {
    const cm = await h.enroll(TEAM[0]);
    expect(h.ledger.claimedRows.member(row(TEAM[0]))).toBe(true);
    expect(h.ledger.bound.member(cm)).toBe(true);
  });

  it("an employee cannot enroll a higher salary than payroll says", async () => {
    await expect((async () => await h.enroll({ ...TEAM[0], salary: 65_000n }))()).rejects.toThrow(/does not match any payroll row/);
  });

  it("gender, category and job level are bound too", async () => {
    await expect((async () => await h.enroll({ ...TEAM[0], category: 1n }))()).rejects.toThrow(/does not match any payroll row/);
    await expect((async () => await h.enroll({ ...TEAM[0], gender: 1n }))()).rejects.toThrow(/does not match any payroll row/);
    await expect((async () => await h.enroll({ ...TEAM[0], level: 3n }))()).rejects.toThrow(/does not match any payroll row/);
  });

  it("the right salary without the payslip nonce does not open the row", async () => {
    await expect((async () => await h.enroll(TEAM[0], bytes32("guessed-nonce")))()).rejects.toThrow(/does not match any payroll row/);
  });

  it("the employer cannot enroll an invented employee", async () => {
    await expect((async () => await h.enroll(rec("ghost", 60_000, 0, 0)))()).rejects.toThrow(/does not match any payroll row/);
  });

  it("a payroll row can be claimed only once", async () => {
    // Whoever holds Ada's payslip nonce could claim her row, once. Ada then
    // cannot enroll and sees it at once; the counted figure is still payroll's.
    await h.enroll({ ...TEAM[0], sk: bytes32("impostor") }, nonceOf(TEAM[0]));
    await expect((async () => await h.enroll(TEAM[0]))()).rejects.toThrow(/payroll row is already enrolled/);
  });
});

describe("enrollment and receipts", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.declareRoster(TEAM); });

  it("enroll inserts one commitment and one nullifier; the receipt verifies", async () => {
    const cm = await h.enroll(TEAM[0]);
    expect(h.ledger.enrolled).toBe(1n);
    expect(h.ledger.nullifiers.size()).toBe(1n);
    expect(await h.checkReceipt(cm)).toBe(true);
  });

  it("rejects double enrollment", async () => {
    await h.enroll(TEAM[0]);
    await expect((async () => await h.enroll(TEAM[0]))()).rejects.toThrow(/already enrolled/);
  });

  it("rejects a zero salary", async () => {
    const h2 = await Harness.create();
    const zed = rec("zed", 0, 0, 0);
    await h2.declareRoster([zed]);
    await expect((async () => await h2.enroll(zed))()).rejects.toThrow(/salary must be positive/);
  });

  it("variable pay is bound too", async () => {
    await expect((async () => await h.enroll({ ...TEAM[0], variable: 9_000n }))()).rejects.toThrow(/does not match any payroll row/);
  });

  it("the category is part of the commitment", async () => {
    const a1 = rec("same", 50_000, 0, 0);
    const b1 = rec("same", 50_000, 0, 1);
    const h1 = await Harness.create();
    await h1.declareRoster([a1]);
    const a = await h1.enroll(a1);
    const h2 = await Harness.create();
    await h2.declareRoster([b1]);
    const b = await h2.enroll(b1);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });
});

describe("works council: opens every committed payroll row", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.declareRoster(TEAM, PROVIDER_SK, TEAM.length, false); });

  it("enrollment stays closed until the council has opened every row", async () => {
    await expect((async () => await h.enroll(TEAM[0]))()).rejects.toThrow(/not yet confirmed by the works council/);
    await h.confirm(openingsOf(TEAM.slice(0, 8)));
    expect(h.ledger.payrollConfirmed).toBe(false);
    await expect((async () => await h.enroll(TEAM[0]))()).rejects.toThrow(/not yet confirmed by the works council/);
    await h.confirm(openingsOf(TEAM.slice(8)));
    expect(h.ledger.payrollConfirmed).toBe(true);
    await h.enroll(TEAM[0]);
  });

  it("only the works council can confirm, not the provider or the employer", async () => {
    await expect((async () => await h.confirm(openingsOf(TEAM), PROVIDER_SK))()).rejects.toThrow(/not the works council/);
    await expect((async () => await h.confirm(openingsOf(TEAM), EMPLOYER_SK))()).rejects.toThrow(/not the works council/);
  });

  it("a row the provider never committed cannot be opened", async () => {
    const wrong = openingsOf([{ ...TEAM[0], salary: 61_000n }, ...TEAM.slice(1)]);
    await expect((async () => await h.confirm(wrong))()).rejects.toThrow(/not in the committed payroll/);
  });

  it("the same row cannot be opened twice to pad the count, within or across batches", async () => {
    await expect((async () => await h.confirm(openingsOf([TEAM[0], TEAM[0], ...TEAM.slice(2)])))()).rejects.toThrow(/opened twice/);
    await h.confirm(openingsOf(TEAM.slice(0, 5)));
    await expect((async () => await h.confirm(openingsOf(TEAM.slice(4, 9))))()).rejects.toThrow(/opened twice/);
  });

  it("an empty opening batch is refused", async () => {
    await expect((async () => await h.confirm(openingsOf([])))()).rejects.toThrow(/opened no rows/);
  });

  it("confirms once per round", async () => {
    await h.confirm(openingsOf(TEAM));
    await expect((async () => await h.confirm(openingsOf(TEAM)))()).rejects.toThrow(/already confirmed/);
  });
});

describe("pay report: proven statistics", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.onboard(TEAM); });

  it("publishes mean, median and per-category figures for the full set", async () => {
    const claim = buildClaim(TEAM);
    const report = await h.publish(TEAM, claim);
    expect(report.headcountWomen).toBe(7n);
    expect(report.headcountMen).toBe(7n);
    expect(report.meanGapBps).toBe(claim.meanGapBps);
    expect(report.meanGapBps).toBe(969n); // 9.69%, as in Wave 2
    expect(report.gapFavorsMen).toBe(true);
    expect(report.medianGapBps).toBe(claim.medianGapBps);
    expect(report.medianFavorsMen).toBe(true);
    expect(h.ledger.latestReport.is_some).toBe(true);
    expect(h.ledger.payOpen).toBe(false);
  });

  it("the lower median is exact: women 54k, men 55k", async () => {
    const claim = buildClaim(TEAM);
    expect(claim.medianWomen).toBe(54_000n);
    expect(claim.medianMen).toBe(55_000n);
    await h.publish(TEAM, claim);
  });

  it("discloses a category only when both cohorts reach k = 3", async () => {
    const report = await h.publish(TEAM);
    const [eng, sales, ops, empty] = report.categories;
    expect(eng.disclosed).toBe(true);
    expect(eng.meanWomen).toBe(62_000n);
    expect(eng.meanMen).toBe(72_000n);
    expect(eng.gapAtOrAbove5pct).toBe(true); // 13.88%
    expect(sales.disclosed).toBe(true);
    expect(sales.meanGapBps).toBe(370n); // 3.70%, below the 5% line
    expect(sales.gapAtOrAbove5pct).toBe(false);
    expect(ops.disclosed).toBe(false); // 1 woman, 1 man → suppressed
    expect(ops.headcountWomen).toBe(1n);
    expect(ops.meanWomen).toBe(0n);
    expect(ops.meanMen).toBe(0n);
    expect(empty.headcountWomen + empty.headcountMen).toBe(0n);
  });
});

describe("pay report: every lie is rejected", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.onboard(TEAM); });

  it("rejects a report by anyone but the employer", async () => {
    await expect((async () => await h.publish(TEAM, buildClaim(TEAM), PROVIDER_SK))()).rejects.toThrow(/not the employer/);
  });

  it("rejects a report that omits an enrolled employee", async () => {
    const cherryPicked = TEAM.slice(1);
    await expect((async () => await h.publish(cherryPicked, buildClaim(cherryPicked)))()).rejects.toThrow(/does not match the payroll provider's roster/);
  });

  it("rejects a false mean gap, one basis point either way", async () => {
    const claim = buildClaim(TEAM);
    await expect((async () => await h.publish(TEAM, { ...claim, meanGapBps: claim.meanGapBps + 1n }))()).rejects.toThrow(/claimed gap too high/);
    await expect((async () => await h.publish(TEAM, { ...claim, meanGapBps: claim.meanGapBps - 1n }))()).rejects.toThrow(/claimed gap too low/);
  });

  it("rejects a false median", async () => {
    const claim = buildClaim(TEAM);
    await expect((async () => await h.publish(TEAM, { ...claim, medianWomen: 62_000n }))()).rejects.toThrow(/median is too high/);
    await expect((async () => await h.publish(TEAM, { ...claim, medianMen: 53_000n }))()).rejects.toThrow(/median is too low/);
  });

  it("rejects a false category mean", async () => {
    const claim = buildClaim(TEAM);
    const bad = [...claim.catMeanWomen];
    bad[0] = 65_000n;
    await expect((async () => await h.publish(TEAM, { ...claim, catMeanWomen: bad }))()).rejects.toThrow(/category mean too high/);
  });

  it("rejects a false category gap", async () => {
    const claim = buildClaim(TEAM);
    const bad = [...claim.catGapBps];
    bad[1] = 0n;
    await expect((async () => await h.publish(TEAM, { ...claim, catGapBps: bad }))()).rejects.toThrow(/claimed gap too low/);
  });

  it("rejects a batch that changes anyone's pay", async () => {
    const lowered = [{ ...TEAM[3], salary: 60_000n }, ...TEAM.filter((_, i) => i !== 3)];
    await expect((async () => await h.publish(lowered, buildClaim(lowered)))()).rejects.toThrow(/does not match what its employee enrolled/);
  });

  it("rejects duplicate records in a batch", async () => {
    const padded = [TEAM[0], TEAM[0], ...TEAM.slice(2)];
    await expect((async () => await h.publish(padded, buildClaim(padded)))()).rejects.toThrow(/duplicate record|already counted/);
  });

  it("rejects a report when not everyone on the declared roster has enrolled", async () => {
    const h2 = await Harness.create();
    await h2.declareRoster(TEAM); // payroll says 14 people
    const present = TEAM.slice(0, 12); // only 12 enrolled: 2 stayed silent
    for (const r of present) await h2.enroll(r);
    await expect((async () => await h2.publish(present))()).rejects.toThrow(/does not match the payroll provider's roster/);
  });
});

describe("batched reports: sealed totals", () => {
  const big = company(40);
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.onboard(big); });

  it("a 40-person company proves in three batches and matches a direct computation", async () => {
    const claim = buildClaim(big);
    const r = await h.publish(big, claim);
    expect(r.meanGapBps).toBe(claim.meanGapBps);
    expect(r.headcountWomen + r.headcountMen).toBe(40n);
    expect(h.ledger.payProcessed).toBe(40n);
  });

  it("the running totals never appear in public state: only a 32-byte seal that changes every batch", async () => {
    await h.beginPay(buildClaim(big));
    const s0 = Buffer.from(h.ledger.paySealed).toString("hex");
    await h.payBatch(big.slice(0, 16));
    const s1 = Buffer.from(h.ledger.paySealed).toString("hex");
    expect(s1).not.toBe(s0);
    expect(h.ledger.paySealed.length).toBe(32);
    expect(h.ledger.payProcessed).toBe(16n);
    // the ledger has no sum or median field at all, only the seal and a processed count
    expect(Object.keys(h.ledger).filter((k) => /sum|median|mean/i.test(k))).toEqual([]);
  });

  it("rejects a batch that presents different running totals than the seal", async () => {
    await h.beginPay(buildClaim(big));
    await h.payBatch(big.slice(0, 16));
    const real = h.ctx.callContext.currentPrivateState!.paySeal.totals;
    await expect((async () => await h.payBatch(big.slice(16, 32), { ...real, sumW: real.sumW - 10_000n }))()).rejects.toThrow(/sealed totals do not match/);
  });

  it("rejects counting the same employee in two batches", async () => {
    await h.beginPay(buildClaim(big));
    await h.payBatch(big.slice(0, 16));
    await expect((async () => await h.payBatch([big[3], ...big.slice(16, 31)]))()).rejects.toThrow(/already counted in this report/);
  });

  it("rejects finishing before every batch is in", async () => {
    await h.beginPay(buildClaim(big));
    await h.payBatch(big.slice(0, 16));
    await h.payBatch(big.slice(16, 32));
    await expect((async () => await h.finishPay())()).rejects.toThrow(/does not match the payroll provider's roster/);
  });

  it("rejects a batch or a finish with no report begun", async () => {
    await expect((async () => await h.payBatch(big.slice(0, 16)))()).rejects.toThrow(/no pay report in progress/);
    await expect((async () => await h.finishPay())()).rejects.toThrow(/no pay report in progress/);
  });

  it("a report can be begun again; the new one counts everyone afresh", async () => {
    await h.beginPay(buildClaim(big));
    await h.payBatch(big.slice(0, 16));
    const r = await h.publish(big); // begins a new report
    expect(r.headcountWomen + r.headcountMen).toBe(40n);
  });

  it("a false median is caught even when the records are spread over batches", async () => {
    const claim = buildClaim(big);
    await expect((async () => await h.publish(big, { ...claim, medianWomen: claim.medianWomen + 5_000n }))()).rejects.toThrow(/median is too high/);
  });

  it("variable-pay quartile bands stay in pay order across batches", async () => {
    const bands = assignBands(big);
    // swap the bands of the lowest earner in batch 1 and the highest earner in batch 3
    const tot = (i: number) => big[i].salary + big[i].variable;
    const pick = (from: number, to: number, better: (a: bigint, b: bigint) => boolean) => {
      let best = from;
      for (let i = from; i < to; i++) if (better(tot(i), tot(best))) best = i;
      return best;
    };
    const low = pick(0, 16, (a, b) => a < b), high = pick(32, 40, (a, b) => a > b);
    expect(bands[low]).toBeLessThan(bands[high]);
    [bands[low], bands[high]] = [bands[high], bands[low]];
    await expect((async () => await h.publishVariable(big, undefined, bands))()).rejects.toThrow(/out of pay order/);
  });

  it("quartile cut points must be in order", async () => {
    const claim = buildVariableClaim(big);
    await expect((async () => await h.publishVariable(big, { ...claim, cuts: [claim.cuts[2], claim.cuts[1], claim.cuts[0]] }))()).rejects.toThrow(/cut points are out of order/);
  });
});

describe("variable-pay report: the rest of Article 9", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.onboard(TEAM); });

  it("publishes recipients, variable-pay mean and median gaps", async () => {
    const claim = buildVariableClaim(TEAM);
    const r = await h.publishVariable(TEAM, claim);
    expect(r.headcountWomen).toBe(7n);
    expect(r.recipientsWomen).toBe(5n); // (e): 5 of 7 women
    expect(r.recipientsMen).toBe(7n);   // (e): 7 of 7 men
    expect(r.gapDefined).toBe(true);
    expect(r.meanGapBps).toBe(claim.meanGapBps);
    expect(r.meanFavorsMen).toBe(true);
    expect(claim.medianWomen).toBe(3_000n);
    expect(claim.medianMen).toBe(3_500n);
    expect(r.medianGapBps).toBe(claim.medianGapBps);
    expect(h.ledger.latestVariableReport.is_some).toBe(true);
  });

  it("splits the workforce into pay quartiles of 3, 4, 3 and 4", async () => {
    const r = await h.publishVariable(TEAM);
    const sizes = r.quartiles.map((q) => Number(q.women + q.men));
    expect(sizes).toEqual([3, 4, 3, 4]);
    // by total pay: bottom mia, ned, gia · top bea, dan, eli, fox
    expect(r.quartiles[0]).toEqual({ women: 2n, men: 1n });
    expect(r.quartiles[3]).toEqual({ women: 1n, men: 3n });
  });

  it("variable pay per category, suppressed below three recipients", async () => {
    const [eng, sales, ops] = await h.publishVariable(TEAM).categories;
    expect(eng.disclosed).toBe(false); // only 2 women in Engineering receive variable pay
    expect(eng.recipientsWomen).toBe(2n);
    expect(sales.disclosed).toBe(true);
    expect(sales.meanGapBps).toBe(buildVariableClaim(TEAM).catGapBps[1]);
    expect(ops.disclosed).toBe(false);
  });

  it("rejects a false variable-pay gap, one basis point either way", async () => {
    const claim = buildVariableClaim(TEAM);
    await expect((async () => await h.publishVariable(TEAM, { ...claim, meanGapBps: claim.meanGapBps + 1n }))()).rejects.toThrow(/claimed gap too high/);
    await expect((async () => await h.publishVariable(TEAM, { ...claim, meanGapBps: claim.meanGapBps - 1n }))()).rejects.toThrow(/claimed gap too low/);
  });

  it("rejects a false variable-pay median", async () => {
    const claim = buildVariableClaim(TEAM);
    await expect((async () => await h.publishVariable(TEAM, { ...claim, medianWomen: 4_000n }))()).rejects.toThrow(/variable-pay median is too high/);
  });

  it("rejects quartile bands out of pay order", async () => {
    const bands = assignBands(TEAM);
    const top = TEAM.findIndex((r) => r.salary === 74_000n);
    const bottom = TEAM.findIndex((r) => r.salary === 40_000n);
    [bands[top], bands[bottom]] = [bands[bottom], bands[top]];
    await expect((async () => await h.publishVariable(TEAM, undefined, bands))()).rejects.toThrow(/out of pay order/);
  });

  it("rejects bands that are not quarters", async () => {
    // every record in band 0 with cut points that let them all in
    const claim = { ...buildVariableClaim(TEAM), cuts: [10n ** 9n, 10n ** 9n, 10n ** 9n] };
    await expect((async () => await h.publishVariable(TEAM, claim, TEAM.map(() => 0n)))()).rejects.toThrow(/split the workforce into quarters/);
  });

  it("rejects a batch that changes anyone's variable pay", async () => {
    const edited = [{ ...TEAM[3], variable: 1_000n }, ...TEAM.filter((_, i) => i !== 3)];
    await expect((async () => await h.publishVariable(edited))()).rejects.toThrow(/does not match what its employee enrolled/);
  });

  it("rejects a report by anyone but the employer", async () => {
    await expect((async () => await h.publishVariable(TEAM, undefined, undefined, PROVIDER_SK))()).rejects.toThrow(/not the employer/);
  });

  it("with no women receiving variable pay, no gap may be claimed", async () => {
    const noBonusForWomen = TEAM.map((r) => (r.gender === 0n ? { ...r, variable: 0n } : r));
    const h2 = await Harness.create();
    await h2.onboard(noBonusForWomen);
    await expect((async () => await h2.publishVariable(noBonusForWomen, { ...buildVariableClaim(noBonusForWomen), meanGapBps: 1_000n }))()).rejects.toThrow(/without recipients of both genders/);
    const r = await h2.publishVariable(noBonusForWomen);
    expect(r.gapDefined).toBe(false);
    expect(r.recipientsWomen).toBe(0n);
  });
});

describe("level report: the gap inside equal job levels", () => {
  let h: Harness;
  beforeEach(async () => { h = await Harness.create(); await h.onboard(TEAM); });

  it("publishes each level's mix, the gaps where both groups reach k = 3, and the adjusted gap", async () => {
    const claim = buildLevelClaim(TEAM);
    const r = await h.publishLevels(TEAM, claim);
    const mix = r.levels.map((l) => [Number(l.women), Number(l.men)]);
    expect(mix).toEqual([[1, 1], [3, 3], [3, 0], [0, 3]]); // Engineering's women on level 2, its men on level 3
    expect(r.levels[1].disclosed).toBe(true);
    expect(r.levels[1].gapBps).toBe(370n); // 52k vs 54k: 3.70%
    expect(r.levels[2].disclosed).toBe(false); // no men on level 2: no gap can be shown
    expect(r.adjustedGapBps).toBe(370n);
    expect(r.adjustedCovers).toBe(6n); // only level 1 enters the adjusted gap
    expect(r.adjustedFavorsMen).toBe(true);
    expect(h.ledger.latestLevelReport.is_some).toBe(true);
  });

  it("rejects a false level gap or a false adjusted gap", async () => {
    const claim = buildLevelClaim(TEAM);
    const bad = [...claim.gapBps];
    bad[1] = 0n;
    await expect((async () => await h.publishLevels(TEAM, { ...claim, gapBps: bad }))()).rejects.toThrow(/claimed gap too low/);
    await expect((async () => await h.publishLevels(TEAM, { ...claim, adjustedGapBps: 0n }))()).rejects.toThrow(/level-adjusted gap is wrong/);
  });

  it("refuses a gap for a level with fewer than three women or men", async () => {
    const claim = buildLevelClaim(TEAM);
    const bad = [...claim.gapBps];
    bad[2] = 100n;
    await expect((async () => await h.publishLevels(TEAM, { ...claim, gapBps: bad }))()).rejects.toThrow(/fewer than three women or men/);
  });

  it("rejects a batch that moves anyone to another level", async () => {
    const moved = [{ ...TEAM[0], level: 3n }, ...TEAM.slice(1)];
    await expect((async () => await h.publishLevels(moved))()).rejects.toThrow(/does not match what its employee enrolled/);
  });
});

describe("company size: 250 employees, the Directive's annual-report threshold", () => {
  it("roster, council, 250 enrollments and both reports, in batches of 16", async () => {
    const staff = company(250);
    const h = await Harness.create();
    await h.onboard(staff);
    expect(h.ledger.committedRows).toBe(250n);
    expect(h.ledger.openedRows).toBe(250n);
    expect(h.ledger.enrolled).toBe(250n);

    const claim = buildClaim(staff);
    const pay = await h.publish(staff, claim);
    expect(pay.headcountWomen + pay.headcountMen).toBe(250n);
    expect(pay.meanGapBps).toBe(claim.meanGapBps);
    expect(pay.medianGapBps).toBe(claim.medianGapBps);
    pay.categories.forEach((c, i) => expect(c.meanGapBps).toBe(claim.catGapBps[i]));

    const vclaim = buildVariableClaim(staff);
    const variable = await h.publishVariable(staff, vclaim);
    expect(variable.meanGapBps).toBe(vclaim.meanGapBps);
    const sizes = variable.quartiles.map((q) => Number(q.women + q.men));
    expect(sizes).toEqual([62, 63, 62, 63]); // ⌊b·250/4⌋ boundaries

    const lclaim = buildLevelClaim(staff);
    const levels = await h.publishLevels(staff, lclaim);
    expect(levels.adjustedGapBps).toBe(lclaim.adjustedGapBps);
    expect(levels.levels.reduce((a, l) => a + l.women + l.men, 0n)).toBe(250n);
  }, 600_000);
});
