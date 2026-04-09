# predict.fun

Permissionless prediction markets on Base. Parimutuel betting with AI-powered resolution via Chainlink CRE.

## How It Works

1. **Create a market** — Type a yes/no question, pick a resolution date, seed the pot with min $5 USDC
2. **Place bets** — Deposit USDC into the YES or NO side. No withdrawals, no trading, no exits
3. **Resolution** — After T+1 day, anyone can trigger settlement. Chainlink CRE queries 3 LLMs (Claude, OpenAI, Gemini) with web search, takes 2-of-3 majority vote
4. **Claim winnings** — Winners split the pot proportionally. 2% protocol fee

## Architecture

```
predictdotfun/
├── contracts/       # Solidity smart contracts (Foundry)
├── cre-workflow/    # Chainlink CRE TypeScript workflow
└── frontend/        # Next.js + wagmi + RainbowKit
```

### Smart Contract

Single `PredictionMarket.sol` contract on Base:
- Market creation with question hash stored onchain
- YES/NO USDC deposits (parimutuel, no exits)
- CRE receiver for automated settlement
- Force refund after hard deadline (T+8 days)
- 3 settlement retry attempts for INCONCLUSIVE results

### CRE Workflow

Chainlink CRE workflow listens for `SettlementRequested` events:
- Calls Claude, OpenAI, and Gemini in parallel
- Each returns structured JSON: `{result: YES|NO|INCONCLUSIVE, confidence}`
- 2-of-3 majority vote determines outcome
- DON consensus via `consensusIdenticalAggregation`
- Writes signed report back onchain

### Frontend

Next.js app with wallet integration:
- Market listing with live implied odds
- Market creation form with USDC approval flow
- Betting panel with YES/NO toggle
- Settlement, refund, and claim actions

## Development

### Smart Contracts

```bash
cd contracts
forge build
forge test -vvv
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Environment Variables

Frontend (`.env.local`):
```
NEXT_PUBLIC_PREDICTION_MARKET_ADDRESS=0x...
NEXT_PUBLIC_USDC_ADDRESS=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
NEXT_PUBLIC_WALLETCONNECT_ID=your_project_id
```

CRE Workflow (`secrets.yaml`):
```yaml
secrets:
  ANTHROPIC_API_KEY: sk-ant-...
  OPENAI_API_KEY: sk-...
  GEMINI_API_KEY: AI...
```

## Deployment

### Contracts (Base Sepolia)

```bash
cd contracts
KEYSTONE_FORWARDER=0x... FEE_RECIPIENT=0x... \
  forge script script/Deploy.s.sol --rpc-url $BASE_SEPOLIA_RPC_URL --broadcast
```

## License

MIT
