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
- Dependencies are pinned by `package-lock.json`; compiler and deployment settings still require production review.

## Pre-launch security checklist

- [ ] Review source code and compiler settings.
- [ ] Run unit tests and verify all expected allocations.
- [x] Run automated Slither analysis; review the remaining pragma/compiler-version notices.
- [x] Pin the npm dependency tree and pass `npm audit` with zero reported vulnerabilities.
- [ ] Obtain an independent smart-contract audit.
- [ ] Verify deployment bytecode and constructor arguments.
- [ ] Confirm all five allocation addresses with their controllers.
- [ ] Put treasury and operational funds under appropriate multisig custody.
- [ ] Publish vesting and LP-lock evidence, if used.
- [ ] Verify the deployed source on the block explorer.
- [ ] Publish a clear incident-response and disclosure process.

Do not deploy to mainnet based solely on passing CI.


## Automated static-analysis result (2026-12-04)

- Slither completed successfully against 8 contracts with 102 detectors enabled.
- The workflow is configured to fail on high-severity or higher findings; this run passed that threshold.
- Slither reported 5 informational results related to Solidity pragma/compiler-version constraints, including broad pragmas in imported OpenZeppelin interfaces. These are not proof of an exploitable defect, but the compiler/dependency policy should be pinned and reviewed.
- The scan is not an independent audit and does not establish that the token is safe to deploy.
- The latest Slither run used the committed lockfile, analyzed 8 contracts with 102 detectors, and completed successfully with the workflow threshold set to high. It reported 5 pragma/compiler-version notices, largely from imported OpenZeppelin source constraints.
- The latest locked dependency audit reported 0 vulnerabilities. The lockfile is committed and CI uses `npm ci` for reproducible installation.
- These automated checks reduce known toolchain risk but are not an independent audit.
