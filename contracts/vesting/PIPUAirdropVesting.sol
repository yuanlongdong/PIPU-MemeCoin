// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title PIPUAirdropVesting
 * @notice Immutable Merkle airdrop with a per-beneficiary 60-day cliff and
 *         360-day linear vesting period after that cliff.
 * @dev Claims are open for 30 days after deployment. After the deadline,
 *      anyone may trigger recovery of unclaimed allocations to the immutable
 *      recovery wallet. Claimed allocations remain reserved for beneficiaries.
 *
 * Merkle leaf:
 * keccak256(abi.encode(block.chainid, address(token), campaignId, account, amount))
 */
contract PIPUAirdropVesting is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant CLIFF_DURATION = 60 days;
    uint256 public constant VESTING_DURATION = 360 days;
    uint256 public constant TOTAL_VESTING_DURATION =
        CLIFF_DURATION + VESTING_DURATION;
    uint256 public constant CLAIM_DURATION = 30 days;

    IERC20 public immutable token;
    bytes32 public immutable merkleRoot;
    bytes32 public immutable campaignId;
    uint256 public immutable totalAllocation;
    address public immutable recoveryWallet;
    uint256 public immutable claimDeadline;

    mapping(address => uint256) public claimedAmount;
    mapping(address => uint64) public claimTime;
    mapping(address => uint256) public releasedAmount;

    uint256 public totalClaimedAmount;
    uint256 public totalReleasedAmount;
    bool public unclaimedRecovered;

    error ZeroAddress();
    error ZeroValue();
    error InvalidProof();
    error AlreadyClaimed();
    error ClaimPeriodEnded();
    error ClaimPeriodActive();
    error NothingToRecover();
    error CampaignCapExceeded();
    error CampaignNotFullyFunded();
    error NothingToRelease();

    event AirdropClaimed(address indexed beneficiary, uint256 amount, uint64 claimTime);
    event TokensReleased(address indexed beneficiary, uint256 amount);
    event UnclaimedTokensRecovered(address indexed recoveryWallet, uint256 amount);

    constructor(
        IERC20 token_,
        bytes32 merkleRoot_,
        bytes32 campaignId_,
        uint256 totalAllocation_,
        address recoveryWallet_
    ) {
        if (address(token_) == address(0) || recoveryWallet_ == address(0)) {
            revert ZeroAddress();
        }
        if (merkleRoot_ == bytes32(0) || campaignId_ == bytes32(0) || totalAllocation_ == 0) {
            revert ZeroValue();
        }

        token = token_;
        merkleRoot = merkleRoot_;
        campaignId = campaignId_;
        totalAllocation = totalAllocation_;
        recoveryWallet = recoveryWallet_;
        claimDeadline = block.timestamp + CLAIM_DURATION;
    }

    /**
     * @notice Register the caller's one-time airdrop entitlement.
     * @dev Claim time is recorded individually for each beneficiary.
     *      The full campaign allocation must already be funded.
     */
    function claim(uint256 amount, bytes32[] calldata proof) external {
        if (block.timestamp > claimDeadline) revert ClaimPeriodEnded();
        if (amount == 0) revert ZeroValue();
        if (claimedAmount[msg.sender] != 0) revert AlreadyClaimed();
        if (totalClaimedAmount + amount > totalAllocation) revert CampaignCapExceeded();
        if (token.balanceOf(address(this)) < totalAllocation) {
            revert CampaignNotFullyFunded();
        }

        bytes32 leaf = keccak256(
            abi.encode(block.chainid, address(token), campaignId, msg.sender, amount)
        );
        if (!MerkleProof.verify(proof, merkleRoot, leaf)) revert InvalidProof();

        claimedAmount[msg.sender] = amount;
        claimTime[msg.sender] = uint64(block.timestamp);
        totalClaimedAmount += amount;

        emit AirdropClaimed(msg.sender, amount, uint64(block.timestamp));
    }

    /**
     * @notice Recover the campaign allocation that no beneficiary claimed.
     * @dev Callable by anyone strictly after the 30-day claim deadline. The
     *      destination is fixed at deployment. Claimed allocations are excluded.
     */
    function recoverUnclaimed() external nonReentrant {
        if (block.timestamp <= claimDeadline) revert ClaimPeriodActive();
        if (unclaimedRecovered) revert NothingToRecover();

        uint256 amount = totalAllocation - totalClaimedAmount;
        if (amount == 0) revert NothingToRecover();

        unclaimedRecovered = true;
        token.safeTransfer(recoveryWallet, amount);
        emit UnclaimedTokensRecovered(recoveryWallet, amount);
    }

    /**
     * @notice Total amount vested for a beneficiary at the current block time.
     * @return Zero through the exact cliff-end timestamp; then linear vesting.
     */
    function vestedAmount(address beneficiary) public view returns (uint256) {
        uint256 allocation = claimedAmount[beneficiary];
        if (allocation == 0) return 0;

        uint256 cliffEnd = uint256(claimTime[beneficiary]) + CLIFF_DURATION;
        if (block.timestamp <= cliffEnd) return 0;

        uint256 elapsedAfterCliff = block.timestamp - cliffEnd;
        if (elapsedAfterCliff >= VESTING_DURATION) return allocation;

        return allocation * elapsedAfterCliff / VESTING_DURATION;
    }

    function releasableAmount(address beneficiary) public view returns (uint256) {
        return vestedAmount(beneficiary) - releasedAmount[beneficiary];
    }

    /**
     * @notice Withdraw only the caller's already-vested and unreleased tokens.
     */
    function release() external nonReentrant {
        uint256 amount = releasableAmount(msg.sender);
        if (amount == 0) revert NothingToRelease();

        releasedAmount[msg.sender] += amount;
        totalReleasedAmount += amount;

        token.safeTransfer(msg.sender, amount);
        emit TokensReleased(msg.sender, amount);
    }
}
