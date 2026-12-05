# PIPU / tBNB Testnet Liquidity

This procedure is for BNB Smart Chain **testnet only** (chain ID 97). It uses PancakeSwap V2's testnet router and creates the PIPU/WBNB pair through `addLiquidityETH`.

## Important

- This is a testnet operation. Testnet tBNB has no intended real-world value.
- The script refuses any chain ID other than 97.
- The script verifies the PIPU token address, symbol, decimals, fixed total supply, router bytecode, router factory, and wrapped-native-token address before sending transactions.
- The signer must hold both the requested PIPU and enough tBNB for the contribution plus a gas reserve.
- The LP tokens are sent to `LP_RECIPIENT`, or to the signer if no recipient is supplied. Keep the wallet safe; the LP tokens represent control over the contributed liquidity.
- Creating the first pool establishes its initial price from the PIPU/tBNB contribution ratio. Choose both amounts deliberately. A later liquidity addition does not reset an existing pool's price.
- The script does not buy or sell tokens, does not burn or lock LP tokens, and does not touch mainnet.
- The V2 router/factory addresses are checked on-chain by the script. If the testnet deployment changes or is unavailable, the script stops rather than guessing.

## PancakeSwap BSC testnet V2 addresses

- Router: `0x9Ac64Cc6e4415144C455BD8E4837Fea55603e5c3`
- Factory: `0xb7926c0430afb07aa7defde6da862ae0bde767bc`
- WBNB: `0xae13d989daC2f0dEbFf460aC112a837C89baa7cd`

These are configured as testnet addresses; the script additionally checks deployed bytecode and the router's `factory()` and `WETH()` responses before use.

## Run locally

Copy `.env.example` to `.env` and set:

```dotenv
DEPLOYER_PRIVATE_KEY=
BSC_TESTNET_RPC_URL=
PIPU_LIQUIDITY_AMOUNT=
TBNB_LIQUIDITY_AMOUNT=
CONFIRM_POOL_CREATION=CREATE PIPU/TBNB POOL ON BSC TESTNET
LP_RECIPIENT=
LIQUIDITY_SLIPPAGE_BPS=50
```

Then run:

```bash
npm ci
npm run liquidity:add:testnet
```

Do not commit `.env` or share the private key. The confirmation phrase is an additional guard, not a substitute for reviewing the transaction.

## Run through GitHub Actions

Open **Actions → Create PIPU Testnet Liquidity Pool → Run workflow**. Enter the exact confirmation phrase, PIPU amount, and tBNB amount. Optionally set the LP recipient. The workflow uses `PIPU_LIQUIDITY_PRIVATE_KEY` if configured, otherwise it falls back to the existing `PIPU_TESTNET_PRIVATE_KEY` repository secret; it never asks for a key as a workflow input. If the liquidity allocation is held by a separate wallet, configure `PIPU_LIQUIDITY_PRIVATE_KEY` as a GitHub Actions secret for that wallet. Never paste a private key into workflow inputs, chat, or source files.

If that secret's wallet does not hold enough PIPU, the run will fail safely. In that case, the liquidity allocation must first be transferred to the wallet used to sign the transaction, or the workflow must be configured with an appropriately secured liquidity-wallet secret by the repository owner.

## Initial price

For a new pool:

```
PIPU per tBNB = PIPU amount / tBNB amount
```

Example only: 100,000 PIPU plus 1 tBNB establishes an initial ratio of 100,000 PIPU per tBNB. This is not a price recommendation.

For an existing pool, the router uses the existing reserve ratio and the script's minimum-amount constraints; a large mismatch reverts rather than silently accepting a materially different deposit.

## After execution

The Actions log prints the transaction hash, pair address, reserves, and LP-token balance. Verify the pair and transaction on BscScan Testnet before attempting swaps.
