"use client";

import { useReadContract, useReadContracts } from "wagmi";
import {
  PREDICTION_MARKET_ADDRESS,
  PREDICTION_MARKET_ABI,
} from "@/lib/contracts";
import { MarketCard } from "@/components/MarketCard";

export default function Home() {
  const { data: nextId } = useReadContract({
    address: PREDICTION_MARKET_ADDRESS,
    abi: PREDICTION_MARKET_ABI,
    functionName: "nextMarketId",
  });

  const marketCount = nextId ? Number(nextId) : 0;
  const marketIds = Array.from({ length: marketCount }, (_, i) => marketCount - 1 - i);

  const { data: marketsData, isLoading } = useReadContracts({
    contracts: marketIds.map((id) => ({
      address: PREDICTION_MARKET_ADDRESS,
      abi: PREDICTION_MARKET_ABI,
      functionName: "getMarket" as const,
      args: [BigInt(id)],
    })),
    query: { enabled: marketCount > 0 },
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Prediction Markets</h1>
        <p className="mt-2 text-zinc-400">
          Permissionless markets. Parimutuel betting. AI-powered resolution.
        </p>
      </div>

      {isLoading ? (
        <div className="text-center text-zinc-500 py-20">Loading markets...</div>
      ) : marketCount === 0 ? (
        <div className="text-center text-zinc-500 py-20">
          <p className="text-lg">No markets yet.</p>
          <p className="mt-1">Be the first to create one!</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {marketIds.map((id, i) => {
            const result = marketsData?.[i];
            if (!result || result.status !== "success") return null;
            const market = result.result as {
              question: string;
              resolutionDate: bigint;
              status: number;
              outcome: number;
              yesPool: bigint;
              noPool: bigint;
            };
            return <MarketCard key={id} id={id} market={market} />;
          })}
        </div>
      )}
    </div>
  );
}
