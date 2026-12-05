import { ethers } from "ethers";

const RPC = process.env.BSC_MAINNET_RPC_URL || "https://bsc-dataseed.bnbchain.org";
const PAIR = "0xbc6ed2258a0a62c10fc4702f8ffb1bc4b8338569";
const EXPECTED_TOKEN = "0x4772e5da6ff024841104eddd89a36a89b20fc18c";
const ROUTER = "0x10ed43c718714eb63d5aa57b78b54704e256024e";
const FACTORY = "0xca143ce32fe78f1f7019d7d551a6402fc5350c73";
const WBNB = "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c";
const EXPECTED_SUPPLY = 24000000n * 10n ** 18n;

const pairAbi = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)"
];
const tokenAbi = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)"
];
const routerAbi = [
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
  "function getAmountsOut(uint256,address[]) view returns (uint256[])"
];
const factoryAbi = ["function getPair(address,address) view returns (address)"];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC, 56, { batchMaxCount: 1 });
  const network = await provider.getNetwork();
  if (network.chainId !== 56n) throw new Error("RPC is not BNB Chain mainnet");

  const pair = new ethers.Contract(PAIR, pairAbi, provider);
  const [token0, token1, reserves] = await Promise.all([
    pair.token0(), pair.token1(), pair.getReserves()
  ]);
  const assets = [token0.toLowerCase(), token1.toLowerCase()];
  if (assets.filter(x => x === WBNB).length !== 1) {
    throw new Error("Configured pair does not contain exactly one canonical WBNB");
  }
  const tokenAddress = assets.find(x => x !== WBNB);
  if (!tokenAddress) throw new Error("PIPU token address could not be resolved");

  if (tokenAddress !== EXPECTED_TOKEN) throw new Error("Pair token address does not match official PIPU mainnet contract: " + tokenAddress);
  const token = new ethers.Contract(tokenAddress, tokenAbi, provider);
  const router = new ethers.Contract(ROUTER, routerAbi, provider);
  const factory = new ethers.Contract(FACTORY, factoryAbi, provider);
  const [symbol, decimals, supply, routerFactory, routerWbnb, factoryPair] = await Promise.all([
    token.symbol(), token.decimals(), token.totalSupply(),
    router.factory(), router.WETH(), factory.getPair(tokenAddress, WBNB)
  ]);
  if (symbol !== "PIPU") throw new Error("Resolved token symbol is not PIPU: " + symbol);
  if (Number(decimals) !== 18) throw new Error("PIPU decimals mismatch: " + decimals);
  if (supply !== EXPECTED_SUPPLY) throw new Error("PIPU fixed supply mismatch: " + supply);
  if (routerFactory.toLowerCase() !== FACTORY) throw new Error("PancakeSwap router factory mismatch");
  if (routerWbnb.toLowerCase() !== WBNB) throw new Error("PancakeSwap router WBNB mismatch");
  if (factoryPair.toLowerCase() !== PAIR) throw new Error("Factory does not map PIPU/WBNB to configured pair");

  const quoteRouter = new ethers.Contract(ROUTER, routerAbi, provider);
  const [buyQuote, sellQuote] = await Promise.all([
    quoteRouter.getAmountsOut(ethers.parseEther("0.00001"), [WBNB, tokenAddress]),
    quoteRouter.getAmountsOut(ethers.parseEther("1"), [tokenAddress, WBNB])
  ]);
  if (buyQuote[1] === 0n || sellQuote[1] === 0n) throw new Error("PancakeSwap returned an empty quote for the PIPU route");

  const reserve0 = BigInt(reserves[0]), reserve1 = BigInt(reserves[1]);
  const reservePipu = assets[0] === tokenAddress ? reserve0 : reserve1;
  const reserveWbnb = assets[0] === WBNB ? reserve0 : reserve1;
  if (reservePipu === 0n || reserveWbnb === 0n) throw new Error("PIPU/WBNB pair has an empty reserve");

  console.log("PASS: live BNB Chain mainnet PIPU pair verified");
  console.log("PIPU token:", ethers.getAddress(tokenAddress));
  console.log("Pair:", ethers.getAddress(PAIR));
  console.log("PIPU reserve:", ethers.formatUnits(reservePipu, 18));
  console.log("WBNB reserve:", ethers.formatUnits(reserveWbnb, 18));
  console.log("Small buy quote (0.00001 BNB):", ethers.formatUnits(buyQuote[1], 18), "PIPU");
  console.log("Small sell quote (1 PIPU):", ethers.formatUnits(sellQuote[1], 18), "BNB");
  console.log("PancakeSwap V2 router, factory, WBNB and both trade routes verified.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
