# Security

## Contract design properties

- Uses OpenZeppelin ERC-20 implementation.
- Fixed initial supply of 24,000,000 tokens.
- No owner or privileged administrator.
- No post-deployment mint function.
- No transfer tax, blacklist, pause switch, or custom transfer restriction.
- No upgradeable proxy.
- Constructor rejects zero and duplicate allocation recipients.

## Known limitations

- The contract does not lock or vest allocations.
- The contract does not create a liquidity pool or lock LP tokens.
- A compromised recipient wallet can lose its allocation.
- A fixed-supply token can still be economically worthless or illiquid.
- A successful unit test is not a security audit.
- Dependencies, compiler versions, deployment tooling, and build artifacts must be reviewed and pinned before production use.

## Pre-launch security checklist

- [ ] Review source code and compiler settings.
- [ ] Run unit tests and verify all expected allocations.
- [ ] Run static analysis and resolve findings.
- [ ] Obtain an independent smart-contract audit.
- [ ] Verify deployment bytecode and constructor arguments.
- [ ] Confirm all five allocation addresses with their controllers.
- [ ] Put treasury and operational funds under appropriate multisig custody.
- [ ] Publish vesting and LP-lock evidence, if used.
- [ ] Verify the deployed source on the block explorer.
- [ ] Publish a clear incident-response and disclosure process.

Do not deploy to mainnet based solely on passing CI.
