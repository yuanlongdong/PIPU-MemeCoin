# Tokenomics

## Fixed parameters

| Parameter | Value |
|---|---:|
| Token name | PIPU |
| Symbol | PIPU |
| Standard | ERC-20 |
| Target network | BNB Smart Chain |
| Initial and maximum supply | 24,000,000 |
| Decimals | 18 |
| Buy/sell tax in token contract | 0% |
| Additional minting | None |
| Upgradeability | None |

The contract mints the entire supply once during construction. There is no owner role or privileged post-deployment token control.

## Initial allocation

| Recipient purpose | Percentage | Tokens |
|---|---:|---:|
| Liquidity allocation | 45% | 10,800,000 |
| Community allocation | 25% | 6,000,000 |
| Ecosystem development | 15% | 3,600,000 |
| Treasury | 10% | 2,400,000 |
| Marketing | 5% | 1,200,000 |
| **Total** | **100%** | **24,000,000** |

## Important custody note

The five recipient addresses are supplied at deployment and receive their allocations immediately. The token contract does not enforce vesting, multisig control, liquidity provisioning, or LP-token locking. A separate airdrop vesting implementation and its current non-deployed status are documented in [Airdrop Vesting](AIRDROP_VESTING.md). Before any public launch, the project must publish the recipient addresses, custody arrangements, lock contracts and unlock schedules where applicable. Do not describe an allocation as locked unless the lock is independently verifiable on-chain.

## No market claims

The PIPU token has been deployed on BNB Smart Chain Testnet (chain ID 97) at:

`0x9953A02560669C2f057F74D9885e14BD4cA46485`

Sourcify reports `exact_match` for both creation and runtime bytecode. See the [verified contract source](https://repo.sourcify.dev/97/0x9953A02560669C2f057F74D9885e14BD4cA46485).

This is a testnet deployment only. No mainnet launch, live market price, liquidity pool, trading volume, holder count, exchange listing, or partnership is claimed.
