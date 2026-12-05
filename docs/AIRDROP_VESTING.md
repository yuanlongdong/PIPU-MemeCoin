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
- The campaign claim window is 30 days from contract deployment. Claims are accepted through the exact deadline; they are rejected after it.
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

## Funding, claim deadline, and recovery

The constructor fixes a non-zero `recoveryWallet` and sets `claimDeadline = deployment timestamp + 30 days`. The full `totalAllocation` must be transferred to the contract before any claim; claims revert until fully funded. Because the deadline starts at deployment, fund the contract promptly and publish the claim instructions at launch.

Claims are accepted through the exact deadline and rejected afterward. Strictly after the deadline, anyone may call `recoverUnclaimed()`. The function calculates:

```solidity
totalAllocation - totalClaimedAmount
```

and transfers only that unclaimed amount to the immutable recovery wallet. The caller cannot choose or change the destination. Claimed allocations are excluded from recovery and remain in the contract for each beneficiary's 60-day cliff plus 360-day linear vesting. The recovery function is permissionless, so no administrator key or keeper is required to trigger it; however, a transaction still has to be submitted on-chain.

The contract has no owner, no administrator early unlock, no beneficiary reassignment, and no arbitrary token recovery function. The recovery wallet is a fixed treasury/custody destination, so verify its address carefully before deployment. Lost beneficiary keys remain unrecoverable.

Before a real campaign, publish the campaign allocation, Merkle root, campaign ID, claim deadline, recovery wallet, funding transaction, and claim instructions.

## Required test coverage

The Hardhat tests cover:

- 60-day cliff and zero vested amount at the exact cliff end.
- Linear vesting after the cliff and full vesting after 420 days.
- Independent claim timestamps for different beneficiaries.
- Invalid proofs and duplicate-claim rejection.
- Rejection until the full campaign allocation is funded.
- Claims accepted at the exact 30-day deadline and rejected afterward.
- Recovery blocked before the deadline, permissionless after it, and limited to unclaimed allocations sent to the fixed recovery wallet.
- Previously claimed allocations remain available for their beneficiary's vesting and release.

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


## Testnet deployment workflow

The repository includes a guarded deployment script and a manual GitHub Actions workflow:

- Script: `scripts/deploy-airdrop-vesting.js` (command: `npm run deploy:vesting:testnet`).
- Workflow: `.github/workflows/deploy-airdrop-vesting-testnet.yml`.
- The workflow requires the exact confirmation phrase `DEPLOY PIPU VESTING TO BSC TESTNET` and validates the Merkle root, campaign ID, allocation, recovery wallet, chain ID, PIPU token code, symbol, and fixed 24,000,000 supply.
- It deploys only the vesting contract. It does not transfer PIPU into the vesting contract and does not start claims. After deployment, the campaign must be funded with the exact total allocation and its balance independently verified before claim instructions are published.
- The workflow uses the existing `PIPU_TESTNET_PRIVATE_KEY` and optional `BSC_TESTNET_RPC_URL` GitHub Actions secrets. Never put private keys in workflow inputs, source files, or this document.

Do not run the workflow with placeholder recipients, a sample Merkle root, or an unconfirmed recovery wallet. Generate and review the campaign Merkle data first.
