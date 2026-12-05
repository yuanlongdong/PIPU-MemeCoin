import "dotenv/config";
import { network } from "hardhat";
import { parseDecimalUnits, parseGasReserveBnb, parseSlippageBps } from "./mainnet-validation.js";

const MAINNET_CONFIRMATION = "CREATE PIPU/BNB POOL ON BSC MAINNET";
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const FACTORY_ADDRESS = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const WBNB_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

const ERC20_ABI = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)"
];
const ROUTER_ABI = [
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
  "function addLiquidityETH(address,uint256,uint256,uint256,address,uint256) payable returns (uint256,uint256,uint256)"
];
const FACTORY_ABI = ["function getPair(address,address) view returns (address)"];
const PAIR_ABI = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function balanceOf(address) view returns (uint256)"
];

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

async function main() {
  const executeLiquidity = process.env.PIPU_MAINNET_LIQUIDITY_EXECUTE === "true";
  if (executeLiquidity && process.env.CONFIRM_MAINNET_POOL_CREATION !== MAINNET_CONFIRMATION) {
    throw new Error(`Mainnet liquidity execution blocked. Set CONFIRM_MAINNET_POOL_CREATION exactly to "${MAINNET_CONFIRMATION}" only after reviewing every transaction parameter.`);
  }

  const { ethers, networkName } = await network.create();
  const chain = await ethers.provider.getNetwork();
  if (chain.chainId !== 56n) {
    throw new Error(`Refusing to run outside BNB Smart Chain mainnet (chainId 56). Actual chainId: ${chain.chainId}`);
  }

  const keyInput = process.env.PIPU_MAINNET_LIQUIDITY_PRIVATE_KEY?.trim();
  let signer;
  let signerAddressFromKey;
  if (keyInput) {
    const rawKey = /^[0-9a-fA-F]{64}$/.test(keyInput)
      ? `0x${keyInput}`
      : keyInput.replace(/^0X/, "0x");
    if (!/^0x[0-9a-fA-F]{64}$/.test(rawKey)) {
      throw new Error("PIPU_MAINNET_LIQUIDITY_PRIVATE_KEY must be a 32-byte hex private key.");
    }
    signer = new ethers.Wallet(rawKey, ethers.provider);
    signerAddressFromKey = await signer.getAddress();
  }
  if (executeLiquidity && !signer) {
    throw new Error("Live liquidity execution requires PIPU_MAINNET_LIQUIDITY_PRIVATE_KEY.");
  }
  const configuredLiquidityAddress = process.env.PIPU_MAINNET_LIQUIDITY_ADDRESS?.trim();
  const signerAddress = configuredLiquidityAddress
    ? ethers.getAddress(configuredLiquidityAddress)
    : signerAddressFromKey;
  if (!signerAddress) {
    throw new Error("Read-only preflight requires PIPU_MAINNET_LIQUIDITY_ADDRESS; no private key is needed.");
  }
  if (signerAddressFromKey && ethers.getAddress(signerAddressFromKey) !== signerAddress) {
    throw new Error("PIPU_MAINNET_LIQUIDITY_ADDRESS must match the PIPU_MAINNET_LIQUIDITY_PRIVATE_KEY signer.");
  }

  const tokenAddressRaw = required("PIPU_MAINNET_TOKEN_ADDRESS");
  if (!ethers.isAddress(tokenAddressRaw) || tokenAddressRaw.toLowerCase() === ethers.ZeroAddress.toLowerCase()) {
    throw new Error("PIPU_MAINNET_TOKEN_ADDRESS must be a valid nonzero contract address.");
  }
  const tokenAddress = ethers.getAddress(tokenAddressRaw);

  const lpRecipientRaw = process.env.PIPU_MAINNET_LP_RECIPIENT?.trim() || signerAddress;
  if (!ethers.isAddress(lpRecipientRaw) || lpRecipientRaw.toLowerCase() === ethers.ZeroAddress.toLowerCase()) {
    throw new Error("PIPU_MAINNET_LP_RECIPIENT must be a valid nonzero address.");
  }
  const lpRecipient = ethers.getAddress(lpRecipientRaw);

  const pipuAmountText = required("PIPU_MAINNET_LIQUIDITY_AMOUNT");
  const bnbAmountText = required("BNB_MAINNET_LIQUIDITY_AMOUNT");
  const pipuAmount = parseDecimalUnits(pipuAmountText, 18, "PIPU_MAINNET_LIQUIDITY_AMOUNT");
  const bnbAmount = parseDecimalUnits(bnbAmountText, 18, "BNB_MAINNET_LIQUIDITY_AMOUNT");
  const slippageBps = parseSlippageBps(process.env.MAINNET_LIQUIDITY_SLIPPAGE_BPS);

  const [tokenCode, routerCode, factoryCode, wbnbCode] = await Promise.all([
    ethers.provider.getCode(tokenAddress),
    ethers.provider.getCode(ROUTER_ADDRESS),
    ethers.provider.getCode(FACTORY_ADDRESS),
    ethers.provider.getCode(WBNB_ADDRESS)
  ]);
  if ([tokenCode, routerCode, factoryCode, wbnbCode].some((code) => code === "0x")) {
    throw new Error("One or more configured token/PancakeSwap V2 addresses have no contract code on BNB Smart Chain mainnet.");
  }

  const token = new ethers.Contract(tokenAddress, ERC20_ABI, ethers.provider);
  const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, ethers.provider);
  const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, ethers.provider);

  const [symbol, decimals, totalSupply, routerFactory, routerWbnb, pairAddress, tokenBalance, nativeBalance] =
    await Promise.all([
      token.symbol(), token.decimals(), token.totalSupply(), router.factory(), router.WETH(),
      factory.getPair(tokenAddress, WBNB_ADDRESS), token.balanceOf(signerAddress),
      ethers.provider.getBalance(signerAddress)
    ]);

  if (symbol !== "PIPU" || decimals !== 18n || totalSupply !== ethers.parseEther("24000000")) {
    throw new Error("Token identity/supply check failed. Expected PIPU with 18 decimals and 24,000,000 fixed supply.");
  }
  if (ethers.getAddress(routerFactory) !== ethers.getAddress(FACTORY_ADDRESS)) {
    throw new Error("Router factory() does not match the configured PancakeSwap V2 factory.");
  }
  if (ethers.getAddress(routerWbnb) !== ethers.getAddress(WBNB_ADDRESS)) {
    throw new Error("Router WETH() does not match the configured BNB mainnet WBNB.");
  }
  if (tokenBalance < pipuAmount) {
    throw new Error(`Insufficient PIPU. Liquidity signer has ${ethers.formatEther(tokenBalance)}, requested ${pipuAmountText}.`);
  }
  // Keep a configurable native-token reserve for approval and liquidity transactions.
  // This is a user-selected safety floor, not a live gas-cost estimate.
  const gasReserveText = process.env.PIPU_MAINNET_GAS_RESERVE_BNB?.trim() || "0.0125";
  const gasReserve = parseGasReserveBnb(gasReserveText);
  if (nativeBalance < bnbAmount + gasReserve) {
    throw new Error(`Insufficient BNB. Signer has ${ethers.formatEther(nativeBalance)}; needs contribution plus ${gasReserveText} BNB configured gas reserve.`);
  }

  // Match PancakeSwap V2 Router02's _addLiquidity amount-selection logic.
  // Slippage minima must be calculated from the amounts the router is expected to use,
  // not from both full desired amounts, otherwise a valid reserve-ratio adjustment reverts.
  let expectedPipu = pipuAmount;
  let expectedBnb = bnbAmount;
  let reservePipu = 0n;
  let reserveWbnb = 0n;
  let poolState = "NEW_OR_EMPTY_POOL";

  if (pairAddress !== ethers.ZeroAddress) {
    const pair = new ethers.Contract(pairAddress, PAIR_ABI, ethers.provider);
    const [reserves, token0, token1] = await Promise.all([pair.getReserves(), pair.token0(), pair.token1()]);
    const token0Address = ethers.getAddress(token0);
    const token1Address = ethers.getAddress(token1);
    if (!([token0Address, token1Address].includes(tokenAddress) && [token0Address, token1Address].includes(WBNB_ADDRESS))) {
      throw new Error("Existing pair token identities do not match PIPU/WBNB.");
    }
    const pipuIsToken0 = token0Address === tokenAddress;
    reservePipu = pipuIsToken0 ? reserves[0] : reserves[1];
    reserveWbnb = pipuIsToken0 ? reserves[1] : reserves[0];

    if ((reservePipu === 0n) !== (reserveWbnb === 0n)) {
      throw new Error("Existing PIPU/WBNB pair has one-sided reserves. Refusing to add liquidity to an abnormal pool state.");
    }
    if (reservePipu > 0n && reserveWbnb > 0n) {
      poolState = "EXISTING_LIQUID_POOL";
      const bnbOptimal = pipuAmount * reserveWbnb / reservePipu;
      if (bnbOptimal <= bnbAmount) {
        expectedPipu = pipuAmount;
        expectedBnb = bnbOptimal;
      } else {
        expectedPipu = bnbAmount * reservePipu / reserveWbnb;
        expectedBnb = bnbAmount;
      }
      if (expectedPipu === 0n || expectedBnb === 0n) {
        throw new Error("The requested contribution is too small for the existing pool ratio.");
      }
    }
  }

  const minPipu = expectedPipu * BigInt(10000 - slippageBps) / 10000n;
  const minBnb = expectedBnb * BigInt(10000 - slippageBps) / 10000n;
  if (minPipu === 0n || minBnb === 0n) {
    throw new Error("Slippage settings produce a zero minimum contribution; increase amounts or reduce slippage.");
  }

  const pipuPerBnb = pipuAmount * 10n ** 18n / bnbAmount;
  const feeData = await ethers.provider.getFeeData();
  const gasPrice = feeData.maxFeePerGas ?? feeData.gasPrice;
  if (gasPrice === null) throw new Error("Unable to read a usable BNB mainnet gas price.");
  const allowanceBefore = await token.allowance(signerAddress, ROUTER_ADDRESS);
  let approvalGas = 0n;
  let addLiquidityGas = null;
  if (allowanceBefore < pipuAmount) {
    if (signer) {
      approvalGas = await token.connect(signer).approve.estimateGas(ROUTER_ADDRESS, pipuAmount);
    } else {
      // ERC-20 approve gas is estimated with a read-only eth_estimateGas call.
      approvalGas = await token.approve.estimateGas(ROUTER_ADDRESS, pipuAmount, { from: signerAddress });
    }
  }
  const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
  if (allowanceBefore >= pipuAmount) {
    try {
      addLiquidityGas = await router.addLiquidityETH.estimateGas(
        tokenAddress, pipuAmount, minPipu, minBnb, lpRecipient, deadline,
        { value: bnbAmount, from: signerAddress }
      );
    } catch {
      addLiquidityGas = null;
    }
  }
  const estimatedApprovalCost = approvalGas * gasPrice;
  const estimatedAddLiquidityCost = addLiquidityGas === null ? null : addLiquidityGas * gasPrice;
  const knownGasCost = estimatedApprovalCost + (estimatedAddLiquidityCost ?? 0n);
  const gasBufferCost = knownGasCost * 120n / 100n;
  const requiredNativeBalance = bnbAmount + gasReserve + gasBufferCost;
  const hasGasEstimate = addLiquidityGas !== null;
  console.log("Network:", networkName, "Chain ID:", chain.chainId.toString());
  console.log("PIPU token:", tokenAddress);
  console.log("Liquidity signer:", signerAddress);
  console.log("LP recipient:", lpRecipient);
  console.log("Requested PIPU:", pipuAmountText);
  console.log("Requested BNB:", bnbAmountText);
  console.log("Requested ratio:", ethers.formatUnits(pipuPerBnb, 18), "PIPU per BNB");
  console.log("Pool state:", poolState);
  if (poolState === "EXISTING_LIQUID_POOL") {
    console.log("Existing pool reserves:", ethers.formatEther(reservePipu), "PIPU /", ethers.formatEther(reserveWbnb), "WBNB");
  } else {
    console.log("These amounts will establish the initial pool price.");
  }
  console.log("Expected router contribution:", ethers.formatEther(expectedPipu), "PIPU /", ethers.formatEther(expectedBnb), "BNB");
  console.log("Minimum accepted contribution:", ethers.formatEther(minPipu), "PIPU /", ethers.formatEther(minBnb), "BNB");
  console.log("PancakeSwap V2 router:", ROUTER_ADDRESS);
  console.log("Factory:", FACTORY_ADDRESS);
  console.log("WBNB:", WBNB_ADDRESS);
  console.log("Existing pair:", pairAddress);
  console.log("Slippage protection:", slippageBps, "bps");
  console.log("Wallet native balance:", ethers.formatEther(nativeBalance), "BNB");
  console.log("Configured post-contribution gas reserve:", ethers.formatEther(gasReserve), "BNB");
  console.log("Estimated approval gas:", approvalGas.toString(), "cost:", ethers.formatEther(estimatedApprovalCost), "BNB");
  console.log("Estimated add-liquidity gas:", addLiquidityGas === null ? "UNAVAILABLE (current allowance/state does not permit a reliable estimate)" : addLiquidityGas.toString());
  if (estimatedAddLiquidityCost !== null) console.log("Estimated add-liquidity cost:", ethers.formatEther(estimatedAddLiquidityCost), "BNB");
  console.log("Known estimated gas cost with 20% buffer:", ethers.formatEther(gasBufferCost), "BNB");
  console.log("Required balance for contribution + reserve + known gas buffer:", ethers.formatEther(requiredNativeBalance), "BNB");
  if (nativeBalance < requiredNativeBalance) {
    console.log("Funding status: INSUFFICIENT for requested contribution, reserve, and known gas estimates.");
  } else if (!hasGasEstimate) {
    console.log("Funding status: INCOMPLETE — add-liquidity gas could not be estimated; do not execute.");
  } else {
    console.log("Funding status: SUFFICIENT for the current estimates and configured reserve.");
  }
  console.log("Execution mode:", executeLiquidity ? "LIVE TRANSACTIONS ENABLED" : "READ-ONLY PREFLIGHT");
  if (!executeLiquidity) {
    console.log("READ_ONLY_PREFLIGHT_OK — no approval or liquidity transaction was sent.");
    console.log("A missing add-liquidity gas estimate is a hard stop for execution.");
    console.log("To execute later, explicitly set PIPU_MAINNET_LIQUIDITY_EXECUTE=true and the exact confirmation phrase.");
    return;
  }
  if (!hasGasEstimate || nativeBalance < requiredNativeBalance) {
    throw new Error("Live liquidity execution blocked: gas estimate is incomplete or wallet balance does not cover contribution, reserve, and estimated gas with a 20% buffer.");
  }

  // Record the recipient's LP balance before the transaction so the result reports
  // LP minted by this add-liquidity operation, not unrelated historical holdings.
  let lpBalanceBefore = 0n;
  if (pairAddress !== ethers.ZeroAddress) {
    const existingPair = new ethers.Contract(pairAddress, PAIR_ABI, ethers.provider);
    lpBalanceBefore = await existingPair.balanceOf(lpRecipient);
  }

  // Restore the pre-existing allowance after a successful add-liquidity transaction.
  // This prevents a reserve-ratio adjustment from leaving newly granted excess approval behind.
  const tokenWithSigner = token.connect(signer);
  const routerWithSigner = router.connect(signer);
  if (allowanceBefore < pipuAmount) {
    const approveTx = await tokenWithSigner.approve(ROUTER_ADDRESS, pipuAmount);
    console.log("Approval tx:", approveTx.hash);
    await approveTx.wait();
  }

  const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
  const tx = await routerWithSigner.addLiquidityETH(
    tokenAddress, pipuAmount, minPipu, minBnb, lpRecipient, deadline, { value: bnbAmount }
  );
  console.log("Add-liquidity tx:", tx.hash);
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error("Liquidity transaction failed.");

  const allowanceAfter = await token.allowance(signerAddress, ROUTER_ADDRESS);
  if (allowanceAfter !== allowanceBefore) {
    try {
      const restoreAllowanceTx = await tokenWithSigner.approve(ROUTER_ADDRESS, allowanceBefore);
      console.log("Restoring prior router allowance:", restoreAllowanceTx.hash);
      await restoreAllowanceTx.wait();
      console.log("Router allowance restored to its pre-transaction value.");
    } catch (allowanceError) {
      // Liquidity is already on-chain. Report cleanup failure without misreporting
      // the successful liquidity transaction as failed or encouraging a blind retry.
      console.warn("WARNING: Liquidity succeeded, but router allowance restoration failed. Check allowance on-chain before taking further action.");
      console.warn(allowanceError);
    }
  }

  let finalPairAddress = await factory.getPair(tokenAddress, WBNB_ADDRESS);
  if (finalPairAddress === ethers.ZeroAddress) {
    const factoryInterface = new ethers.Interface([
      "event PairCreated(address indexed token0,address indexed token1,address pair,uint256)"
    ]);
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== FACTORY_ADDRESS.toLowerCase()) continue;
      try {
        const parsed = factoryInterface.parseLog(log);
        if (parsed?.name === "PairCreated") {
          const a = ethers.getAddress(parsed.args.token0);
          const b = ethers.getAddress(parsed.args.token1);
          if ([a, b].includes(tokenAddress) && [a, b].includes(WBNB_ADDRESS)) {
            finalPairAddress = ethers.getAddress(parsed.args.pair);
            break;
          }
        }
      } catch {
        // Ignore unrelated factory logs.
      }
    }
  }
  if (finalPairAddress === ethers.ZeroAddress) {
    throw new Error("Liquidity transaction mined, but pair lookup and PairCreated event recovery both failed. Verify the transaction before retrying.");
  }

  const pair = new ethers.Contract(finalPairAddress, PAIR_ABI, ethers.provider);
  const [reserves, token0, token1, lpBalance] = await Promise.all([
    pair.getReserves(), pair.token0(), pair.token1(), pair.balanceOf(lpRecipient)
  ]);
  const token0Address = ethers.getAddress(token0);
  const token1Address = ethers.getAddress(token1);
  if (!([token0Address, token1Address].includes(tokenAddress) && [token0Address, token1Address].includes(WBNB_ADDRESS))) {
    throw new Error("Post-transaction pair identity verification failed.");
  }
  const pipuIsToken0 = token0Address === tokenAddress;
  const finalReservePipu = pipuIsToken0 ? reserves[0] : reserves[1];
  const finalReserveWbnb = pipuIsToken0 ? reserves[1] : reserves[0];

  console.log("LIQUIDITY_ADDED");
  console.log("Pair address:", finalPairAddress);
  console.log("Pair explorer:", `https://bscscan.com/address/${finalPairAddress}`);
  console.log("Transaction:", `https://bscscan.com/tx/${tx.hash}`);
  console.log("Reserves:", ethers.formatEther(finalReservePipu), "PIPU /", ethers.formatEther(finalReserveWbnb), "WBNB");
  if (lpBalance < lpBalanceBefore) {
    throw new Error("Post-transaction LP balance is lower than the recorded pre-transaction balance.");
  }
  const lpMinted = lpBalance - lpBalanceBefore;
  if (lpMinted === 0n) {
    throw new Error("Liquidity transaction succeeded but no LP token balance increase was detected. Verify the transaction and LP recipient before retrying.");
  }
  console.log("LP minted by this transaction:", ethers.formatEther(lpMinted));
  console.log("LP recipient total balance:", ethers.formatEther(lpBalance));
  console.log("LP recipient:", lpRecipient);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
