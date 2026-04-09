"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";

export function Header() {
  return (
    <header className="border-b border-zinc-800 bg-zinc-950">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Link href="/" className="text-xl font-bold text-white">
          predict<span className="text-green-400">.fun</span>
        </Link>
        <div className="flex items-center gap-4">
          <Link
            href="/create"
            className="rounded-lg bg-green-500 px-4 py-2 text-sm font-medium text-black hover:bg-green-400 transition-colors"
          >
            Create Market
          </Link>
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
