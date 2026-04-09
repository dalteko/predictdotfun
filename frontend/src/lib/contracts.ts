export const PREDICTION_MARKET_ADDRESS =
  (process.env.NEXT_PUBLIC_PREDICTION_MARKET_ADDRESS ??
    "0x0000000000000000000000000000000000000000") as `0x${string}`;

export const USDC_ADDRESS =
  (process.env.NEXT_PUBLIC_USDC_ADDRESS ??
    "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913") as `0x${string}`;

export const USDC_DECIMALS = 6;

// Outcome enum (mirrors Solidity)
export const Outcome = {
  None: 0,
  No: 1,
  Yes: 2,
  Inconclusive: 3,
} as const;

// Status enum
export const Status = {
  Open: 0,
  SettlementRequested: 1,
  Settled: 2,
  Refunded: 3,
} as const;

export const STATUS_LABELS: Record<number, string> = {
  [Status.Open]: "Open",
  [Status.SettlementRequested]: "Awaiting Resolution",
  [Status.Settled]: "Settled",
  [Status.Refunded]: "Refunded",
};

export const OUTCOME_LABELS: Record<number, string> = {
  [Outcome.None]: "Pending",
  [Outcome.No]: "NO",
  [Outcome.Yes]: "YES",
  [Outcome.Inconclusive]: "Inconclusive",
};

export const ERC20_ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
] as const;

export const PREDICTION_MARKET_ABI = [
  {
    type: "function",
    name: "nextMarketId",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getMarket",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "questionHash", type: "bytes32" },
          { name: "question", type: "string" },
          { name: "creator", type: "address" },
          { name: "resolutionDate", type: "uint64" },
          { name: "requestDeadline", type: "uint64" },
          { name: "hardDeadline", type: "uint64" },
          { name: "status", type: "uint8" },
          { name: "outcome", type: "uint8" },
          { name: "yesPool", type: "uint256" },
          { name: "noPool", type: "uint256" },
          { name: "settlementAttempts", type: "uint8" },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getPosition",
    inputs: [
      { name: "marketId", type: "uint256" },
      { name: "user", type: "address" },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "yesAmount", type: "uint256" },
          { name: "noAmount", type: "uint256" },
          { name: "claimed", type: "bool" },
        ],
      },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "getImpliedOdds",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [
      { name: "yesBps", type: "uint256" },
      { name: "noBps", type: "uint256" },
    ],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "createMarket",
    inputs: [
      { name: "question", type: "string" },
      { name: "resolutionDate", type: "uint64" },
      { name: "seedAmount", type: "uint256" },
      { name: "seedSide", type: "uint8" },
    ],
    outputs: [{ name: "marketId", type: "uint256" }],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "predict",
    inputs: [
      { name: "marketId", type: "uint256" },
      { name: "side", type: "uint8" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "requestSettlement",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "forceRefund",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimWinnings",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "claimRefund",
    inputs: [{ name: "marketId", type: "uint256" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;
