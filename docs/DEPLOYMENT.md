# Testnet Deployment

The deployment script is restricted to BNB Smart Chain testnet (chain ID 97).

1. Install Node.js 22 or newer and run `npm ci` to install the exact committed dependency tree.
2. Copy `.env.example` to `.env`.
3. Use a dedicated testnet deployer wallet. Never use a wallet holding mainnet assets.
4. Obtain test BNB from a reputable faucet.
5. Set five distinct, non-zero allocation recipient addresses.
6. Keep `.env` local. Never commit or share the private key.
7. Run `npm audit`, `npm test`, and `npm run compile` before `npm run deploy:testnet`.

The five recipient addresses receive the initial allocations immediately. This contract does not implement vesting, multisig custody, liquidity provisioning, or LP locking. Those arrangements must be designed, independently reviewed, and publicly verifiable before any public launch.

Testnet deployment is not an audit. Do not deploy to mainnet until the source, tests, deployment parameters, custody plan, and independent security review have been checked.


## Completed testnet deployment

- Network: BNB Smart Chain Testnet (chain ID 97)
- Contract: `0x9953A02560669C2f057F74D9885e14BD4cA46485`
- Compiler: Solidity 0.8.24
- Source verification: Sourcify `exact_match` for creation and runtime bytecode
- [Browse verified source and compilation details](https://repo.sourcify.dev/97/0x9953A02560669C2f057F74D9885e14BD4cA46485)

This confirms source-to-bytecode matching on testnet. It is not an independent security audit and does not establish that allocations are locked or that liquidity has been created.
