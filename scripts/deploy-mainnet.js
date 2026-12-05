import "dotenv/config";
import { network } from "hardhat";

const MAINNET_CONFIRMATION = "I_UNDERSTAND_MAINNET_DEPLOYMENT_IS_IRREVERSIBLE";

async function main() {
  const executeDeployment = process.env.PIPU_MAINNET_DEPLOY_EXECUTE === "true";
  if (executeDeployment && process.env.CONFIRM_MAINNET_DEPLOYMENT !== MAINNET_CONFIRMATION) {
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

  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployment signer is configured.");
  const deployerAddress = await deployer.getAddress();
  const deployerBalance = await ethers.provider.getBalance(deployerAddress);

  const Factory = await ethers.getContractFactory("PIPU", deployer);
  const deploymentRequest = await Factory.getDeployTransaction(...recipients);
  const estimatedGas = await ethers.provider.estimateGas({
    ...deploymentRequest,
    from: deployerAddress
  });
  const feeData = await ethers.provider.getFeeData();
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (gasPrice === null) {
    throw new Error("Unable to read a usable gas price from the configured BNB mainnet RPC.");
  }
  const estimatedDeploymentCost = estimatedGas * gasPrice;
  const requiredBalance = estimatedDeploymentCost * 120n / 100n;

  console.log("Network:", networkName);
  console.log("Chain ID:", currentNetwork.chainId.toString());
  console.log("Deployment signer:", deployerAddress);
  console.log("Signer BNB balance:", ethers.formatEther(deployerBalance));
  console.log("Estimated deployment gas:", estimatedGas.toString());
  console.log("Estimated deployment cost:", ethers.formatEther(estimatedDeploymentCost), "BNB");
  console.log("Required balance with 20% gas buffer:", ethers.formatEther(requiredBalance), "BNB");
  if (deployerBalance < requiredBalance) {
    throw new Error("Deployment signer does not have enough BNB for the estimated deployment cost plus a 20% buffer.");
  }

  console.log("Fixed supply:", "24000000 PIPU");
  console.log("Allocation recipients:", recipients);
  console.log("Execution mode:", executeDeployment ? "LIVE DEPLOYMENT ENABLED" : "READ-ONLY PREFLIGHT");
  if (!executeDeployment) {
    console.log("READ_ONLY_PREFLIGHT_OK — no deployment transaction was sent.");
    console.log("To deploy later, explicitly set PIPU_MAINNET_DEPLOY_EXECUTE=true and the exact confirmation phrase.");
    return;
  }

  const token = await Factory.deploy(...recipients);
  await token.waitForDeployment();

  const address = await token.getAddress();
  const deploymentTx = token.deploymentTransaction();
  const receipt = deploymentTx ? await deploymentTx.wait() : null;

  // Print recovery identifiers before post-deployment checks. If an RPC read or
  // an allocation assertion fails, the deployed contract can still be located.
  console.log("PIPU deployed to:", address);
  console.log("Deployment transaction:", deploymentTx?.hash ?? "unavailable");
  console.log("Deployment block:", receipt?.blockNumber ?? "unavailable");

  const supply = await token.totalSupply();
  if (supply !== ethers.parseEther("24000000")) {
    throw new Error(`Post-deployment supply verification failed for ${address}`);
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
      throw new Error(`Allocation verification failed for recipient ${i + 1} at deployed contract ${address}`);
    }
  }

  console.log("Network:", networkName);
  console.log("Chain ID:", currentNetwork.chainId.toString());
  console.log("Total supply:", ethers.formatEther(supply));
  console.log("Allocation recipients:", recipients);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
