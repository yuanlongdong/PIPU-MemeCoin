# PIPU Airdrop Vesting Specification

## Status

This is a proposed implementation in the repository for testnet development and review. It has not been deployed to BNB Smart Chain mainnet, and it is not an audit. The existing PIPU token contract and its testnet deployment are unchanged.

## Final schedule

Each beneficiary has an independent schedule that starts when that beneficiary successfully calls `claim`:

- Cliff: 60 days from that beneficiary's claim transaction.
- During the cliff, vested amount is exactly zero, including at the exact cliff-end timestamp.
- After the cliff, vesting is linear by second over 360 days.
- Fully vested: 420 days after the beneficiary's claim timestamp.
- No initial unlock and no administrator early-unlock function.
- A beneficiary can release any amount already vested at any time.

For allocation `A`, claim timestamp `T`, and current timestamp `t`:

- If `t <= T + 60 days`, vested amount is `0`.
- Otherwise, `elapsedAfterCliff = t - (T + 60 days)`.
- If `elapsedAfterCliff >= 360 days`, vested amount is `A`.
- Otherwise, vested amount is `floor(A * elapsedAfterCliff / 360 days)`.

Solidity integer division rounds down. Any final rounding remainder becomes releasable when the full 360-day vesting period has elapsed.

## Claim authorization

The contract uses an immutable Merkle root. Each leaf is:

```solidity
keccak256(
    abi.encode(
        block.chainid,
        address(token),
        campaignId,
        beneficiary,
        allocation
    )
)
```

The campaign ID is a non-zero, unique `bytes32` value chosen for each campaign. Including the chain ID and token address prevents a proof from being reused for another chain or token. The distributor address is deliberately not part of the leaf, so the Merkle tree can be generated before deployment; use a unique campaign ID for every deployment.

Merkle internal nodes use sorted-pair hashing: hash the concatenation of the lower bytes32 value followed by the higher bytes32 value. The proof generator must use exactly this convention.

A beneficiary must call `claim` from their own address. Each address can claim once. The contract caps aggregate claims at `totalAllocation`.

## Funding and custody

Before the first claim, the contract must hold at least `totalAllocation` PIPU. Claims revert until the full campaign allocation is funded. The contract has no owner, no admin withdrawal, no emergency unlock, no beneficiary reassignment, and no arbitrary token recovery function.

This is intentionally restrictive, but it has a trade-off: allocations that are never claimed remain in the contract permanently. Lost beneficiary keys also cannot be recovered. The project must review this trade-off and publish the campaign allocation, Merkle root, campaign ID, funding transaction, and claim instructions before a real campaign.

## Required test coverage

The Hardhat tests cover:

- 60-day cliff and zero vested amount at the exact cliff end.
- Linear vesting after the cliff and full vesting after 420 days.
- Independent claim timestamps for different beneficiaries.
- Invalid proofs and duplicate-claim rejection.
- Rejection until the full campaign allocation is funded.

Generate the Merkle root and per-beneficiary proofs with `scripts/generate-airdrop-merkle.js`. Supply these environment variables:

- `AIRDROP_INPUT`: path to a JSON array such as `[{"address":"0x...","amount":"10000"}]` (amounts are whole PIPU units, up to 18 decimals).
- `AIRDROP_CHAIN_ID`: `97` for BSC Testnet or `56` for BSC Mainnet.
- `AIRDROP_TOKEN_ADDRESS`: the token address on that chain.
- `AIRDROP_CAMPAIGN_ID`: a unique non-zero `bytes32` campaign identifier.

Example invocation:

```bash
AIRDROP_INPUT=./airdrop-recipients.json AIRDROP_CHAIN_ID=97 AIRDROP_TOKEN_ADDRESS=0xYourTestnetToken AIRDROP_CAMPAIGN_ID=0xYourUniqueBytes32 npx hardhat run scripts/generate-airdrop-merkle.js
```

The output includes the root, total allocation, and each recipient's proof. Verify the generated output and total before deploying or funding anything.

Run:

```bash
npm ci
npm test
npm run compile
```

## Deployment restrictions

- Test and review on BNB Smart Chain Testnet (chain ID 97) first.
- Do not use the mainnet chain ID (56) until the implementation, Merkle generator, campaign data, custody plan, and independent security review are complete.
- Do not describe the airdrop as live or locked until a deployed contract and its on-chain funding and claim rules have been independently verified.
- The airdrop vesting contract is separate from the PIPU ERC-20 token contract. It does not change the token's fixed 24,000,000 supply.
