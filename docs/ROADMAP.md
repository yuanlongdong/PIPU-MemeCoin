# Roadmap

## Phase 1 — Identity and foundation
- [x] Establish PIPU name, ticker, and original character direction.
- [x] Publish the first English landing page.
- [x] Document the proposed token parameters.

## Phase 2 — Contract engineering
- [x] Implement fixed-supply ERC-20 contract.
- [x] Add allocation and transfer unit tests.
- [x] Add BSC testnet deployment guard.
- [x] Run CI to completion and resolve environment failures.
- [x] Add automated Slither static analysis (latest run passed the high-severity threshold; 5 pragma/compiler-version notices remain documented).
- [x] Pin npm dependencies with a committed lockfile.
- [x] Resolve npm audit findings; latest audit reports 0 vulnerabilities.
- [x] Run clean CI: dependency install, audit, compile, and all 5 tests pass.
- [ ] Complete independent code and security review.

## Phase 3 — Testnet validation
- [ ] Confirm recipient wallets and custody plan.
- [ ] Deploy to BSC testnet only after review.
- [ ] Verify source and constructor arguments on testnet explorer.
- [ ] Publish testnet address and reproducible test results.

## Phase 4 — Mainnet decision
Mainnet deployment is not promised or scheduled. It requires a separate decision after legal, operational, security, and liquidity risks have been reviewed. No real funds are to be committed without explicit authorization.
