// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title PIPU
 * @notice Fixed-supply ERC-20 token with five constructor-defined allocations.
 * @dev No owner, post-deployment mint, tax, blacklist, pause, or proxy logic.
 *      Recipient wallets are not automatically locked by this contract.
 */
contract PIPU is ERC20 {
    uint256 public constant TOTAL_SUPPLY = 24_000_000 ether;
    uint256 public constant LIQUIDITY_ALLOCATION = 10_800_000 ether;
    uint256 public constant COMMUNITY_ALLOCATION = 6_000_000 ether;
    uint256 public constant ECOSYSTEM_ALLOCATION = 3_600_000 ether;
    uint256 public constant TREASURY_ALLOCATION = 2_400_000 ether;
    uint256 public constant MARKETING_ALLOCATION = 1_200_000 ether;

    error ZeroAddress();
    error DuplicateRecipient();

    constructor(
        address liquidityRecipient,
        address communityRecipient,
        address ecosystemRecipient,
        address treasuryRecipient,
        address marketingRecipient
    ) ERC20("PIPU", "PIPU") {
        if (
            liquidityRecipient == address(0) ||
            communityRecipient == address(0) ||
            ecosystemRecipient == address(0) ||
            treasuryRecipient == address(0) ||
            marketingRecipient == address(0)
        ) revert ZeroAddress();

        if (
            liquidityRecipient == communityRecipient ||
            liquidityRecipient == ecosystemRecipient ||
            liquidityRecipient == treasuryRecipient ||
            liquidityRecipient == marketingRecipient ||
            communityRecipient == ecosystemRecipient ||
            communityRecipient == treasuryRecipient ||
            communityRecipient == marketingRecipient ||
            ecosystemRecipient == treasuryRecipient ||
            ecosystemRecipient == marketingRecipient ||
            treasuryRecipient == marketingRecipient
        ) revert DuplicateRecipient();

        _mint(liquidityRecipient, LIQUIDITY_ALLOCATION);
        _mint(communityRecipient, COMMUNITY_ALLOCATION);
        _mint(ecosystemRecipient, ECOSYSTEM_ALLOCATION);
        _mint(treasuryRecipient, TREASURY_ALLOCATION);
        _mint(marketingRecipient, MARKETING_ALLOCATION);

        assert(totalSupply() == TOTAL_SUPPLY);
    }
}
