"use client";

import Link from "next/link";
import { Status, STATUS_LABELS, OUTCOME_LABELS } from "@/lib/contracts";
import { formatUSDC, formatDate } from "@/lib/utils";

interface MarketData {
  question: string;
  resolutionDate: bigint;
  status: number;
  outcome: number;
  yesPool: bigint;
  noPool: bigint;
}

export function MarketCard({
  id,
  market,
}: {
  id: number;
  market: MarketData;
}) {
  const total = market.yesPool + market.noPool;
  const yesPct = total > 0n ? Number((market.yesPool * 10000n) / total) / 100 : 50;

  const statusColor =
    market.status === Status.Open
      ? "text-green-400"
      : market.status === Status.Settled
        ? "text-blue-400"
        : market.status === Status.Refunded
          ? "text-yellow-400"
          : "text-orange-400";

  return (
    <Link
      href={`/market/${id}`}
      className="block rounded-xl border border-zinc-800 bg-zinc-900 p-5 hover:border-zinc-600 transition-colors"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-base font-medium text-white leading-snug">
          {market.question}
        </h3>
        <span className={`shrink-0 text-xs font-medium ${statusColor}`}>
          {STATUS_LABELS[market.status]}
        </span>
      </div>

      {/* Odds bar */}
      <div className="mb-3">
        <div className="flex h-2 overflow-hidden rounded-full bg-zinc-800">
          <div
            className="bg-green-500 transition-all"
            style={{ width: `${yesPct}%` }}
          />
          <div className="flex-1 bg-red-500" />
        </div>
        <div className="mt-1 flex justify-between text-xs text-zinc-400">
          <span className="text-green-400">YES {yesPct.toFixed(1)}%</span>
          <span className="text-red-400">NO {(100 - yesPct).toFixed(1)}%</span>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span>Pool: ${formatUSDC(total)}</span>
        <span>Resolves: {formatDate(market.resolutionDate)}</span>
      </div>

      {market.status === Status.Settled && (
        <div className="mt-2 text-sm font-medium text-blue-400">
          Resolved: {OUTCOME_LABELS[market.outcome]}
        </div>
      )}
    </Link>
  );
}
