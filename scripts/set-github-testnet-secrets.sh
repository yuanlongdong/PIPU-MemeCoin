#!/usr/bin/env bash
set -euo pipefail

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is required. Install it and run: gh auth login" >&2
  exit 1
fi
if [[ ! -f .env.testnet.local ]]; then
  echo "Missing .env.testnet.local. Run: npm run wallets:testnet" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env.testnet.local
set +a

required=(PIPU_TESTNET_PRIVATE_KEY PIPU_LIQUIDITY_RECIPIENT PIPU_COMMUNITY_RECIPIENT PIPU_ECOSYSTEM_RECIPIENT PIPU_TREASURY_RECIPIENT PIPU_MARKETING_RECIPIENT)
for name in "${required[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing value: $name" >&2
    exit 1
  fi
  printf '%s' "${!name}" | gh secret set "$name"
  echo "Set GitHub Actions secret: $name"
done

unset PIPU_TESTNET_PRIVATE_KEY PIPU_LIQUIDITY_RECIPIENT PIPU_COMMUNITY_RECIPIENT PIPU_ECOSYSTEM_RECIPIENT PIPU_TREASURY_RECIPIENT PIPU_MARKETING_RECIPIENT
echo "All six testnet secrets were uploaded. Secret values were not printed."
