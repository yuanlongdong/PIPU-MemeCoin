import "dotenv/config";
import { network } from "hardhat";

const TOKEN_ADDRESS = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const ROUTER_ADDRESS = "0x9Ac64Cc6e4415144C455BD8E4837Fea55603e5c3";
const FACTORY_ADDRESS = "0xb7926c0430afb07aa7defde6da862ae0bde767bc";
// Lowercase form avoids ethers checksum rejection; getAddress() normalizes it at runtime.
const WBNB_ADDRESS = "0xae13d989dac2f0debff460ac112a837c89baa7cd";

const ERC20_ABI = [
  "function name() view returns (string)",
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
  if (process.env.CONFIRM_POOL_CREATION !== "CREATE PIPU/TBNB POOL ON BSC TESTNET") {
    throw new Error('Set CONFIRM_POOL_CREATION exactly to "CREATE PIPU/TBNB POOL ON BSC TESTNET" to proceed.');
  }

  const { ethers, networkName } = await network.create();
  const chain = await ethers.provider.getNetwork();
  if (chain.chainId !== 97n) {
    throw new Error(`Refusing to run outside BSC testnet (chainId 97). Actual chainId: ${chain.chainId}`);
  }

  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("No signer configured. Set DEPLOYER_PRIVATE_KEY in the GitHub secret/environment.");
  const signerAddress = await signer.getAddress();
  const lpRecipientRaw = process.env.LP_RECIPIENT?.trim() || signerAddress;
  if (!ethers.isAddress(lpRecipientRaw)) throw new Error("LP_RECIPIENT is not a valid address.");
  const lpRecipient = ethers.getAddress(lpRecipientRaw);
  if (lpRecipient === ethers.ZeroAddress) throw new Error("LP_RECIPIENT cannot be the zero address.");

  const pipuAmountText = required("PIPU_LIQUIDITY_AMOUNT");
  const tbnbAmountText = required("TBNB_LIQUIDITY_AMOUNT");
  if (!/^\d+(\.\d{1,18})?$/.test(pipuAmountText) || !/^\d+(\.\d{1,18})?$/.test(tbnbAmountText)) {
    throw new Error("Liquidity amounts must be positive decimal numbers with at most 18 decimal places.");
  }

  const pipuAmount = ethers.parseUnits(pipuAmountText, 18);
  const tbnbAmount = ethers.parseEther(tbnbAmountText);
  if (pipuAmount <= 0n || tbnbAmount <= 0n) throw new Error("Both liquidity amounts must be greater than zero.");

  const slippageBps = Number(process.env.LIQUIDITY_SLIPPAGE_BPS || "50");
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 500) {
    throw new Error("LIQUIDITY_SLIPPAGE_BPS must be an integer from 0 to 500 (0%-5%).");
  }
  const minPipu = pipuAmount * BigInt(10000 - slippageBps) / 10000n;
  const minTbnb = tbnbAmount * BigInt(10000 - slippageBps) / 10000n;

  const [tokenCode, routerCode, factoryCode, wbnbCode] = await Promise.all([
    ethers.provider.getCode(TOKEN_ADDRESS),
    ethers.provider.getCode(ROUTER_ADDRESS),
    ethers.provider.getCode(FACTORY_ADDRESS),
    ethers.provider.getCode(WBNB_ADDRESS)
  ]);
  if ([tokenCode, routerCode, factoryCode, wbnbCode].some((code) => code === "0x")) {
    throw new Error("One or more configured PancakeSwap/token addresses have no contract code on this chain.");
  }

  const token = new ethers.Contract(TOKEN_ADDRESS, ERC20_ABI, signer);
  const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, signer);
  const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, ethers.provider);

  const [symbol, decimals, totalSupply, routerFactory, routerWbnb, pairAddress, tokenBalance, nativeBalance] =
    await Promise.all([
      token.symbol(), token.decimals(), token.totalSupply(), router.factory(), router.WETH(),
      factory.getPair(TOKEN_ADDRESS, WBNB_ADDRESS), token.balanceOf(signerAddress),
      ethers.provider.getBalance(signerAddress)
    ]);

  if (symbol !== "PIPU" || decimals !== 18n || totalSupply !== ethers.parseEther("24000000")) {
    throw new Error("The token contract identity/supply check failed.");
  }
  if (ethers.getAddress(routerFactory) !== ethers.getAddress(FACTORY_ADDRESS)) {
    throw new Error("Router factory() does not match the configured PancakeSwap V2 factory.");
  }
  if (ethers.getAddress(routerWbnb) !== ethers.getAddress(WBNB_ADDRESS)) {
    throw new Error("Router WETH() does not match the configured BSC testnet WBNB.");
  }
  if (tokenBalance < pipuAmount) {
    throw new Error(`Insufficient PIPU. Signer has ${ethers.formatEther(tokenBalance)}, requested ${pipuAmountText}.`);
  }
  const gasReserve = ethers.parseEther("0.005");
  if (nativeBalance < tbnbAmount + gasReserve) {
    throw new Error(`Insufficient tBNB. Signer has ${ethers.formatEther(nativeBalance)}; needs amount plus 0.005 tBNB gas reserve.`);
  }

  const pairExists = pairAddress !== ethers.ZeroAddress;
  if (pairExists) {
    const pair = new ethers.Contract(pairAddress, PAIR_ABI, ethers.provider);
    const [reserves, token0, token1] = await Promise.all([pair.getReserves(), pair.token0(), pair.token1()]);
    const pipuIsToken0 = ethers.getAddress(token0) === ethers.getAddress(TOKEN_ADDRESS);
    const reservePipu = pipuIsToken0 ? reserves[0] : reserves[1];
    const reserveWbnb = pipuIsToken0 ? reserves[1] : reserves[0];
    if (reservePipu > 0n && reserveWbnb > 0n) {
      console.log("Existing pool reserves:", ethers.formatEther(reservePipu), "PIPU /", ethers.formatEther(reserveWbnb), "WBNB");
      console.log("Requested ratio may be constrained by the existing pool; min-amount checks protect against excessive mismatch.");
    }
  } else {
    console.log("No PIPU/WBNB pair exists yet. The supplied amounts will establish the initial pool price.");
  }

  console.log("Network:", networkName, "Chain ID:", chain.chainId.toString());
  console.log("Signer:", signerAddress);
  console.log("LP recipient:", lpRecipient);
  console.log("PIPU amount:", pipuAmountText);
  console.log("tBNB amount:", tbnbAmountText);
  const pipuPerTbnb = pipuAmount * 10n ** 18n / tbnbAmount;
  console.log("Implied initial ratio:", ethers.formatUnits(pipuPerTbnb, 18), "PIPU per tBNB");
  console.log("Router:", ROUTER_ADDRESS);
  console.log("Factory:", FACTORY_ADDRESS);
  console.log("Existing pair:", pairAddress);
  console.log("Slippage protection:", slippageBps, "bps");
  console.log("Submitting approval and liquidity transactions...");

  const currentAllowance = await token.allowance(signerAddress, ROUTER_ADDRESS);
  if (currentAllowance < pipuAmount) {
    const approveTx = await token.approve(ROUTER_ADDRESS, pipuAmount);
    console.log("Approval tx:", approveTx.hash);
    await approveTx.wait();
  }

  const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
  const tx = await router.addLiquidityETH(
    TOKEN_ADDRESS, pipuAmount, minPipu, minTbnb, lpRecipient, deadline, { value: tbnbAmount }
  );
  console.log("Add-liquidity tx:", tx.hash);
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error("Add-liquidity transaction failed.");

  let finalPairAddress = await factory.getPair(TOKEN_ADDRESS, WBNB_ADDRESS);
  if (finalPairAddress === ethers.ZeroAddress) {
    // Some RPC backends briefly lag behind the transaction receipt. Recover the
    // pair address from the Factory PairCreated event in this transaction.
    const factoryInterface = new ethers.Interface([
      "event PairCreated(address indexed token0,address indexed token1,address pair,uint256)"
    ]);
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== FACTORY_ADDRESS.toLowerCase()) continue;
      try {
        const parsed = factoryInterface.parseLog(log);
        if (
          parsed?.name === "PairCreated" &&
          [parsed.args.token0, parsed.args.token1].some(
            (address) => ethers.getAddress(address) === ethers.getAddress(TOKEN_ADDRESS)
          ) &&
          [parsed.args.token0, parsed.args.token1].some(
            (address) => ethers.getAddress(address) === ethers.getAddress(WBNB_ADDRESS)
          )
        ) {
          finalPairAddress = ethers.getAddress(parsed.args.pair);
          break;
        }
      } catch {
        // Ignore unrelated factory logs.
      }
    }
  }
  if (finalPairAddress === ethers.ZeroAddress) {
    throw new Error("Liquidity transaction succeeded, but neither factory lookup nor PairCreated receipt event exposed the pair address. Verify the transaction before retrying.");
  }
  const pair = new ethers.Contract(finalPairAddress, PAIR_ABI, ethers.provider);
  const [reserves, token0, lpBalance] = await Promise.all([pair.getReserves(), pair.token0(), pair.balanceOf(lpRecipient)]);
  const pipuIsToken0 = ethers.getAddress(token0) === ethers.getAddress(TOKEN_ADDRESS);
  const reservePipu = pipuIsToken0 ? reserves[0] : reserves[1];
  const reserveWbnb = pipuIsToken0 ? reserves[1] : reserves[0];

  console.log("LIQUIDITY_ADDED");
  console.log("Pair address:", finalPairAddress);
  console.log("Pair explorer:", `https://testnet.bscscan.com/address/${finalPairAddress}`);
  console.log("Transaction:", `https://testnet.bscscan.com/tx/${tx.hash}`);
  console.log("Reserves:", ethers.formatEther(reservePipu), "PIPU /", ethers.formatEther(reserveWbnb), "WBNB");
  console.log("LP token balance:", ethers.formatEther(lpBalance));
  console.log("LP recipient:", lpRecipient);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
