const { ethers } = require("hardhat");
require("dotenv").config();

async function main() {
  const keys = [
    "LIQUIDITY_RECIPIENT", "COMMUNITY_RECIPIENT", "ECOSYSTEM_RECIPIENT",
    "TREASURY_RECIPIENT", "MARKETING_RECIPIENT"
  ];
  const recipients = keys.map((key) => {
    const value = process.env[key];
    if (!value || !ethers.isAddress(value) || value === ethers.ZeroAddress) {
      throw new Error(`Missing or invalid environment variable: ${key}`);
    }
    return value;
  });

  if (new Set(recipients.map((a) => a.toLowerCase())).size !== recipients.length) {
    throw new Error("Allocation recipient addresses must be distinct");
  }

  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 97n) {
    throw new Error(`Refusing deployment: expected BSC testnet chainId 97, got ${network.chainId}`);
  }

  const Factory = await ethers.getContractFactory("PIPU");
  const token = await Factory.deploy(...recipients);
  await token.waitForDeployment();

  const address = await token.getAddress();
  const supply = await token.totalSupply();
  if (supply !== ethers.parseEther("24000000")) {
    throw new Error("Post-deployment supply verification failed");
  }

  const expectedAllocations = [
    "10800000", "6000000", "3600000", "2400000", "1200000"
  ];
  for (let i = 0; i < recipients.length; i++) {
    const actual = await token.balanceOf(recipients[i]);
    const expected = ethers.parseEther(expectedAllocations[i]);
    if (actual !== expected) {
      throw new Error(`Allocation verification failed for recipient ${i + 1}`);
    }
  }

  console.log("PIPU deployed to:", address);
  console.log("Chain ID:", network.chainId.toString());
  console.log("Total supply:", ethers.formatEther(supply));
  console.log("Allocation recipients:", recipients);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
