# PIPU MetaMask mainnet launch flow

This browser utility provides a wallet-confirmed path for the PIPU BNB Smart Chain mainnet deployment and PancakeSwap V2 liquidity transaction.

## Build and publish

The GitHub Pages workflow compiles `contracts/PIPU.sol` using the repository's production Hardhat profile, exports only the ABI and deployment bytecode to `pipu-contract-artifact.json`, and publishes that generated artifact with the static site. The artifact is generated during CI and is not committed as a hand-maintained bytecode file.

## Wallet flow

1. Connect an injected wallet (MetaMask mobile browser is supported) and switch to BNB Smart Chain mainnet (chain ID 56).
2. The page reads the five initial mint `Transfer(0x0, recipient, amount)` events from the known BSC testnet PIPU contract and validates the exact five allocation amounts and distinct recipient addresses.
3. Deploy the exact compiled PIPU artifact with the five testnet allocation recipients. The page estimates deployment gas and blocks the transaction unless the wallet can cover the estimated deployment cost with a 20% buffer while retaining at least 0.0125 BNB.
4. After confirmation, the page verifies contract code, symbol, decimals, total supply, and all five allocation balances. The contract address and transaction hash are stored locally so a page refresh does not lose the deployment result.
5. The liquidity wallet connects and contributes 750 PIPU plus 0.0015 BNB to PancakeSwap V2. The page verifies the token, router, factory, WBNB, token balance, allowance, reserves, and gas. It requests an exact 750 PIPU allowance and then adds liquidity with 0.5% slippage protection.
6. After confirmation, the page verifies the pair and LP balance increase.

## Safety boundaries

- No private key, seed phrase, or signing secret is requested, read, stored, or sent to a server.
- Each deployment, approval, and liquidity transaction requires a separate wallet confirmation.
- Deployment and liquidity are separate steps. If the liquidity allocation is held by a different wallet, connect that wallet before adding liquidity.
- The tool blocks deployment if testnet allocation events cannot be read and validated.
- The tool enforces a retained native BNB balance floor of 0.0125 BNB, not a fixed RMB exchange-rate promise.
- The initial pool contribution is planned as 750 PIPU + 0.0015 BNB. For a new pool this establishes the initial price; for an existing pool, Router02 optimal-amount logic is mirrored and the expected actual contribution is displayed.
- LP tokens are sent to the liquidity transaction signer. This tool does not lock or burn LP tokens.
- The page does not claim that an independent security audit has been completed.
- A successful browser-side deployment is not a substitute for independently verifying the contract on BscScan/Sourcify.
