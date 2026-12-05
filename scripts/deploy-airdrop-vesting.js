import "dotenv/config";
import { network } from "hardhat";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

async function main() {
  const tokenAddressInput = required("PIPU_TOKEN_ADDRESS");
  const merkleRoot = required("AIRDROP_MERKLE_ROOT");
  const campaignId = required("AIRDROP_CAMPAIGN_ID");
  const totalAllocationInput = required("AIRDROP_TOTAL_ALLOCATION");
  const recoveryWalletInput = required("AIRDROP_RECOVERY_WALLET");

  const { ethers, networkName } = await network.create();
  const chain = await ethers.provider.getNetwork();
  if (chain.chainId !== 97n) {
    throw new Error(`Refusing deployment: expected BSC testnet chainId 97, got ${chain.chainId}`);
  }

  if (!ethers.isAddress(tokenAddressInput) || ethers.getAddress(tokenAddressInput) === ethers.ZeroAddress) {
    throw new Error("PIPU_TOKEN_ADDRESS is invalid");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(merkleRoot) || BigInt(merkleRoot) === 0n) {
    throw new Error("AIRDROP_MERKLE_ROOT must be a non-zero bytes32 value");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(campaignId) || BigInt(campaignId) === 0n) {
    throw new Error("AIRDROP_CAMPAIGN_ID must be a non-zero bytes32 value");
  }
  if (!ethers.isAddress(recoveryWalletInput) ||
      ethers.getAddress(recoveryWalletInput) === ethers.ZeroAddress) {
    throw new Error("AIRDROP_RECOVERY_WALLET is invalid");
  }
  if (!/^(0|[1-9][0-9]*)(\.[0-9]{1,18})?$/.test(totalAllocationInput)) {
    throw new Error("AIRDROP_TOTAL_ALLOCATION must be a positive PIPU amount with at most 18 decimals");
  }

  const tokenAddress = ethers.getAddress(tokenAddressInput);
  const recoveryWallet = ethers.getAddress(recoveryWalletInput);
  const totalAllocation = ethers.parseUnits(totalAllocationInput, 18);
  if (totalAllocation === 0n) throw new Error("AIRDROP_TOTAL_ALLOCATION must be greater than zero");
  const tokenCode = await ethers.provider.getCode(tokenAddress);
  if (tokenCode === "0x") throw new Error("No contract code found at PIPU_TOKEN_ADDRESS");

  const token = new ethers.Contract(
    tokenAddress,
    ["function symbol() view returns (string)", "function totalSupply() view returns (uint256)"],
    ethers.provider
  );
  const [symbol, supply] = await Promise.all([token.symbol(), token.totalSupply()]);
  if (symbol !== "PIPU") throw new Error(`Unexpected token symbol: ${symbol}`);
  if (supply !== ethers.parseEther("24000000")) {
    throw new Error("PIPU total supply does not match the expected 24,000,000 tokens");
  }
  if (totalAllocation > supply) {
    throw new Error("AIRDROP_TOTAL_ALLOCATION exceeds the PIPU total supply");
  }

  const Factory = await ethers.getContractFactory("PIPUAirdropVesting");
  const vesting = await Factory.deploy(
    tokenAddress,
    merkleRoot,
    campaignId,
    totalAllocation,
    recoveryWallet
  );
  const deploymentReceipt = await vesting.deploymentTransaction().wait();
  const vestingAddress = await vesting.getAddress();

  const [storedToken, storedRoot, storedCampaign, storedAllocation, storedRecovery, deadline] =
    await Promise.all([
      vesting.token(),
      vesting.merkleRoot(),
      vesting.campaignId(),
      vesting.totalAllocation(),
      vesting.recoveryWallet(),
      vesting.claimDeadline()
    ]);

  if (
    storedToken.toLowerCase() !== tokenAddress.toLowerCase() ||
    storedRoot.toLowerCase() !== merkleRoot.toLowerCase() ||
    storedCampaign.toLowerCase() !== campaignId.toLowerCase() ||
    storedAllocation !== totalAllocation ||
    storedRecovery.toLowerCase() !== recoveryWallet.toLowerCase()
  ) {
    throw new Error("Post-deployment immutable configuration verification failed");
  }

  console.log("PIPU airdrop vesting deployed successfully.");
  console.log("Network:", networkName);
  console.log("Chain ID:", chain.chainId.toString());
  console.log("PIPU token:", tokenAddress);
  console.log("Vesting contract:", vestingAddress);
  console.log("Deployment transaction:", deploymentReceipt.hash);
  console.log("Merkle root:", merkleRoot);
  console.log("Campaign ID:", campaignId);
  console.log("Total allocation:", ethers.formatUnits(totalAllocation, 18), "PIPU");
  console.log("Recovery wallet:", recoveryWallet);
  console.log("Claim deadline:", deadline.toString());
  console.log("IMPORTANT: Contract is not funded by this script. Transfer the exact total allocation before opening claims.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
