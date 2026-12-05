import "dotenv/config";
import { network } from "hardhat";

const TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const FACTORY = "0xb7926c0430afb07aa7defde6da862ae0bde767bc";
const PAIR_CREATED_TOPIC = "0x0d3648bd0f6ba80134a33ba9275ac585d9d315f0ad8355cddefde31afa28d0e9";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function symbol() view returns (string)"
];
const FACTORY_ABI = ["function getPair(address,address) view returns (address)"];
const PAIR_ABI = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)",
  "function balanceOf(address) view returns (uint256)"
];

async function main() {
  const hash = process.env.LIQUIDITY_TX_HASH?.trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash || "")) {
    throw new Error("LIQUIDITY_TX_HASH must be a 32-byte transaction hash.");
  }
  const { ethers, networkName } = await network.create();
  const chain = await ethers.provider.getNetwork();
  if (chain.chainId !== 97n) throw new Error(`Refusing non-testnet chain: ${chain.chainId}`);

  const [tx, receipt] = await Promise.all([
    ethers.provider.getTransaction(hash),
    ethers.provider.getTransactionReceipt(hash)
  ]);
  if (!tx || !receipt) throw new Error("Transaction or receipt is not available from the configured RPC.");
  console.log("Network:", networkName, "Chain ID:", chain.chainId.toString());
  console.log("Transaction:", hash);
  console.log("Status:", receipt.status === 1 ? "SUCCESS" : "FAILED");
  console.log("Block:", receipt.blockNumber);
  console.log("From:", tx.from);
  console.log("To:", tx.to);
  console.log("Native value:", ethers.formatEther(tx.value), "tBNB");
  console.log("Receipt log count:", receipt.logs.length);
  if (receipt.status !== 1) throw new Error("The transaction receipt indicates failure.");

  const factory = new ethers.Contract(FACTORY, FACTORY_ABI, ethers.provider);
  const token = new ethers.Contract(TOKEN, ERC20_ABI, ethers.provider);
  const pairFromFactory = await factory.getPair(TOKEN, "0xae13d989dac2f0debff460ac112a837c89baa7cd");
  const createdPairs = [];
  const tokenTransfers = [];

  for (const log of receipt.logs) {
    if (log.topics[0] === PAIR_CREATED_TOPIC && log.address.toLowerCase() === FACTORY.toLowerCase()) {
      const token0 = ethers.getAddress("0x" + log.topics[1].slice(-40));
      const token1 = ethers.getAddress("0x" + log.topics[2].slice(-40));
      const decoded = ethers.AbiCoder.defaultAbiCoder().decode(["address", "uint256"], log.data);
      createdPairs.push({ token0, token1, pair: ethers.getAddress(decoded[0]) });
    }
    if (log.address.toLowerCase() === TOKEN.toLowerCase() && log.topics[0] === TRANSFER_TOPIC) {
      tokenTransfers.push({
        from: ethers.getAddress("0x" + log.topics[1].slice(-40)),
        to: ethers.getAddress("0x" + log.topics[2].slice(-40)),
        amount: ethers.formatEther(BigInt(log.data))
      });
    }
  }

  console.log("Factory getPair:", pairFromFactory);
  console.log("PairCreated events:", JSON.stringify(createdPairs));
  console.log("PIPU Transfer events:", JSON.stringify(tokenTransfers));
  console.log("Signer PIPU balance now:", ethers.formatEther(await token.balanceOf(tx.from)));

  let pairAddress = pairFromFactory;
  if (pairAddress === ethers.ZeroAddress && createdPairs.length) {
    pairAddress = createdPairs.find((p) =>
      [p.token0.toLowerCase(), p.token1.toLowerCase()].includes(TOKEN.toLowerCase())
    )?.pair || ethers.ZeroAddress;
  }
  if (pairAddress !== ethers.ZeroAddress) {
    const pair = new ethers.Contract(pairAddress, PAIR_ABI, ethers.provider);
    const [code, token0, reserves, lpBalance] = await Promise.all([
      ethers.provider.getCode(pairAddress), pair.token0(), pair.getReserves(), pair.balanceOf(tx.from)
    ]);
    const pipuIs0 = ethers.getAddress(token0) === ethers.getAddress(TOKEN);
    console.log("Pair address:", pairAddress);
    console.log("Pair code exists:", code !== "0x");
    console.log("PIPU reserve:", ethers.formatEther(pipuIs0 ? reserves[0] : reserves[1]));
    console.log("WBNB reserve:", ethers.formatEther(pipuIs0 ? reserves[1] : reserves[0]));
    console.log("LP balance held by transaction sender:", ethers.formatEther(lpBalance));
  } else {
    console.log("PAIR_NOT_CONFIRMED: no pair address found in factory lookup or PairCreated receipt event.");
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
