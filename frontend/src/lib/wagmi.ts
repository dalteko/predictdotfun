"use client";

import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { base, baseSepolia } from "wagmi/chains";

export const config = getDefaultConfig({
  appName: "predict.fun",
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_ID ?? "YOUR_PROJECT_ID",
  chains: [base, baseSepolia],
  ssr: true,
});
