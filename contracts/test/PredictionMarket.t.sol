// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {PredictionMarket} from "../src/PredictionMarket.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract PredictionMarketTest is Test {
    PredictionMarket public pm;
    MockUSDC public usdc;

    address owner = makeAddr("owner");
    address forwarder = makeAddr("forwarder");
    address feeRecipient = makeAddr("feeRecipient");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address charlie = makeAddr("charlie");

    uint256 constant SEED = 10e6; // 10 USDC
    uint64 constant RESOLUTION_DATE = 1_700_000_000;

    function setUp() public {
        vm.warp(1_699_000_000); // well before resolution date

        usdc = new MockUSDC();

        vm.prank(owner);
        pm = new PredictionMarket(address(usdc), forwarder, feeRecipient);

        // Fund users
        usdc.mint(alice, 1000e6);
        usdc.mint(bob, 1000e6);
        usdc.mint(charlie, 1000e6);

        // Approvals
        vm.prank(alice);
        usdc.approve(address(pm), type(uint256).max);
        vm.prank(bob);
        usdc.approve(address(pm), type(uint256).max);
        vm.prank(charlie);
        usdc.approve(address(pm), type(uint256).max);
    }

    // ─── Helpers ─────────────────────────────────────────────────────────

    function _createMarket() internal returns (uint256) {
        vm.prank(alice);
        return pm.createMarket("Will ETH hit $10k by end of 2025?", RESOLUTION_DATE, SEED, PredictionMarket.Outcome.Yes);
    }

    function _settleMarket(uint256 marketId, PredictionMarket.Outcome outcome) internal {
        bytes memory report = abi.encode(marketId, uint8(outcome));
        vm.prank(forwarder);
        pm.onReport("", report);
    }

    // ─── Market Creation ─────────────────────────────────────────────────

    function test_createMarket() public {
        uint256 marketId = _createMarket();
        assertEq(marketId, 0);

        PredictionMarket.Market memory m = pm.getMarket(0);
        assertEq(m.creator, alice);
        assertEq(m.yesPool, SEED);
        assertEq(m.noPool, 0);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Open));
        assertEq(m.resolutionDate, RESOLUTION_DATE);
        assertEq(m.requestDeadline, RESOLUTION_DATE + 1 days);
        assertEq(m.hardDeadline, RESOLUTION_DATE + 8 days);

        // Check position
        PredictionMarket.Position memory pos = pm.getPosition(0, alice);
        assertEq(pos.yesAmount, SEED);
        assertEq(pos.noAmount, 0);

        // USDC transferred
        assertEq(usdc.balanceOf(address(pm)), SEED);
    }

    function test_createMarket_seedNo() public {
        vm.prank(alice);
        uint256 marketId =
            pm.createMarket("Will BTC hit $200k?", RESOLUTION_DATE, SEED, PredictionMarket.Outcome.No);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(m.yesPool, 0);
        assertEq(m.noPool, SEED);
    }

    function test_createMarket_revert_seedTooLow() public {
        vm.prank(alice);
        vm.expectRevert(PredictionMarket.SeedTooLow.selector);
        pm.createMarket("Test?", RESOLUTION_DATE, 4e6, PredictionMarket.Outcome.Yes);
    }

    function test_createMarket_revert_pastResolutionDate() public {
        vm.warp(RESOLUTION_DATE + 1);
        vm.prank(alice);
        vm.expectRevert(PredictionMarket.InvalidResolutionDate.selector);
        pm.createMarket("Test?", RESOLUTION_DATE, SEED, PredictionMarket.Outcome.Yes);
    }

    function test_createMarket_revert_invalidSide() public {
        vm.prank(alice);
        vm.expectRevert(PredictionMarket.InvalidSide.selector);
        pm.createMarket("Test?", RESOLUTION_DATE, SEED, PredictionMarket.Outcome.None);
    }

    function test_createMarket_incrementsId() public {
        _createMarket();
        vm.prank(bob);
        uint256 id2 = pm.createMarket("Second?", RESOLUTION_DATE, SEED, PredictionMarket.Outcome.No);
        assertEq(id2, 1);
        assertEq(pm.nextMarketId(), 2);
    }

    // ─── Betting ─────────────────────────────────────────────────────────

    function test_predict() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(m.yesPool, SEED);
        assertEq(m.noPool, 50e6);

        PredictionMarket.Position memory pos = pm.getPosition(marketId, bob);
        assertEq(pos.noAmount, 50e6);
    }

    function test_predict_multipleBets() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.Yes, 20e6);
        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 30e6);

        PredictionMarket.Position memory pos = pm.getPosition(marketId, bob);
        assertEq(pos.yesAmount, 20e6);
        assertEq(pos.noAmount, 30e6);
    }

    function test_predict_revert_afterResolution() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE);

        vm.prank(bob);
        vm.expectRevert(PredictionMarket.BettingClosed.selector);
        pm.predict(marketId, PredictionMarket.Outcome.Yes, 10e6);
    }

    function test_predict_revert_zeroAmount() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        vm.expectRevert(PredictionMarket.ZeroAmount.selector);
        pm.predict(marketId, PredictionMarket.Outcome.Yes, 0);
    }

    // ─── Settlement Request ──────────────────────────────────────────────

    function test_requestSettlement() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE + 1 days);

        pm.requestSettlement(marketId);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.SettlementRequested));
    }

    function test_requestSettlement_revert_tooEarly() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE);

        vm.expectRevert(PredictionMarket.TooEarlyForSettlement.selector);
        pm.requestSettlement(marketId);
    }

    // ─── CRE Settlement ─────────────────────────────────────────────────

    function test_settlement_yesWins() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 90e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);

        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Settled));
        assertEq(uint8(m.outcome), uint8(PredictionMarket.Outcome.Yes));
    }

    function test_settlement_noWins() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 90e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);

        _settleMarket(marketId, PredictionMarket.Outcome.No);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.outcome), uint8(PredictionMarket.Outcome.No));
    }

    function test_settlement_revert_unauthorizedForwarder() public {
        uint256 marketId = _createMarket();
        bytes memory report = abi.encode(marketId, uint8(PredictionMarket.Outcome.Yes));

        vm.prank(alice); // not the forwarder
        vm.expectRevert(PredictionMarket.UnauthorizedForwarder.selector);
        pm.onReport("", report);
    }

    function test_settlement_inconclusive_retry() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);

        // First inconclusive -> back to Open
        _settleMarket(marketId, PredictionMarket.Outcome.Inconclusive);
        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Open));
        assertEq(m.settlementAttempts, 1);

        // Can request again
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Inconclusive);
        m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Open));
        assertEq(m.settlementAttempts, 2);
    }

    function test_settlement_inconclusive_maxAttempts_refund() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE + 1 days);

        for (uint256 i = 0; i < 3; i++) {
            pm.requestSettlement(marketId);
            _settleMarket(marketId, PredictionMarket.Outcome.Inconclusive);
        }

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Refunded));
    }

    // ─── Claims ──────────────────────────────────────────────────────────

    function test_claimWinnings_yesWins() public {
        uint256 marketId = _createMarket(); // alice seeds 10 USDC YES

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 90e6); // bob bets 90 NO

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        // Total pool = 100, fee = 2, distributable = 98
        // Alice is only YES bettor, gets entire distributable pool
        uint256 balanceBefore = usdc.balanceOf(alice);
        vm.prank(alice);
        pm.claimWinnings(marketId);
        uint256 payout = usdc.balanceOf(alice) - balanceBefore;

        assertEq(payout, 98e6); // 100 - 2% fee = 98
    }

    function test_claimWinnings_proportional() public {
        uint256 marketId = _createMarket(); // alice: 10 YES

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.Yes, 40e6); // bob: 40 YES

        vm.prank(charlie);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6); // charlie: 50 NO

        // Total pool = 100, YES pool = 50, NO pool = 50
        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        // Fee = 2 USDC, distributable = 98
        // Alice: 10/50 * 98 = 19.6 USDC
        // Bob: 40/50 * 98 = 78.4 USDC
        uint256 aliceBefore = usdc.balanceOf(alice);
        vm.prank(alice);
        pm.claimWinnings(marketId);
        assertEq(usdc.balanceOf(alice) - aliceBefore, 19_600_000);

        uint256 bobBefore = usdc.balanceOf(bob);
        vm.prank(bob);
        pm.claimWinnings(marketId);
        assertEq(usdc.balanceOf(bob) - bobBefore, 78_400_000);
    }

    function test_claimWinnings_revert_loser() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.No); // bob wins

        vm.prank(alice); // alice had YES
        vm.expectRevert(PredictionMarket.NoWinnings.selector);
        pm.claimWinnings(marketId);
    }

    function test_claimWinnings_revert_doubleClaim() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        vm.prank(alice);
        pm.claimWinnings(marketId);

        vm.prank(alice);
        vm.expectRevert(PredictionMarket.AlreadyClaimed.selector);
        pm.claimWinnings(marketId);
    }

    // ─── Refund Claims ───────────────────────────────────────────────────

    function test_claimRefund() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6);

        vm.warp(RESOLUTION_DATE + 1 days);

        // 3 inconclusive attempts -> refund
        for (uint256 i = 0; i < 3; i++) {
            pm.requestSettlement(marketId);
            _settleMarket(marketId, PredictionMarket.Outcome.Inconclusive);
        }

        uint256 aliceBefore = usdc.balanceOf(alice);
        vm.prank(alice);
        pm.claimRefund(marketId);
        assertEq(usdc.balanceOf(alice) - aliceBefore, SEED); // full refund

        uint256 bobBefore = usdc.balanceOf(bob);
        vm.prank(bob);
        pm.claimRefund(marketId);
        assertEq(usdc.balanceOf(bob) - bobBefore, 50e6);
    }

    // ─── Force Refund ────────────────────────────────────────────────────

    function test_forceRefund() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE + 8 days);

        pm.forceRefund(marketId);

        PredictionMarket.Market memory m = pm.getMarket(marketId);
        assertEq(uint8(m.status), uint8(PredictionMarket.Status.Refunded));
    }

    function test_forceRefund_revert_tooEarly() public {
        uint256 marketId = _createMarket();
        vm.warp(RESOLUTION_DATE + 7 days);

        vm.expectRevert(PredictionMarket.HardDeadlineNotReached.selector);
        pm.forceRefund(marketId);
    }

    function test_forceRefund_revert_alreadySettled() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 50e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        vm.warp(RESOLUTION_DATE + 8 days);
        vm.expectRevert(PredictionMarket.MarketAlreadyFinalized.selector);
        pm.forceRefund(marketId);
    }

    // ─── Protocol Fees ───────────────────────────────────────────────────

    function test_withdrawProtocolFees() public {
        uint256 marketId = _createMarket();

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 90e6);

        vm.warp(RESOLUTION_DATE + 1 days);
        pm.requestSettlement(marketId);
        _settleMarket(marketId, PredictionMarket.Outcome.Yes);

        uint256 feeBefore = usdc.balanceOf(feeRecipient);
        pm.withdrawProtocolFees(marketId);
        assertEq(usdc.balanceOf(feeRecipient) - feeBefore, 2e6); // 2% of 100
    }

    function test_withdrawProtocolFees_revert_noFees() public {
        vm.expectRevert(PredictionMarket.NoFeesToWithdraw.selector);
        pm.withdrawProtocolFees(999);
    }

    // ─── Implied Odds ────────────────────────────────────────────────────

    function test_impliedOdds() public {
        uint256 marketId = _createMarket(); // 10 YES, 0 NO

        vm.prank(bob);
        pm.predict(marketId, PredictionMarket.Outcome.No, 40e6);

        // YES = 10, NO = 40, total = 50
        (uint256 yesBps, uint256 noBps) = pm.getImpliedOdds(marketId);
        assertEq(yesBps, 2000); // 20%
        assertEq(noBps, 8000); // 80%
    }

    function test_impliedOdds_empty() public {
        // Market 999 doesn't exist, pools are 0
        (uint256 yesBps, uint256 noBps) = pm.getImpliedOdds(999);
        assertEq(yesBps, 5000);
        assertEq(noBps, 5000);
    }

    // ─── Admin ───────────────────────────────────────────────────────────

    function test_setKeystoneForwarder() public {
        address newForwarder = makeAddr("newForwarder");
        vm.prank(owner);
        pm.setKeystoneForwarder(newForwarder);
        assertEq(pm.keystoneForwarder(), newForwarder);
    }

    function test_setKeystoneForwarder_revert_notOwner() public {
        vm.prank(alice);
        vm.expectRevert();
        pm.setKeystoneForwarder(makeAddr("newForwarder"));
    }
}
