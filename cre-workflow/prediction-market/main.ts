/**
 * predict.fun — CRE Workflow
 *
 * Listens for SettlementRequested events, queries 3 LLMs (Claude, OpenAI, Gemini),
 * computes 2-of-3 majority vote, and writes the settlement report onchain.
 */
import {
  cre,
  Runner,
  type Runtime,
  getNetwork,
  consensusIdenticalAggregation,
  type EVMLog,
} from "@chainlink/cre-sdk";
import { keccak256, toHex, decodeAbiParameters, encodeAbiParameters } from "viem";
import { configSchema, type Config, OutcomeMap } from "./types";
import {
  buildClaudeRequest,
  buildOpenAIRequest,
  buildGeminiRequest,
  parseClaudeResponse,
  parseOpenAIResponse,
  parseGeminiResponse,
  computeMajorityVote,
  type LLMResponse,
} from "./llm";

const SETTLEMENT_REQUESTED_TOPIC = keccak256(
  toHex("SettlementRequested(uint256,string)")
);

async function onLogTrigger(
  runtime: Runtime<Config>,
  log: EVMLog,
  evmClient: InstanceType<typeof cre.capabilities.EVMClient>,
  httpClient: InstanceType<typeof cre.capabilities.HTTPClient>,
  config: Config
) {
  // 1. Decode the SettlementRequested event
  //    SettlementRequested(uint256 indexed marketId, string question)
  //    - marketId is in topics[1] (indexed)
  //    - question is in data (non-indexed string)
  const marketId = BigInt(log.topics[1] ? `0x${Buffer.from(log.topics[1]).toString("hex")}` : "0");
  const [question] = decodeAbiParameters(
    [{ name: "question", type: "string" }],
    `0x${Buffer.from(log.data).toString("hex")}`
  );

  runtime.log(`[Settlement] Market ${marketId}: "${question}"`);

  // 2. Query 3 LLMs and compute majority vote
  //    Using runInNodeMode: each DON node independently calls all 3 LLMs,
  //    computes the majority vote, then DON consensus ensures nodes agree
  //    on the final enum result.
  const voteResult = runtime.runInNodeMode(
    async (nodeRuntime) => {
      const anthropicKey = nodeRuntime.getSecret("ANTHROPIC_API_KEY");
      const openaiKey = nodeRuntime.getSecret("OPENAI_API_KEY");
      const geminiKey = nodeRuntime.getSecret("GEMINI_API_KEY");

      // Fire all 3 LLM calls in parallel
      const results = await Promise.allSettled([
        httpClient.sendRequest(nodeRuntime, buildClaudeRequest(question, anthropicKey)),
        httpClient.sendRequest(nodeRuntime, buildOpenAIRequest(question, openaiKey)),
        httpClient.sendRequest(nodeRuntime, buildGeminiRequest(question, geminiKey)),
      ]);

      // Parse responses
      const parsers = [parseClaudeResponse, parseOpenAIResponse, parseGeminiResponse];
      const responses: LLMResponse[] = [];

      for (let i = 0; i < results.length; i++) {
        if (results[i].status === "fulfilled") {
          const parsed = parsers[i]((results[i] as PromiseFulfilledResult<unknown>).value);
          if (parsed) responses.push(parsed);
        }
      }

      return computeMajorityVote(responses);
    },
    consensusIdenticalAggregation()
  )();

  const result = voteResult.result();
  runtime.log(
    `[Vote] Outcome: ${result.outcome}, Responded: ${result.respondedCount}/3`
  );

  // 3. Don't write if zero LLMs responded (forceRefund covers this)
  if (result.outcome === "NO_RESOLUTION") {
    runtime.log("[Settlement] No LLMs responded. Skipping report — forceRefund is the fallback.");
    return;
  }

  // 4. Map outcome to Solidity enum and write report onchain
  const outcomeUint8 = OutcomeMap[result.outcome as keyof typeof OutcomeMap];
  const reportData = encodeAbiParameters(
    [
      { name: "marketId", type: "uint256" },
      { name: "outcome", type: "uint8" },
    ],
    [marketId, outcomeUint8]
  );

  // Sign report for DON consensus
  const signedReport = runtime.report(
    Buffer.from(reportData.slice(2), "hex").toString("base64")
  );

  // Write to chain
  const txResult = evmClient.writeReport(runtime, {
    receiver: config.evms[0].marketAddress,
    report: signedReport,
    gasConfig: { gasLimit: config.evms[0].gasLimit },
  });

  runtime.log(`[Settlement] Report written for market ${marketId}, outcome=${result.outcome}`);
}

// ─── Workflow Entry Point ────────────────────────────────────────────────

export async function main() {
  const runner = await Runner.newRunner<Config>({ configSchema });

  await runner.run((config) => {
    const network = getNetwork({
      chainFamily: "evm",
      chainSelectorName: config.evms[0].chainSelectorName,
      isTestnet: true,
    });

    const evmClient = new cre.capabilities.EVMClient(network.chainSelector.selector);
    const httpClient = new cre.capabilities.HTTPClient();

    return [
      cre.handler(
        evmClient.logTrigger({
          addresses: [config.evms[0].marketAddress],
          topics: [{ values: [SETTLEMENT_REQUESTED_TOPIC] }],
          confidence: "CONFIDENCE_LEVEL_FINALIZED",
        }),
        (runtime: Runtime<Config>, log: EVMLog) =>
          onLogTrigger(runtime, log, evmClient, httpClient, config)
      ),
    ];
  });
}

main().catch(console.error);
