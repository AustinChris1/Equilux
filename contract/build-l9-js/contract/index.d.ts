import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type CategoryStats = { headcountWomen: bigint;
                              headcountMen: bigint;
                              disclosed: boolean;
                              meanWomen: bigint;
                              meanMen: bigint;
                              meanGapBps: bigint;
                              gapFavorsMen: boolean;
                              gapAtOrAbove5pct: boolean
                            };

export type PayReport = { round: bigint;
                          headcountWomen: bigint;
                          headcountMen: bigint;
                          meanGapBps: bigint;
                          gapFavorsMen: boolean;
                          meanGapAtOrAbove5pct: boolean;
                          medianGapBps: bigint;
                          medianFavorsMen: boolean;
                          categories: CategoryStats[]
                        };

export type VariableCategoryStats = { recipientsWomen: bigint;
                                      recipientsMen: bigint;
                                      disclosed: boolean;
                                      meanGapBps: bigint;
                                      gapFavorsMen: boolean
                                    };

export type QuartileBand = { women: bigint; men: bigint };

export type VariablePayReport = { round: bigint;
                                  headcountWomen: bigint;
                                  headcountMen: bigint;
                                  recipientsWomen: bigint;
                                  recipientsMen: bigint;
                                  gapDefined: boolean;
                                  meanGapBps: bigint;
                                  meanFavorsMen: boolean;
                                  medianGapBps: bigint;
                                  medianFavorsMen: boolean;
                                  quartiles: QuartileBand[];
                                  categories: VariableCategoryStats[]
                                };

export type LevelStats = { women: bigint;
                           men: bigint;
                           disclosed: boolean;
                           gapBps: bigint;
                           gapFavorsMen: boolean
                         };

export type LevelReport = { round: bigint;
                            levels: LevelStats[];
                            adjustedGapBps: bigint;
                            adjustedFavorsMen: boolean;
                            adjustedCovers: bigint
                          };

export type LevelClaim = { gapBps: bigint[]; adjustedGapBps: bigint };

export type LevelTotals = { n: bigint;
                            levW: bigint[];
                            levM: bigint[];
                            levSumW: bigint[];
                            levSumM: bigint[]
                          };

export type LevelSeal = { totals: LevelTotals;
                          claim: LevelClaim;
                          salt: Uint8Array
                        };

export type EnrolledRecord = { salary: bigint;
                               variable: bigint;
                               gender: bigint;
                               category: bigint;
                               level: bigint;
                               sk: Uint8Array;
                               active: boolean;
                               band: bigint
                             };

export type RowOpening = { salary: bigint;
                           variable: bigint;
                           gender: bigint;
                           category: bigint;
                           level: bigint;
                           nonce: Uint8Array;
                           active: boolean
                         };

export type ReportClaim = { meanGapBps: bigint;
                            medianWomen: bigint;
                            medianMen: bigint;
                            medianGapBps: bigint;
                            catMeanWomen: bigint[];
                            catMeanMen: bigint[];
                            catGapBps: bigint[]
                          };

export type VariableClaim = { meanGapBps: bigint;
                              medianWomen: bigint;
                              medianMen: bigint;
                              medianGapBps: bigint;
                              catGapBps: bigint[];
                              cuts: bigint[]
                            };

export type PayTotals = { n: bigint;
                          nW: bigint;
                          nM: bigint;
                          sumW: bigint;
                          sumM: bigint;
                          belowW: bigint;
                          upToW: bigint;
                          belowM: bigint;
                          upToM: bigint;
                          catW: bigint[];
                          catM: bigint[];
                          catSumW: bigint[];
                          catSumM: bigint[]
                        };

export type PaySeal = { totals: PayTotals; claim: ReportClaim; salt: Uint8Array
                      };

export type VarTotals = { n: bigint;
                          nW: bigint;
                          nM: bigint;
                          rW: bigint;
                          rM: bigint;
                          sW: bigint;
                          sM: bigint;
                          belowW: bigint;
                          upToW: bigint;
                          belowM: bigint;
                          upToM: bigint;
                          catRW: bigint[];
                          catRM: bigint[];
                          catSW: bigint[];
                          catSM: bigint[];
                          bandW: bigint[];
                          bandM: bigint[];
                          below: bigint[]
                        };

export type VarSeal = { totals: VarTotals;
                        claim: VariableClaim;
                        salt: Uint8Array
                      };

export type Witnesses<PS> = {
  employeeSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  employeeRecord(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, [bigint,
                                                                              bigint,
                                                                              bigint,
                                                                              bigint,
                                                                              bigint]];
  payrollRowNonce(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  employerSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  providerSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  councilSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  payrollOpenings(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, RowOpening[]];
  payrollRecords(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, EnrolledRecord[]];
  reportClaim(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, ReportClaim];
  variableClaim(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, VariableClaim];
  paySeal(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, PaySeal];
  variableSeal(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, VarSeal];
  levelClaim(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, LevelClaim];
  levelSeal(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, LevelSeal];
  freshSalt(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
}

export type ImpureCircuits<PS> = {
  declareRoster(context: __compactRuntime.CircuitContext<PS>,
                headcount_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addPayrollRows(context: __compactRuntime.CircuitContext<PS>,
                 rows_0: Uint8Array[],
                 count_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  confirmPayroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  checkReceipt(context: __compactRuntime.CircuitContext<PS>,
               path_0: { leaf: Uint8Array,
                         path: { sibling: { field: bigint }, goes_left: boolean
                               }[]
                       }): Promise<__compactRuntime.CircuitResults<PS, boolean>>;
  beginReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  reportBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, PayReport>>;
  beginVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  variableBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, VariablePayReport>>;
  beginLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  levelBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, LevelReport>>;
}

export type ProvableCircuits<PS> = {
  declareRoster(context: __compactRuntime.CircuitContext<PS>,
                headcount_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addPayrollRows(context: __compactRuntime.CircuitContext<PS>,
                 rows_0: Uint8Array[],
                 count_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  confirmPayroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  checkReceipt(context: __compactRuntime.CircuitContext<PS>,
               path_0: { leaf: Uint8Array,
                         path: { sibling: { field: bigint }, goes_left: boolean
                               }[]
                       }): Promise<__compactRuntime.CircuitResults<PS, boolean>>;
  beginReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  reportBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, PayReport>>;
  beginVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  variableBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, VariablePayReport>>;
  beginLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  levelBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, LevelReport>>;
}

export type PureCircuits = {
  publicKey(sk_0: Uint8Array): Uint8Array;
  payrollRow(salary_0: bigint,
             variable_0: bigint,
             gender_0: bigint,
             category_0: bigint,
             level_0: bigint,
             nonce_0: Uint8Array): Uint8Array;
}

export type Circuits<PS> = {
  publicKey(context: __compactRuntime.CircuitContext<PS>, sk_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  payrollRow(context: __compactRuntime.CircuitContext<PS>,
             salary_0: bigint,
             variable_0: bigint,
             gender_0: bigint,
             category_0: bigint,
             level_0: bigint,
             nonce_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  declareRoster(context: __compactRuntime.CircuitContext<PS>,
                headcount_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  addPayrollRows(context: __compactRuntime.CircuitContext<PS>,
                 rows_0: Uint8Array[],
                 count_0: bigint): Promise<__compactRuntime.CircuitResults<PS, []>>;
  confirmPayroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  enroll(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
  checkReceipt(context: __compactRuntime.CircuitContext<PS>,
               path_0: { leaf: Uint8Array,
                         path: { sibling: { field: bigint }, goes_left: boolean
                               }[]
                       }): Promise<__compactRuntime.CircuitResults<PS, boolean>>;
  beginReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  reportBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, PayReport>>;
  beginVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  variableBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishVariableReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, VariablePayReport>>;
  beginLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  levelBatch(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, []>>;
  finishLevelReport(context: __compactRuntime.CircuitContext<PS>): Promise<__compactRuntime.CircuitResults<PS, LevelReport>>;
}

export type Ledger = {
  readonly employerPk: Uint8Array;
  readonly providerPk: Uint8Array;
  readonly councilPk: Uint8Array;
  readonly round: bigint;
  readonly declaredHeadcount: bigint;
  readonly committedRows: bigint;
  readonly rosterDeclared: boolean;
  readonly openedRows: bigint;
  readonly payrollConfirmed: boolean;
  readonly enrolled: bigint;
  commitments: {
    isFull(): boolean;
    checkRoot(rt_0: { field: bigint }): boolean;
    root(): __compactRuntime.MerkleTreeDigest;
    firstFree(): bigint;
    pathForLeaf(index_0: bigint, leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array>;
    findPathForLeaf(leaf_0: Uint8Array): __compactRuntime.MerkleTreePath<Uint8Array> | undefined
  };
  nullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  payrollRows: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  councilOpened: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  claimedRows: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  bound: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  readonly reportSeq: bigint;
  counted: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  readonly payOpen: boolean;
  readonly paySealed: Uint8Array;
  readonly payProcessed: bigint;
  readonly varOpen: boolean;
  readonly varSealed: Uint8Array;
  readonly varProcessed: bigint;
  readonly latestReport: { is_some: boolean, value: PayReport };
  readonly latestVariableReport: { is_some: boolean, value: VariablePayReport };
  readonly levelOpen: boolean;
  readonly levelSealed: Uint8Array;
  readonly levelProcessed: bigint;
  readonly latestLevelReport: { is_some: boolean, value: LevelReport };
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>,
               employerPkInit_0: Uint8Array,
               providerPkInit_0: Uint8Array,
               councilPkInit_0: Uint8Array): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
