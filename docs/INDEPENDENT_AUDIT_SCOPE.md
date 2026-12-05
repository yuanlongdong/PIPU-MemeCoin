# Independent Security Review Request — PIPU

## Review status

This document is a request for an independent review, not an audit report. No independent audit has been completed or commissioned by this repository change. Do not describe the project as audited until a qualified reviewer has examined the exact source revision and delivered a written report.

## Review target

- Repository: https://github.com/yuanlongdong/PIPU-MemeCoin
- Preparation branch: `prepare/bsc-mainnet-readiness`
- Review commit: The reviewer must record the exact commit SHA actually examined in the written report. Do not rely on a stale SHA copied from this request.
- Solidity compiler: 0.8.24
- Production build profile: optimizer enabled, 200 runs
- Token contract: `contracts/PIPU.sol`
- Mainnet deployment and liquidity scripts:
  - `scripts/deploy-mainnet.js`
  - `scripts/add-pancakeswap-v2-liquidity-mainnet.js`
  - `scripts/mainnet-validation.js`

The reviewer should first confirm the branch/commit and compiler settings. Any source change after this commit requires review of the changed revision.

## Scope requested

### 1. ERC-20 token contract

Review constructor allocation logic, fixed-supply invariant, recipient validation, ERC-20 inheritance and external dependency assumptions. Confirm whether the implementation has unintended minting, privileged control, transfer restrictions, hidden fees, reentrancy exposure, or other material risks.

### 2. Deployment process

Review chain-ID enforcement, signer selection, recipient validation, gas estimation, reserve-floor enforcement, execution guards, constructor argument ordering, and post-deployment verification. Check whether read-only mode can accidentally broadcast a transaction and whether live mode can run with an unintended signer or network.

### 3. Liquidity process

Review PancakeSwap V2 Router02/factory/WBNB configuration, token/pair identity checks, reserve-ratio calculation, slippage minimums, allowance behavior, gas preflight, LP recipient selection, and post-transaction verification. Identify any conditions under which the script could contribute unexpected amounts or send LP tokens to an unintended address.

### 4. Build and dependency configuration

Review the exact lockfile, Hardhat configuration, OpenZeppelin version, production compiler profile, CI workflows, and dependency audit policy. Distinguish production dependency findings from development-toolchain findings.

## Expected deliverables

Please provide a written report containing:

- Exact repository commit and files reviewed
- Review methodology and tools/versions
- Findings ranked Critical / High / Medium / Low / Informational
- Reproduction steps and affected code locations for each finding
- Recommended fixes and whether each issue blocks mainnet deployment
- Explicit statement of what was not reviewed or could not be verified

A clean automated scanner run is not a substitute for this independent review.

## Known design constraints to evaluate, not silently assume away

- Total supply is fixed at 24,000,000 PIPU and allocated at construction to five distinct addresses.
- The token contract has no vesting, multisig, owner/admin, mint-after-deployment, transfer tax, blacklist, pause, or proxy functionality.
- The token contract does not lock recipient balances or LP tokens.
- The liquidity script targets PancakeSwap V2 and does not lock or burn LP tokens.
- The mainnet scripts are read-only unless their explicit execution flags and exact confirmation strings are set.
- The default retained native-token reserve is 0.0125 BNB; this is a configurable balance floor, not a live gas estimate or guarantee of a fixed CNY value.

## Mainnet release gate

Do not deploy the token or create a mainnet pool until the independent review is complete, all deployment-blocking findings are fixed and re-reviewed, the five allocation addresses and LP recipient are independently confirmed, and the final transaction parameters are reviewed before signing.
