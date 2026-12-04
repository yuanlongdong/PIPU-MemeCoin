import "dotenv/config";
import { readFile } from "node:fs/promises";
import { network } from "hardhat";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function sortedPairHash(a, b, ethers) {
  const [left, right] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  return ethers.keccak256(ethers.concat([left, right]));
}

async function main() {
  const inputPath = required("AIRDROP_INPUT");
  const chainId = BigInt(required("AIRDROP_CHAIN_ID"));
  const tokenAddressInput = required("AIRDROP_TOKEN_ADDRESS");
  const campaignId = required("AIRDROP_CAMPAIGN_ID");

  const { ethers } = await network.create();
  if (!ethers.isAddress(tokenAddressInput)) throw new Error("Invalid AIRDROP_TOKEN_ADDRESS");
  if (!/^0x[0-9a-fA-F]{64}$/.test(campaignId) || BigInt(campaignId) === 0n) {
    throw new Error("AIRDROP_CAMPAIGN_ID must be a non-zero bytes32 value");
  }

  const tokenAddress = ethers.getAddress(tokenAddressInput);
  const raw = JSON.parse(await readFile(inputPath, "utf8"));
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error("AIRDROP_INPUT must contain a non-empty JSON array");
  }

  const abi = ethers.AbiCoder.defaultAbiCoder();
  const seen = new Set();
  const entries = raw.map((item) => {
    if (!item || !ethers.isAddress(item.address)) {
      throw new Error("Every recipient must contain a valid address");
    }
    const account = ethers.getAddress(item.address);
    const key = account.toLowerCase();
    if (seen.has(key)) throw new Error(`Duplicate recipient: ${account}`);
    seen.add(key);

    if (typeof item.amount !== "string" && typeof item.amount !== "number") {
      throw new Error(`Invalid PIPU amount for ${account}`);
    }
    const amount = ethers.parseUnits(String(item.amount), 18);
    if (amount <= 0n) throw new Error(`Amount must be positive for ${account}`);

    const encoded = abi.encode(
      ["uint256", "address", "bytes32", "address", "uint256"],
      [chainId, tokenAddress, campaignId, account, amount]
    );
    return {
      account,
      amount,
      leaf: ethers.keccak256(encoded)
    };
  });

  entries.sort((a, b) => a.leaf.toLowerCase().localeCompare(b.leaf.toLowerCase()));

  const levels = [entries.map((entry) => entry.leaf)];
  while (levels.at(-1).length > 1) {
    const current = levels.at(-1);
    const next = [];
    for (let i = 0; i < current.length; i += 2) {
      next.push(
        i + 1 < current.length
          ? sortedPairHash(current[i], current[i + 1], ethers)
          : current[i]
      );
    }
    levels.push(next);
  }

  const recipients = entries.map((entry, originalIndex) => {
    let index = originalIndex;
    const proof = [];
    for (let levelIndex = 0; levelIndex < levels.length - 1; levelIndex++) {
      const level = levels[levelIndex];
      const siblingIndex = index ^ 1;
      if (siblingIndex < level.length) proof.push(level[siblingIndex]);
      index = Math.floor(index / 2);
    }
    return {
      address: entry.account,
      amount: ethers.formatUnits(entry.amount, 18),
      amountWei: entry.amount.toString(),
      leaf: entry.leaf,
      proof
    };
  });

  const totalAllocation = entries.reduce((sum, entry) => sum + entry.amount, 0n);
  console.log(JSON.stringify({
    chainId: chainId.toString(),
    tokenAddress,
    campaignId,
    merkleRoot: levels.at(-1)[0],
    recipientCount: recipients.length,
    totalAllocation: ethers.formatUnits(totalAllocation, 18),
    totalAllocationWei: totalAllocation.toString(),
    recipients
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
