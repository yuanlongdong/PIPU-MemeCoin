// Pure input validation shared by the BNB Chain mainnet scripts.
// These helpers do not access RPCs, wallets, or signing APIs.
export function parseDecimalUnits(value, decimals, label, { allowZero = false } = {}) {
  if (typeof value !== "string" || !/^\\d+(\\.\\d+)?$/.test(value)) {
    throw new Error(`${label} must be a decimal number.`);
  }
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) {
    throw new Error(`${label} supports at most ${decimals} decimal places.`);
  }
  const units = BigInt(whole) * (10n ** BigInt(decimals)) +
    BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
  if (!allowZero && units === 0n) throw new Error(`${label} must be greater than zero.`);
  return units;
}

export function parseSlippageBps(value, defaultValue = "50") {
  const raw = value === undefined || value === null || value === "" ? defaultValue : String(value);
  if (!/^\\d+$/.test(raw)) throw new Error("Slippage must be an integer from 0 to 500 bps.");
  const bps = Number(raw);
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 500) {
    throw new Error("Slippage must be an integer from 0 to 500 bps.");
  }
  return bps;
}

export function parseGasReserveBnb(value, defaultValue = "0.003") {
  const raw = value === undefined || value === null || value.trim() === "" ? defaultValue : value.trim();
  return parseDecimalUnits(raw, 18, "PIPU_MAINNET_GAS_RESERVE_BNB", { allowZero: true });
}

export function validateDistinctRecipients(ethers, values, labels) {
  if (!Array.isArray(values) || values.length !== labels.length) {
    throw new Error("Recipient configuration is incomplete.");
  }
  const recipients = values.map((value, index) => {
    const address = typeof value === "string" ? value.trim() : "";
    if (!address || !ethers.isAddress(address) || address.toLowerCase() === ethers.ZeroAddress.toLowerCase()) {
      throw new Error(`Missing or invalid environment variable: ${labels[index]}`);
    }
    return ethers.getAddress(address);
  });
  if (new Set(recipients.map((address) => address.toLowerCase())).size !== recipients.length) {
    throw new Error("Allocation recipient addresses must be distinct");
  }
  return recipients;
}
