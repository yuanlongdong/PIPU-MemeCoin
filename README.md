# PIPU

**404 Not Found. Fun Found.**

PIPU is an original internet-native character and experimental meme-token project.

## Status

Testnet deployment is complete. The PIPU contract is deployed on BNB Smart Chain Testnet (chain ID 97), and Sourcify reports exact matches for both creation and runtime bytecode. This is not a mainnet launch. No live liquidity pool, market, holder count, or trading volume is claimed. The website is English-only.

- Testnet contract: `0x9953A02560669C2f057F74D9885e14BD4cA46485`
- [Verified source on Sourcify](https://repo.sourcify.dev/97/0x9953A02560669C2f057F74D9885e14BD4cA46485)
- [BSCTrace testnet explorer](https://testnet.bsctrace.com/) (search the contract address)

## Token specification

- Name / symbol: PIPU / PIPU
- Target network: BNB Smart Chain (BSC)
- Fixed supply: 24,000,000 PIPU
- Decimals: 18
- Token-level transfer tax: 0%
- Post-deployment minting: not supported

## Allocation

| Allocation | Share | Amount |
|---|---:|---:|
| Liquidity allocation | 45% | 10,800,000 |
| Community allocation | 25% | 6,000,000 |
| Ecosystem development | 15% | 3,600,000 |
| Treasury | 10% | 2,400,000 |
| Marketing | 5% | 1,200,000 |
| **Total** | **100%** | **24,000,000** |

The contract distributes tokens to five constructor-supplied addresses. It does not lock tokens or create liquidity. Any lockup must be implemented separately and evidenced on-chain.

## Development

Requires Node.js 22 or newer.

```bash
npm ci
npm audit
npm test
npm run compile
```

See [Deployment Guide](docs/DEPLOYMENT.md). Never commit private keys, seed phrases, or RPC credentials.

## Security design

The token intentionally has no owner, post-deployment mint function, tax logic, blacklist, pause switch, transfer restrictions, or upgradeable proxy. This does not mean the project is audited or risk-free.

## Disclaimer

PIPU is an experimental digital-token and internet-culture project. Tokens may lose all value. This repository is not investment, legal, tax, or financial advice. Obtain independent professional review before any public launch.


## Website

The English-only static website is in `website/`. To publish it, enable GitHub Pages for this repository with **GitHub Actions** as the build source, then run the **Deploy PIPU Website** workflow from the Actions tab. The repository is currently private; Pages availability depends on the repository's GitHub plan and visibility settings.

## Project documents

- [Tokenomics](docs/TOKENOMICS.md)
- [Airdrop vesting specification](docs/AIRDROP_VESTING.md)
- [Security scope and launch checklist](docs/SECURITY.md)
- [Roadmap](docs/ROADMAP.md)
- [Testnet deployment guide](docs/DEPLOYMENT.md)
- [PancakeSwap testnet liquidity guide](docs/LIQUIDITY_TESTNET.md)
