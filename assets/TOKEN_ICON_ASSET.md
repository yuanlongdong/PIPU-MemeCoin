# PIPU token icon asset

## Source and current files

- Source artwork: `website/assets/pipu-mascot.webp` on `main`, the existing official website mascot.
- `pipu-mascot.webp` is copied from the existing official mascot without changing the artwork.
- `token-logo.svg` is a 32×32 SVG wrapper that embeds the original WebP bytes as a data URI and scales the mascot proportionally.
- **Compatibility is not verified.** An SVG containing an embedded WebP data URI may render in browsers, but this does not establish that BscScan or wallet token-list processors accept it. Do not describe this SVG as a confirmed BscScan-ready logo.
- A standalone PNG export has not yet been produced or validated. Do not submit the current SVG as a confirmed final asset.

## BscScan submission prerequisites

BscScan's token information process is separate from preparing an image. Before submitting:
1. Deploy the token contract on BNB Smart Chain mainnet.
2. Verify and publish the deployed contract source code on BscScan.
3. Sign in to BscScan and complete its contract-address ownership verification.
4. Submit the token information update request with a publicly accessible logo URL and accurate project information. Follow the current upload requirements shown by BscScan at submission time.

Official references:
- https://info.bscscan.com/how-to-update-token-info/
- https://info.bscscan.com/verifyaddress/
- https://info.bscscan.com/how-to-verify-contracts/
- https://bscscan.com/tokenupdate

## Submission status

This PR only prepares a project asset. It has not been submitted to BscScan or any wallet/token directory. PIPU currently has a BSC testnet contract only; do not use the testnet address for a BSC mainnet token profile. No paid priority support or listing service has been purchased.
