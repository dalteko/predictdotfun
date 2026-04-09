"use client";

import { useState } from "react";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import {
  PREDICTION_MARKET_ADDRESS,
  PREDICTION_MARKET_ABI,
  USDC_ADDRESS,
  ERC20_ABI,
  Outcome,
} from "@/lib/contracts";
import { parseUSDC } from "@/lib/utils";

export function BetPanel({ marketId }: { marketId: bigint }) {
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [amount, setAmount] = useState("");
  const { address } = useAccount();

  const { data: allowance } = useReadContract({
    address: USDC_ADDRESS,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: address ? [address, PREDICTION_MARKET_ADDRESS] : undefined,
    query: { enabled: !!address },
  });

  const { writeContract: approve, data: approveTx } = useWriteContract();
  const { writeContract: predict, data: predictTx } = useWriteContract();

  const { isLoading: isApproving } = useWaitForTransactionReceipt({ hash: approveTx });
  const { isLoading: isPredicting } = useWaitForTransactionReceipt({ hash: predictTx });

  const parsedAmount = parseUSDC(amount);
  const needsApproval = allowance !== undefined && parsedAmount > (allowance as bigint);

  function handleSubmit() {
    if (!address || parsedAmount === 0n) return;

    if (needsApproval) {
      approve({
        address: USDC_ADDRESS,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [PREDICTION_MARKET_ADDRESS, parsedAmount],
      });
      return;
    }

    predict({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PREDICTION_MARKET_ABI,
      functionName: "predict",
      args: [marketId, side === "yes" ? Outcome.Yes : Outcome.No, parsedAmount],
    });
  }

  const isLoading = isApproving || isPredicting;

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
      <h3 className="mb-4 text-lg font-medium text-white">Place a Bet</h3>

      {/* Side toggle */}
      <div className="mb-4 flex gap-2">
        <button
          onClick={() => setSide("yes")}
          className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition-colors ${
            side === "yes"
              ? "bg-green-500 text-black"
              : "bg-zinc-800 text-zinc-400 hover:text-white"
          }`}
        >
          YES
        </button>
        <button
          onClick={() => setSide("no")}
          className={`flex-1 rounded-lg py-2.5 text-sm font-medium transition-colors ${
            side === "no"
              ? "bg-red-500 text-white"
              : "bg-zinc-800 text-zinc-400 hover:text-white"
          }`}
        >
          NO
        </button>
      </div>

      {/* Amount input */}
      <div className="mb-4">
        <label className="mb-1 block text-sm text-zinc-400">Amount (USDC)</label>
        <input
          type="number"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-white placeholder-zinc-500 focus:border-green-500 focus:outline-none"
        />
      </div>

      {!address ? (
        <p className="text-center text-sm text-zinc-500">Connect wallet to bet</p>
      ) : (
        <button
          onClick={handleSubmit}
          disabled={isLoading || parsedAmount === 0n}
          className="w-full rounded-lg bg-green-500 py-3 text-sm font-medium text-black hover:bg-green-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isLoading
            ? "Confirming..."
            : needsApproval
              ? "Approve USDC"
              : `Bet ${amount || "0"} USDC on ${side.toUpperCase()}`}
        </button>
      )}
    </div>
  );
}
