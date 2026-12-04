# PIPU

**404 Not Found. Fun Found.**

PIPU is an original internet-native character and experimental meme-token project.

## Status

Early development. No token has been deployed. There is no live liquidity pool, market, holder count, or trading volume. The website is English-only.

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
- [Security scope and launch checklist](docs/SECURITY.md)
- [Roadmap](docs/ROADMAP.md)
- [Testnet deployment guide](docs/DEPLOYMENT.md)
