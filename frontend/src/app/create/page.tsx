"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import {
  PREDICTION_MARKET_ADDRESS,
  PREDICTION_MARKET_ABI,
  USDC_ADDRESS,
  ERC20_ABI,
  Outcome,
} from "@/lib/contracts";
import { parseUSDC } from "@/lib/utils";

export default function CreateMarketPage() {
  const router = useRouter();
  const { address } = useAccount();
  const [question, setQuestion] = useState("");
  const [resolutionDate, setResolutionDate] = useState("");
  const [seedAmount, setSeedAmount] = useState("5");
  const [seedSide, setSeedSide] = useState<"yes" | "no">("yes");

  const parsedAmount = parseUSDC(seedAmount);

  const { data: allowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: address ? [address, PREDICTION_MARKET_ADDRESS] : undefined,
    query: { enabled: !!address },
  });

  const { writeContract: approve, data: approveTx } = useWriteContract();
  const { writeContract: create, data: createTx } = useWriteContract();

  const { isLoading: isApproving } = useWaitForTransactionReceipt({ hash: approveTx });
  const { isLoading: isCreating, isSuccess } = useWaitForTransactionReceipt({ hash: createTx });

  const needsApproval = allowance !== undefined && parsedAmount > (allowance as bigint);

  if (isSuccess) {
    router.push("/");
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address || !question || !resolutionDate || parsedAmount < 5_000_000n) return;

    const timestamp = BigInt(Math.floor(new Date(resolutionDate).getTime() / 1000));

    if (needsApproval) {
      approve({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [PREDICTION_MARKET_ADDRESS, parsedAmount],
      });
      return;
    }

    create({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PREDICTION_MARKET_ABI,
      functionName: "createMarket",
      args: [
        question,
        timestamp,
        parsedAmount,
        seedSide === "yes" ? Outcome.Yes : Outcome.No,
      ],
    });
  }

  const isLoading = isApproving || isCreating;

  return (
    <div className="mx-auto max-w-lg px-4 py-8">
      <h1 className="mb-6 text-2xl font-bold">Create a Market</h1>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Question */}
        <div>
          <label className="mb-1 block text-sm text-zinc-400">
            Question (yes/no format)
          </label>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Will ETH hit $10k by end of 2025?"
            rows={3}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-white placeholder-zinc-500 focus:border-green-500 focus:outline-none"
          />
        </div>

        {/* Resolution date */}
        <div>
          <label className="mb-1 block text-sm text-zinc-400">
            Resolution Date
          </label>
          <input
            type="datetime-local"
            value={resolutionDate}
            onChange={(e) => setResolutionDate(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-white focus:border-green-500 focus:outline-none"
          />
          <p className="mt-1 text-xs text-zinc-500">
            Settlement can be requested 1 day after this date
          </p>
        </div>

        {/* Seed amount */}
        <div>
          <label className="mb-1 block text-sm text-zinc-400">
            Seed Amount (USDC, min $5)
          </label>
          <input
            type="number"
            min="5"
            step="0.01"
            value={seedAmount}
            onChange={(e) => setSeedAmount(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-white focus:border-green-500 focus:outline-none"
          />
        </div>

        {/* Seed side */}
        <div>
          <label className="mb-1 block text-sm text-zinc-400">
            Your Initial Position
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSeedSide("yes")}
              className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition-colors ${
                seedSide === "yes"
                  ? "bg-green-500 text-black"
                  : "bg-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              YES
            </button>
            <button
              type="button"
              onClick={() => setSeedSide("no")}
              className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition-colors ${
                seedSide === "no"
                  ? "bg-red-500 text-white"
                  : "bg-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              NO
            </button>
          </div>
        </div>

        {!address ? (
          <p className="text-center text-sm text-zinc-500">
            Connect wallet to create a market
          </p>
        ) : (
          <button
            type="submit"
            disabled={isLoading || !question || !resolutionDate || parsedAmount < 5_000_000n}
            className="w-full rounded-lg bg-green-500 py-3 text-sm font-medium text-black hover:bg-green-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading
              ? "Confirming..."
              : needsApproval
                ? "Approve USDC"
                : "Create Market"}
          </button>
        )}
      </form>
    </div>
  );
}
