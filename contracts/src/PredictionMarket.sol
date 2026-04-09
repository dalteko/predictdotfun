// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IReceiver} from "./interfaces/IReceiver.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract PredictionMarket is IReceiver, Ownable {
    using SafeERC20 for IERC20;

    // ─── Enums ───────────────────────────────────────────────────────────
    enum Outcome {
        None,
        No,
        Yes,
        Inconclusive
    }

    enum Status {
        Open,
        SettlementRequested,
        Settled,
        Refunded
    }

    // ─── Structs ─────────────────────────────────────────────────────────
    struct Market {
        bytes32 questionHash;
        string question;
        address creator;
        uint64 resolutionDate;
        uint64 requestDeadline; // resolutionDate + 1 day
        uint64 hardDeadline; // resolutionDate + 8 days
        Status status;
        Outcome outcome;
        uint256 yesPool;
        uint256 noPool;
        uint8 settlementAttempts;
    }

    struct Position {
        uint256 yesAmount;
        uint256 noAmount;
        bool claimed;
    }

    // ─── Constants ───────────────────────────────────────────────────────
    uint256 public constant MIN_SEED = 5e6; // 5 USDC
    uint256 public constant PROTOCOL_FEE_BPS = 200; // 2%
    uint256 public constant MAX_SETTLEMENT_ATTEMPTS = 3;
    uint64 public constant REQUEST_DELAY = 1 days;
    uint64 public constant HARD_DEADLINE_OFFSET = 8 days;

    // ─── State ───────────────────────────────────────────────────────────
    IERC20 public immutable usdc;
    address public keystoneForwarder;
    address public protocolFeeRecipient;
    uint256 public nextMarketId;

    mapping(uint256 => Market) public markets;
    mapping(uint256 => mapping(address => Position)) public positions;
    mapping(uint256 => uint256) public protocolFees;

    // ─── Events ──────────────────────────────────────────────────────────
    event MarketCreated(
        uint256 indexed marketId,
        address indexed creator,
        bytes32 questionHash,
        string question,
        uint64 resolutionDate
    );

    event PositionTaken(
        uint256 indexed marketId, address indexed user, Outcome side, uint256 amount
    );

    event SettlementRequested(uint256 indexed marketId, string question);

    event MarketSettled(uint256 indexed marketId, Outcome outcome);

    event MarketRefunded(uint256 indexed marketId);

    event WinningsClaimed(uint256 indexed marketId, address indexed user, uint256 payout);

    event RefundClaimed(uint256 indexed marketId, address indexed user, uint256 amount);

    // ─── Errors ──────────────────────────────────────────────────────────
    error SeedTooLow();
    error InvalidResolutionDate();
    error InvalidSide();
    error MarketNotOpen();
    error BettingClosed();
    error ZeroAmount();
    error TooEarlyForSettlement();
    error NotSettled();
    error NotRefunded();
    error AlreadyClaimed();
    error NoWinnings();
    error NoPosition();
    error HardDeadlineNotReached();
    error MarketAlreadyFinalized();
    error UnauthorizedForwarder();
    error NoFeesToWithdraw();

    // ─── Constructor ─────────────────────────────────────────────────────
    constructor(address _usdc, address _keystoneForwarder, address _protocolFeeRecipient)
        Ownable(msg.sender)
    {
        usdc = IERC20(_usdc);
        keystoneForwarder = _keystoneForwarder;
        protocolFeeRecipient = _protocolFeeRecipient;
    }

    // ─── Market Creation ─────────────────────────────────────────────────
    function createMarket(
        string calldata question,
        uint64 resolutionDate,
        uint256 seedAmount,
        Outcome seedSide
    ) external returns (uint256 marketId) {
        if (seedAmount < MIN_SEED) revert SeedTooLow();
        if (resolutionDate <= block.timestamp) revert InvalidResolutionDate();
        if (seedSide != Outcome.Yes && seedSide != Outcome.No) revert InvalidSide();

        marketId = nextMarketId++;

        Market storage m = markets[marketId];
        m.questionHash = keccak256(abi.encodePacked(question));
        m.question = question;
        m.creator = msg.sender;
        m.resolutionDate = resolutionDate;
        m.requestDeadline = resolutionDate + REQUEST_DELAY;
        m.hardDeadline = resolutionDate + HARD_DEADLINE_OFFSET;
        m.status = Status.Open;

        usdc.safeTransferFrom(msg.sender, address(this), seedAmount);

        if (seedSide == Outcome.Yes) {
            m.yesPool = seedAmount;
            positions[marketId][msg.sender].yesAmount = seedAmount;
        } else {
            m.noPool = seedAmount;
            positions[marketId][msg.sender].noAmount = seedAmount;
        }

        emit MarketCreated(marketId, msg.sender, m.questionHash, question, resolutionDate);
        emit PositionTaken(marketId, msg.sender, seedSide, seedAmount);
    }

    // ─── Betting ─────────────────────────────────────────────────────────
    function predict(uint256 marketId, Outcome side, uint256 amount) external {
        Market storage m = markets[marketId];
        if (m.status != Status.Open) revert MarketNotOpen();
        if (block.timestamp >= m.resolutionDate) revert BettingClosed();
        if (side != Outcome.Yes && side != Outcome.No) revert InvalidSide();
        if (amount == 0) revert ZeroAmount();

        usdc.safeTransferFrom(msg.sender, address(this), amount);

        if (side == Outcome.Yes) {
            m.yesPool += amount;
            positions[marketId][msg.sender].yesAmount += amount;
        } else {
            m.noPool += amount;
            positions[marketId][msg.sender].noAmount += amount;
        }

        emit PositionTaken(marketId, msg.sender, side, amount);
    }

    // ─── Settlement Request ──────────────────────────────────────────────
    function requestSettlement(uint256 marketId) external {
        Market storage m = markets[marketId];
        if (m.status != Status.Open) revert MarketNotOpen();
        if (block.timestamp < m.requestDeadline) revert TooEarlyForSettlement();

        m.status = Status.SettlementRequested;
        emit SettlementRequested(marketId, m.question);
    }

    // ─── CRE Receiver ───────────────────────────────────────────────────
    function onReport(bytes calldata, /* metadata */ bytes calldata report) external override {
        if (msg.sender != keystoneForwarder) revert UnauthorizedForwarder();
        _processReport(report);
    }

    function _processReport(bytes calldata report) internal {
        (uint256 marketId, uint8 outcomeRaw) = abi.decode(report, (uint256, uint8));
        Market storage m = markets[marketId];

        Outcome result = Outcome(outcomeRaw);

        if (result == Outcome.Yes || result == Outcome.No) {
            uint256 totalPool = m.yesPool + m.noPool;
            uint256 fee = (totalPool * PROTOCOL_FEE_BPS) / 10_000;
            protocolFees[marketId] = fee;

            m.status = Status.Settled;
            m.outcome = result;
            emit MarketSettled(marketId, result);
        } else if (result == Outcome.Inconclusive) {
            m.settlementAttempts++;
            if (m.settlementAttempts >= MAX_SETTLEMENT_ATTEMPTS) {
                m.status = Status.Refunded;
                emit MarketRefunded(marketId);
            } else {
                m.status = Status.Open; // allows another requestSettlement
            }
        }
    }

    // ─── Hard Deadline Refund ────────────────────────────────────────────
    function forceRefund(uint256 marketId) external {
        Market storage m = markets[marketId];
        if (m.status == Status.Settled || m.status == Status.Refunded) {
            revert MarketAlreadyFinalized();
        }
        if (block.timestamp < m.hardDeadline) revert HardDeadlineNotReached();

        m.status = Status.Refunded;
        emit MarketRefunded(marketId);
    }

    // ─── Claims ──────────────────────────────────────────────────────────
    function claimWinnings(uint256 marketId) external {
        Market storage m = markets[marketId];
        if (m.status != Status.Settled) revert NotSettled();

        Position storage pos = positions[marketId][msg.sender];
        if (pos.claimed) revert AlreadyClaimed();

        uint256 winnerAmount;
        uint256 winnerPool;

        if (m.outcome == Outcome.Yes) {
            winnerAmount = pos.yesAmount;
            winnerPool = m.yesPool;
        } else {
            winnerAmount = pos.noAmount;
            winnerPool = m.noPool;
        }

        if (winnerAmount == 0) revert NoWinnings();

        uint256 totalPool = m.yesPool + m.noPool;
        uint256 fee = protocolFees[marketId];
        uint256 distributablePool = totalPool - fee;
        uint256 payout = (winnerAmount * distributablePool) / winnerPool;

        pos.claimed = true;
        usdc.safeTransfer(msg.sender, payout);

        emit WinningsClaimed(marketId, msg.sender, payout);
    }

    function claimRefund(uint256 marketId) external {
        Market storage m = markets[marketId];
        if (m.status != Status.Refunded) revert NotRefunded();

        Position storage pos = positions[marketId][msg.sender];
        if (pos.claimed) revert AlreadyClaimed();

        uint256 refundAmount = pos.yesAmount + pos.noAmount;
        if (refundAmount == 0) revert NoPosition();

        pos.claimed = true;
        usdc.safeTransfer(msg.sender, refundAmount);

        emit RefundClaimed(marketId, msg.sender, refundAmount);
    }

    // ─── Protocol Fee Withdrawal ─────────────────────────────────────────
    function withdrawProtocolFees(uint256 marketId) external {
        uint256 fee = protocolFees[marketId];
        if (fee == 0) revert NoFeesToWithdraw();

        protocolFees[marketId] = 0;
        usdc.safeTransfer(protocolFeeRecipient, fee);
    }

    // ─── Admin ───────────────────────────────────────────────────────────
    function setKeystoneForwarder(address _forwarder) external onlyOwner {
        keystoneForwarder = _forwarder;
    }

    function setProtocolFeeRecipient(address _recipient) external onlyOwner {
        protocolFeeRecipient = _recipient;
    }

    // ─── Views ───────────────────────────────────────────────────────────
    function getMarket(uint256 marketId) external view returns (Market memory) {
        return markets[marketId];
    }

    function getPosition(uint256 marketId, address user) external view returns (Position memory) {
        return positions[marketId][user];
    }

    function getImpliedOdds(uint256 marketId) external view returns (uint256 yesBps, uint256 noBps) {
        Market storage m = markets[marketId];
        uint256 total = m.yesPool + m.noPool;
        if (total == 0) return (5000, 5000);
        yesBps = (m.yesPool * 10_000) / total;
        noBps = 10_000 - yesBps;
    }
}
