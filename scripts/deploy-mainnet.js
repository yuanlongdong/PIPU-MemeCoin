import "dotenv/config";
import { network } from "hardhat";

const MAINNET_CONFIRMATION = "I_UNDERSTAND_MAINNET_DEPLOYMENT_IS_IRREVERSIBLE";

async function main() {
  if (process.env.CONFIRM_MAINNET_DEPLOYMENT !== MAINNET_CONFIRMATION) {
    throw new Error(
      "Mainnet deployment blocked. Set CONFIRM_MAINNET_DEPLOYMENT to the exact documented confirmation only after all readiness checks are complete."
    );
  }

  const keys = [
    "LIQUIDITY_RECIPIENT",
    "COMMUNITY_RECIPIENT",
    "ECOSYSTEM_RECIPIENT",
    "TREASURY_RECIPIENT",
    "MARKETING_RECIPIENT"
  ];
  const { ethers, networkName } = await network.create();

  const currentNetwork = await ethers.provider.getNetwork();
  if (currentNetwork.chainId !== 56n) {
    throw new Error(
      `Refusing deployment: expected BNB Smart Chain mainnet chainId 56, got ${currentNetwork.chainId}`
    );
  }

  const recipients = keys.map((key) => {
    const value = process.env[key]?.trim();
    if (!value || !ethers.isAddress(value) || value.toLowerCase() === ethers.ZeroAddress.toLowerCase()) {
      throw new Error(`Missing or invalid environment variable: ${key}`);
    }
    return ethers.getAddress(value);
  });

  if (new Set(recipients.map((address) => address.toLowerCase())).size !== recipients.length) {
    throw new Error("Allocation recipient addresses must be distinct");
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
    "10800000",
    "6000000",
    "3600000",
    "2400000",
    "1200000"
  ];
  for (let i = 0; i < recipients.length; i++) {
    const actual = await token.balanceOf(recipients[i]);
    const expected = ethers.parseEther(expectedAllocations[i]);
    if (actual !== expected) {
      throw new Error(`Allocation verification failed for recipient ${i + 1}`);
    }
  }

  console.log("PIPU deployed to:", address);
  console.log("Network:", networkName);
  console.log("Chain ID:", currentNetwork.chainId.toString());
  console.log("Total supply:", ethers.formatEther(supply));
  console.log("Allocation recipients:", recipients);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
