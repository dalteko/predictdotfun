"use client";

import { use } from "react";
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import {
  PREDICTION_MARKET_ADDRESS,
  PREDICTION_MARKET_ABI,
  Status,
  STATUS_LABELS,
  OUTCOME_LABELS,
} from "@/lib/contracts";
import { formatUSDC, formatDate } from "@/lib/utils";
import { BetPanel } from "@/components/BetPanel";

export default function MarketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const marketId = BigInt(id);
  const { address } = useAccount();

  const { data: market } = useReadContract({
    address: PREDICTION_MARKET_ADDRESS,
    abi: PREDICTION_MARKET_ABI,
    functionName: "getMarket",
    args: [marketId],
  });

  const { data: position } = useReadContract({
    address: PREDICTION_MARKET_ADDRESS,
    abi: PREDICTION_MARKET_ABI,
    functionName: "getPosition",
    args: address ? [marketId, address] : undefined,
    query: { enabled: !!address },
  });

  const { data: odds } = useReadContract({
    address: PREDICTION_MARKET_ADDRESS,
    abi: PREDICTION_MARKET_ABI,
    functionName: "getImpliedOdds",
    args: [marketId],
  });

  const { writeContract: requestSettlement, data: settleTx } = useWriteContract();
  const { writeContract: forceRefund, data: refundTx } = useWriteContract();
  const { writeContract: claimWinnings, data: claimWinTx } = useWriteContract();
  const { writeContract: claimRefund, data: claimRefTx } = useWriteContract();

  const { isLoading: isSettling } = useWaitForTransactionReceipt({ hash: settleTx });
  const { isLoading: isRefunding } = useWaitForTransactionReceipt({ hash: refundTx });
  const { isLoading: isClaiming } = useWaitForTransactionReceipt({
    hash: claimWinTx ?? claimRefTx,
  });

  if (!market) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 text-center text-zinc-500">
        Loading market...
      </div>
    );
  }

  const m = market as {
    question: string;
    creator: string;
    resolutionDate: bigint;
    requestDeadline: bigint;
    hardDeadline: bigint;
    status: number;
    outcome: number;
    yesPool: bigint;
    noPool: bigint;
    settlementAttempts: number;
  };

  const pos = position as { yesAmount: bigint; noAmount: bigint; claimed: boolean } | undefined;
  const oddsData = odds as [bigint, bigint] | undefined;
  const total = m.yesPool + m.noPool;
  const yesPct = oddsData ? Number(oddsData[0]) / 100 : 50;
  const now = BigInt(Math.floor(Date.now() / 1000));

  const canRequestSettlement = m.status === Status.Open && now >= m.requestDeadline;
  const canForceRefund =
    m.status !== Status.Settled && m.status !== Status.Refunded && now >= m.hardDeadline;
  const canClaimWinnings = m.status === Status.Settled && pos && !pos.claimed;
  const canClaimRefund = m.status === Status.Refunded && pos && !pos.claimed;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-bold">{m.question}</h1>
      <div className="mb-6 flex flex-wrap gap-3 text-sm text-zinc-400">
        <span className="text-green-400 font-medium">{STATUS_LABELS[m.status]}</span>
        <span>Resolves: {formatDate(m.resolutionDate)}</span>
        {m.status === Status.Settled && (
          <span className="text-blue-400 font-medium">
            Outcome: {OUTCOME_LABELS[m.outcome]}
          </span>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        {/* Left: market info */}
        <div className="space-y-5">
          {/* Odds bar */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
            <div className="mb-3 flex justify-between text-sm">
              <span className="text-green-400 font-medium">YES {yesPct.toFixed(1)}%</span>
              <span className="text-red-400 font-medium">NO {(100 - yesPct).toFixed(1)}%</span>
            </div>
            <div className="flex h-4 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="bg-green-500 transition-all"
                style={{ width: `${yesPct}%` }}
              />
              <div className="flex-1 bg-red-500" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-xs text-zinc-500">YES Pool</div>
                <div className="text-sm font-medium text-green-400">
                  ${formatUSDC(m.yesPool)}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">NO Pool</div>
                <div className="text-sm font-medium text-red-400">
                  ${formatUSDC(m.noPool)}
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">Total</div>
                <div className="text-sm font-medium text-white">
                  ${formatUSDC(total)}
                </div>
              </div>
            </div>
          </div>

          {/* Your position */}
          {pos && (pos.yesAmount > 0n || pos.noAmount > 0n) && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
              <h3 className="mb-3 text-sm font-medium text-zinc-400">Your Position</h3>
              <div className="flex gap-6">
                {pos.yesAmount > 0n && (
                  <div>
                    <span className="text-xs text-zinc-500">YES</span>
                    <div className="text-lg font-medium text-green-400">
                      ${formatUSDC(pos.yesAmount)}
                    </div>
                  </div>
                )}
                {pos.noAmount > 0n && (
                  <div>
                    <span className="text-xs text-zinc-500">NO</span>
                    <div className="text-lg font-medium text-red-400">
                      ${formatUSDC(pos.noAmount)}
                    </div>
                  </div>
                )}
              </div>
              {pos.claimed && (
                <p className="mt-2 text-xs text-zinc-500">Already claimed</p>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-3">
            {canRequestSettlement && (
              <button
                onClick={() =>
                  requestSettlement({
                    address: PREDICTION_MARKET_ADDRESS,
                    abi: PREDICTION_MARKET_ABI,
                    functionName: "requestSettlement",
                    args: [marketId],
                  })
                }
                disabled={isSettling}
                className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-black hover:bg-orange-400 disabled:opacity-50 transition-colors"
              >
                {isSettling ? "Requesting..." : "Request Settlement"}
              </button>
            )}

            {canForceRefund && (
              <button
                onClick={() =>
                  forceRefund({
                    address: PREDICTION_MARKET_ADDRESS,
                    abi: PREDICTION_MARKET_ABI,
                    functionName: "forceRefund",
                    args: [marketId],
                  })
                }
                disabled={isRefunding}
                className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-medium text-black hover:bg-yellow-400 disabled:opacity-50 transition-colors"
              >
                {isRefunding ? "Refunding..." : "Force Refund (Hard Deadline)"}
              </button>
            )}

            {canClaimWinnings && (
              <button
                onClick={() =>
                  claimWinnings({
                    address: PREDICTION_MARKET_ADDRESS,
                    abi: PREDICTION_MARKET_ABI,
                    functionName: "claimWinnings",
                    args: [marketId],
                  })
                }
                disabled={isClaiming}
                className="rounded-lg bg-green-500 px-4 py-2 text-sm font-medium text-black hover:bg-green-400 disabled:opacity-50 transition-colors"
              >
                {isClaiming ? "Claiming..." : "Claim Winnings"}
              </button>
            )}

            {canClaimRefund && (
              <button
                onClick={() =>
                  claimRefund({
                    address: PREDICTION_MARKET_ADDRESS,
                    abi: PREDICTION_MARKET_ABI,
                    functionName: "claimRefund",
                    args: [marketId],
                  })
                }
                disabled={isClaiming}
                className="rounded-lg bg-yellow-500 px-4 py-2 text-sm font-medium text-black hover:bg-yellow-400 disabled:opacity-50 transition-colors"
              >
                {isClaiming ? "Claiming..." : "Claim Refund"}
              </button>
            )}
          </div>

          {/* Market details */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-sm text-zinc-400">
            <h3 className="mb-3 text-sm font-medium text-white">Details</h3>
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span>Settlement available</span>
                <span className="text-zinc-300">{formatDate(m.requestDeadline)}</span>
              </div>
              <div className="flex justify-between">
                <span>Hard deadline</span>
                <span className="text-zinc-300">{formatDate(m.hardDeadline)}</span>
              </div>
              <div className="flex justify-between">
                <span>Settlement attempts</span>
                <span className="text-zinc-300">{m.settlementAttempts} / 3</span>
              </div>
              <div className="flex justify-between">
                <span>Protocol fee</span>
                <span className="text-zinc-300">2%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: bet panel */}
        <div>
          {m.status === Status.Open && now < m.resolutionDate ? (
            <BetPanel marketId={marketId} />
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-center text-zinc-500">
              {m.status === Status.Open
                ? "Betting is closed — awaiting settlement"
                : "Market is no longer accepting bets"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
