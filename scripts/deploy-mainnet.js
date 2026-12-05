import "dotenv/config";
import { network } from "hardhat";
import { parseGasReserveBnb, validateDistinctRecipients } from "./mainnet-validation.js";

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

  const recipients = validateDistinctRecipients(
    ethers,
    keys.map((key) => process.env[key]),
    keys
  );

  const [deployer] = await ethers.getSigners();
  if (executeDeployment && !deployer) throw new Error("Live deployment requires DEPLOYER_PRIVATE_KEY.");
  const signerAddress = deployer ? await deployer.getAddress() : undefined;
  const configuredAddress = process.env.PIPU_MAINNET_DEPLOYER_ADDRESS?.trim();
  const normalizedConfiguredAddress = configuredAddress ? ethers.getAddress(configuredAddress) : undefined;
  if (executeDeployment && normalizedConfiguredAddress && normalizedConfiguredAddress !== ethers.getAddress(signerAddress)) {
    throw new Error("PIPU_MAINNET_DEPLOYER_ADDRESS must match the DEPLOYER_PRIVATE_KEY signer.");
  }
  const deployerAddress = executeDeployment
    ? signerAddress
    : normalizedConfiguredAddress ?? signerAddress;
  if (!deployerAddress) {
    throw new Error("Read-only preflight requires PIPU_MAINNET_DEPLOYER_ADDRESS; no private key is needed.");
  }
  const deployerBalance = await ethers.provider.getBalance(deployerAddress);

  const Factory = executeDeployment
    ? await ethers.getContractFactory("PIPU", deployer)
    : await ethers.getContractFactory("PIPU");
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
  const gasReserveText = process.env.PIPU_MAINNET_GAS_RESERVE_BNB?.trim() || "0.0125";
  const gasReserve = parseGasReserveBnb(gasReserveText);
  const requiredBalance = estimatedDeploymentCost * 120n / 100n + gasReserve;

  console.log("Network:", networkName);
  console.log("Chain ID:", currentNetwork.chainId.toString());
  console.log("Deployment signer:", deployerAddress);
  console.log("Signer BNB balance:", ethers.formatEther(deployerBalance));
  console.log("Estimated deployment gas:", estimatedGas.toString());
  console.log("Estimated deployment cost:", ethers.formatEther(estimatedDeploymentCost), "BNB");
  console.log("Minimum BNB to retain after deployment:", ethers.formatEther(gasReserve), "BNB");
  console.log("Required balance (deployment gas + 20% buffer + retained reserve):", ethers.formatEther(requiredBalance), "BNB");
  const hasSufficientBalance = deployerBalance >= requiredBalance;
  if (!hasSufficientBalance) {
    const shortfall = requiredBalance - deployerBalance;
    console.log("Preflight funding status: INSUFFICIENT BNB");
    console.log("Additional BNB required including buffer and retained reserve:", ethers.formatEther(shortfall));
    if (executeDeployment) {
      throw new Error("Live deployment blocked: signer must cover estimated deployment gas, a 20% buffer, and the configured retained BNB reserve.");
    }
  } else {
    console.log("Preflight funding status: SUFFICIENT BNB");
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
