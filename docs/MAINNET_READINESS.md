# PIPU BNB Smart Chain Mainnet Readiness

## Current status

**Preparation only — no mainnet deployment or liquidity transaction has been performed.** The mainnet commands are added for review, but do not run them until every launch check is resolved and the launch is explicitly approved.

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

Keep the same five recipient addresses as testnet for mainnet. Verify each address independently before deployment. The deployment script rejects missing, invalid, zero, or duplicate recipient addresses.

## PancakeSwap liquidity plan (V2)

The mainnet liquidity script is deliberately separate from the token deployment script. It targets **PancakeSwap V2**, not V3 or Infinity. The configured BNB Smart Chain V2 endpoints are:

| Contract | Address |
| --- | --- |
| V2 Router | `0x10ED43C718714eb63d5aA57B78B54704E256024E` |
| V2 Factory | `0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73` |
| WBNB | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` |

The V2 addresses are cross-checked against public PancakeSwap V2 integration references and BNB ecosystem references. Before any real transaction, the script additionally checks on-chain bytecode, router `factory()`, router `WETH()`, PIPU symbol/decimals/supply, chain ID, and pair token identities. Reference: https://github.com/0xfnzero/pancakeswap-sdk

The script requires all of the following:
- `PIPU_MAINNET_TOKEN_ADDRESS`: the actual deployed PIPU mainnet contract; it has no testnet fallback.
- `PIPU_MAINNET_LIQUIDITY_PRIVATE_KEY`: a protected secret for the wallet that holds the PIPU being contributed. Do not put it in source control or workflow inputs.
- `PIPU_MAINNET_LIQUIDITY_AMOUNT` and `BNB_MAINNET_LIQUIDITY_AMOUNT`: amounts chosen after deciding the initial pool ratio.
- Read-only preflight is the default: `npm run liquidity:check:mainnet` performs RPC, contract, balance, and pair checks without sending transactions.
- To permit actual transactions, explicitly set `PIPU_MAINNET_LIQUIDITY_EXECUTE=true` **and** `CONFIRM_MAINNET_POOL_CREATION=CREATE PIPU/BNB POOL ON BSC MAINNET`, then run `npm run liquidity:add:mainnet`.
- Optional `PIPU_MAINNET_LP_RECIPIENT`; if omitted, LP tokens go to the liquidity signer.
- Optional `PIPU_MAINNET_GAS_RESERVE_BNB`; defaults to `0.0125` BNB and sets the minimum native BNB balance to retain after the requested contribution. This conservative default is intended to preserve roughly ¥35 at the planning exchange rate; verify against the live BNB/CNY rate and wallet balance. It is a configurable floor, not a dynamic gas estimate. The read-only liquidity preflight accepts `PIPU_MAINNET_LIQUIDITY_ADDRESS` and does not need a private key.

For a new or empty pair, the requested PIPU/BNB ratio establishes the initial pool price. For an existing liquid pair, the script mirrors PancakeSwap V2 Router02's optimal-amount selection: it calculates the expected matched PIPU and BNB contribution from current reserves, then applies the slippage tolerance to those expected amounts. This avoids the previous overly strict behavior where minimums were calculated from both full requested amounts and could reject a valid reserve-ratio adjustment. A pair with only one nonzero reserve is treated as abnormal and rejected. The preflight prints requested amounts, expected actual contribution, and minimum accepted amounts so they can be reviewed before execution.

Slippage is limited to 0–5% and defaults to 0.5%. It protects the minimum amounts accepted by the router; it does not protect against choosing a bad initial price for a new pool. For a new pool, independently calculate and approve the initial ratio before enabling execution. If the router allowance is already sufficient, the preflight estimates both approval (if needed) and add-liquidity gas. If allowance is insufficient, add-liquidity gas cannot be reliably estimated until the router allowance exists; do not enable execution based on an incomplete estimate. A separately reviewed approval transaction may be needed, followed by another read-only preflight. The script does not lock or burn LP tokens. The LP recipient controls the resulting liquidity position and must be deliberately selected.

No mainnet liquidity script has been executed. The script is not a recommendation for the initial price or liquidity size.

## Required checks before any mainnet transaction

- [ ] Review the complete Solidity source and constructor parameters.
- [ ] Run `npm ci`, `npm audit`, `npm test`, and `npm run compile` from a clean checkout.
- [ ] Obtain an independent smart-contract security review. Automated Slither and test results are not an audit.
- [ ] Confirm the five recipient addresses match the intended long-term testnet addresses.
- [ ] Decide and document whether any allocation needs vesting. The current token contract does not enforce vesting.
- [ ] Decide how LP tokens will be held or locked; the current script sends LP tokens to the configured recipient and does not lock them.
- [ ] Confirm the deployer wallet, RPC endpoint, chain ID 56, deployment cost, and recovery plan.
- [ ] Review the final deployment transaction and constructor arguments before signing.
- [ ] After deployment, verify source code and independently check total supply and all five balances.
- [ ] Before liquidity, independently verify token address, liquidity signer balance, contribution amounts, initial price, LP recipient, and gas reserve.

## GitHub Actions read-only preflight

The manual workflow `.github/workflows/mainnet-preflight.yml` runs the same read-only deployment check inside GitHub Actions. Configure the repository settings before running it:

- Repository **Settings → Secrets and variables → Actions → Variables**: add `PIPU_MAINNET_DEPLOYER_ADDRESS` with the public deployer wallet address, plus `LIQUIDITY_RECIPIENT`, `COMMUNITY_RECIPIENT`, `ECOSYSTEM_RECIPIENT`, `TREASURY_RECIPIENT`, and `MARKETING_RECIPIENT` with the five intended allocation addresses. These are public wallet addresses, not private keys; use the same long-term addresses as the testnet allocation.
- Optionally add `BSC_MAINNET_RPC_URL` under **Secrets** to use a trusted BSC mainnet RPC provider. If omitted, the workflow uses the public endpoint configured in `hardhat.config.js`.
- Open **Actions → BSC Mainnet Read-only Preflight → Run workflow**.

The workflow grants only `contents: read`, is manually triggered, and forces `PIPU_MAINNET_DEPLOY_EXECUTE=false`. It does not receive or require a private key and cannot perform a deployment. Review the run log for chain ID, estimated gas, estimated BNB cost, and the required balance including the 20% buffer.

## Deployment guard

The `deploy:check:mainnet` command is read-only by default. It estimates deployment gas using the configured mainnet RPC and checks the public deployer address balance against estimated deployment cost plus a 20% buffer and the configured retained BNB reserve (default 0.0125 BNB). The same reserve is enforced by the liquidity preflight after the requested contribution and estimated gas. Set `PIPU_MAINNET_DEPLOYER_ADDRESS` to that public address; no private key is needed for read-only preflight. A private key is required only when live deployment is explicitly enabled. The `deploy:mainnet` command also remains read-only unless both of these variables are explicitly set:

```text
PIPU_MAINNET_DEPLOY_EXECUTE=true
CONFIRM_MAINNET_DEPLOYMENT=I_UNDERSTAND_MAINNET_DEPLOYMENT_IS_IRREVERSIBLE
```

The `liquidity:check:mainnet` command is read-only by default and never sends approval or liquidity transactions. The `liquidity:add:mainnet` command also remains read-only unless both of these variables are explicitly set:

```text
PIPU_MAINNET_LIQUIDITY_EXECUTE=true
CONFIRM_MAINNET_POOL_CREATION=CREATE PIPU/BNB POOL ON BSC MAINNET
```

These guards add friction; they are not substitutes for review. Do not enable execution until all checks are complete and the launch has been explicitly approved.

Token deployment does not create liquidity. Liquidity creation does not lock LP tokens. Neither script provides vesting or multisig custody.
