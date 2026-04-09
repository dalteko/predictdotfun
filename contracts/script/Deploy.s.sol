// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {PredictionMarket} from "../src/PredictionMarket.sol";

contract Deploy is Script {
    // Base mainnet USDC
    address constant USDC_BASE = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    // Base Sepolia USDC (Circle's testnet)
    address constant USDC_BASE_SEPOLIA = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;

    function run() external {
        address usdc = block.chainid == 8453 ? USDC_BASE : USDC_BASE_SEPOLIA;
        address keystoneForwarder = vm.envAddress("KEYSTONE_FORWARDER");
        address feeRecipient = vm.envAddress("FEE_RECIPIENT");

        vm.startBroadcast();
        PredictionMarket pm = new PredictionMarket(usdc, keystoneForwarder, feeRecipient);
        vm.stopBroadcast();

        console2.log("PredictionMarket deployed to:", address(pm));
        console2.log("USDC:", usdc);
        console2.log("Chain ID:", block.chainid);
    }
}
