# PIPU token icon asset

## Source and format

- Source artwork: `website/assets/pipu-mascot.webp` on `main` (the existing official website mascot).
- `token-logo.svg` is an SVG with a 32×32 canvas. It embeds the exact source WebP bytes and scales the mascot proportionally; it does not redraw or replace the artwork.
- The SVG format and 32×32 dimensions match BscScan's published token-logo criteria: SVG 32×32 or PNG 64×64.
- Public source URL after this change is merged to `main`: `https://raw.githubusercontent.com/yuanlongdong/PIPU-MemeCoin/main/assets/token-logo.svg`.

## BscScan submission prerequisites

BscScan's official process requires:
1. Deploy the token contract on BNB Smart Chain mainnet.
2. Verify and publish the deployed contract source code on BscScan.
3. Sign in to BscScan and verify ownership of the mainnet contract address.
4. Submit the token information update request with the public logo URL and accurate project information. BscScan reviews submissions before publishing.

Official references:
- https://info.bscscan.com/how-to-update-token-info/
- https://info.bscscan.com/verifyaddress/
- https://info.bscscan.com/how-to-verify-contracts/
- https://bscscan.com/tokenupdate

## Submission status

This PR only prepares a project asset. It has not been submitted to BscScan or any wallet/token directory. PIPU currently has a BSC testnet contract only; do not use the testnet address for a BSC mainnet token profile. No paid priority support or listing service has been purchased.
