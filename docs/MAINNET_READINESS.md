# PIPU BNB Smart Chain Mainnet Readiness

## Current status

**Preparation only — no mainnet deployment has been performed.** The mainnet deploy command is added for review, but do not run it until every item below is resolved and explicitly approved.

- Mainnet network: BNB Smart Chain
- Chain ID: 56
- Official public RPC default: `https://bsc-dataseed.bnbchain.org` (override via `BSC_MAINNET_RPC_URL` when using a trusted provider)
- Fixed supply: 24,000,000 PIPU
- Solidity: 0.8.24
- Recipient addresses: the same five long-term recipient addresses used on testnet
- Mainnet contract address: not deployed

The mainnet RPC URL and chain ID match BNB Chain's published network documentation: https://docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/

The five recipient addresses are intended to remain the long-term allocation destinations across testnet and mainnet. The same EVM address can receive allocations independently on each chain. Testnet balances, contracts, LP tokens, and BNB do not transfer to mainnet.

## Allocation recipients

The constructor immediately transfers the fixed initial allocations to these five environment variables, in this order:

| Environment variable | Allocation | Amount |
| --- | ---: | ---: |
| LIQUIDITY_RECIPIENT | 45% | 10,800,000 PIPU |
| COMMUNITY_RECIPIENT | 25% | 6,000,000 PIPU |
| ECOSYSTEM_RECIPIENT | 15% | 3,600,000 PIPU |
| TREASURY_RECIPIENT | 10% | 2,400,000 PIPU |
| MARKETING_RECIPIENT | 5% | 1,200,000 PIPU |

Keep the same five recipient addresses as testnet for mainnet. Verify each address independently before deployment. The deployment script rejects missing, invalid, zero, or duplicate recipient addresses. Since these are long-term allocation destinations, confirm that each wallet's recovery method and custody arrangement are durable before deploying.

## Required checks before any mainnet transaction

- [ ] Review the complete Solidity source and constructor parameters.
- [ ] Run `npm ci`, `npm audit`, `npm test`, and `npm run compile` from a clean checkout.
- [ ] Obtain an independent smart-contract security review. Automated Slither and test results are not an audit.
- [ ] Decide and document custody controls for treasury, marketing, community, ecosystem, and liquidity allocations. Consider multisig custody for wallets controlled by multiple people or holding substantial funds.
- [ ] Decide whether any allocation needs vesting. The current token contract does not enforce vesting.
- [ ] Design and independently verify liquidity provisioning and LP custody/locking. Token deployment does not create a pool or lock LP tokens.
- [ ] Confirm the five recipient addresses match the intended long-term testnet addresses and are controlled by the intended parties.
- [ ] Confirm the deployer wallet, RPC endpoint, chain ID 56, deployment cost, and recovery plan.
- [ ] Review the final deployment transaction and constructor arguments before signing.
- [ ] Prepare source verification and post-deployment balance/supply checks.

## Deployment guard

The separate `deploy:mainnet` command checks chain ID 56 and requires:

```text
CONFIRM_MAINNET_DEPLOYMENT=I_UNDERSTAND_MAINNET_DEPLOYMENT_IS_IRREVERSIBLE
```

This guard is a deliberate friction mechanism, not a substitute for review. Do not set the confirmation value or run the command until all checklist items are complete and the launch has been explicitly approved.

The mainnet script does not create liquidity, lock tokens, provide vesting, or establish multisig custody.
