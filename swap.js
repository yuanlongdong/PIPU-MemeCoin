import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.5/+esm";
import { createChart } from "https://cdn.jsdelivr.net/npm/lightweight-charts@4.2.2/+esm";

const CHAIN_ID = 97;
const CHAIN_HEX = "0x61";
const TOKEN = "0x9953a02560669c2f057f74d9885e14bd4ca46485";
const ROUTER = "0x9ac64cc6e4415144c455bd8e4837fea55603e5c3";
const WBNB = "0xae13d989dac2f0debff460ac112a837c89baa7cd";
const RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const routerAbi = [
  "function getAmountsOut(uint256 amountIn,address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256 amountOutMin,address[] path,address to,uint256 deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256 amountIn,uint256 amountOutMin,address[] path,address to,uint256 deadline)",
];
const tokenAbi = [
  "function approve(address spender,uint256 amount) returns (bool)",
  "function allowance(address owner,address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
];

const $ = (id) => document.getElementById(id);
const connectButton = $("connect");
const tradeButton = $("trade");
const amountInput = $("amount");
const slippageInput = $("slippage");
const quoteOutput = $("quote-output");
const quoteHint = $("quote-hint");
const statusBox = $("status");
const walletLabel = $("wallet");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
let mode = "buy";
let injectedProvider;
let signer;
let account = "";
let quoteTimer;
const readProvider = new ethers.JsonRpcProvider(RPC);
const readRouter = new ethers.Contract(ROUTER, routerAbi, readProvider);

const PAIR = "0x2172c2ac80ece694f684cbdfa679c74b82307e36";
const PAIR_CREATED_BLOCK = 146607077;
const pairInterface = new ethers.Interface([
  "event Swap(address indexed sender,uint amount0In,uint amount1In,uint amount0Out,uint amount1Out,address indexed to)"
]);
const swapTopic = pairInterface.getEvent("Swap").topicHash;
const chartNode = $("pipu-chart");
const chartNote = $("chart-note");
const chartPrice = $("chart-price");
let chartPeriod = 300;
let chart;
let candleSeries;
let chartLoaded = false;
if (chartNode) {
  chart = createChart(chartNode, {
    width: chartNode.clientWidth || 320,
    height: chartNode.clientHeight || 280,
    layout: { background: { color: "#1b0b34" }, textColor: "#cbb5df" },
    grid: { vertLines: { color: "#35204c" }, horzLines: { color: "#35204c" } },
    rightPriceScale: { borderColor: "#57317b" },
    timeScale: { borderColor: "#57317b", timeVisible: true, secondsVisible: false },
    crosshair: { mode: 0 }
  });
  candleSeries = chart.addCandlestickSeries({
    upColor: "#36c98a", downColor: "#ef647c",
    borderUpColor: "#36c98a", borderDownColor: "#ef647c",
    wickUpColor: "#36c98a", wickDownColor: "#ef647c",
    priceFormat: { type: "price", precision: 10, minMove: 0.0000000001 }
  });
  new ResizeObserver(() => chart.applyOptions({ width: chartNode.clientWidth })).observe(chartNode);
  document.querySelectorAll("[data-period]").forEach(button => button.addEventListener("click", () => {
    chartPeriod = Number(button.dataset.period);
    document.querySelectorAll("[data-period]").forEach(item => item.classList.toggle("active", item === button));
    loadCandles();
  }));
}
async function loadCandles() {
  if (!chart || !candleSeries) return;
  try {
    chartNote.textContent = "Reading real swap events from BNB testnet…";
    const logs = await readProvider.getLogs({
      address: PAIR, topics: [swapTopic],
      fromBlock: PAIR_CREATED_BLOCK, toBlock: "latest"
    });
    const blockTimes = new Map();
    const trades = [];
    for (const log of logs) {
      const parsed = pairInterface.parseLog(log);
      const a0In = parsed.args.amount0In;
      const a1In = parsed.args.amount1In;
      const a0Out = parsed.args.amount0Out;
      const a1Out = parsed.args.amount1Out;
      let pipuAmount, bnbAmount;
      if (a0In > 0n && a1Out > 0n) {
        pipuAmount = Number(ethers.formatUnits(a0In, 18));
        bnbAmount = Number(ethers.formatUnits(a1Out, 18));
      } else if (a1In > 0n && a0Out > 0n) {
        pipuAmount = Number(ethers.formatUnits(a0Out, 18));
        bnbAmount = Number(ethers.formatUnits(a1In, 18));
      } else continue;
      if (!pipuAmount || !bnbAmount) continue;
      if (!blockTimes.has(log.blockNumber)) {
        blockTimes.set(log.blockNumber, readProvider.getBlock(log.blockNumber).then(block => Number(block.timestamp)));
      }
      trades.push({ log, price: bnbAmount / pipuAmount, volume: bnbAmount });
    }
    const candles = new Map();
    for (const trade of trades) {
      const timestamp = await blockTimes.get(trade.log.blockNumber);
      const bucket = Math.floor(timestamp / chartPeriod) * chartPeriod;
      const current = candles.get(bucket);
      if (!current) candles.set(bucket, { time: bucket, open: trade.price, high: trade.price, low: trade.price, close: trade.price });
      else {
        current.high = Math.max(current.high, trade.price);
        current.low = Math.min(current.low, trade.price);
        current.close = trade.price;
      }
    }
    const data = [...candles.values()].sort((a, b) => a.time - b.time);
    candleSeries.setData(data);
    if (data.length) {
      const last = data[data.length - 1];
      chartPrice.textContent = last.close.toFixed(10) + " tBNB / PIPU";
      chartNote.textContent = logs.length + " on-chain swap event(s) · " + data.length + " candle(s). No-trade intervals are left blank.";
      if (!chartLoaded) chart.timeScale().fitContent();
    } else {
      chartPrice.textContent = "No trades yet";
      chartNote.textContent = "Pool exists, but no swaps have been recorded yet. Candles will form after the first buy or sell.";
    }
    chartLoaded = true;
  } catch (error) {
    chartNote.textContent = "Could not load chart data: " + (error?.shortMessage || error?.message || "RPC error");
  }
}
if (chart) {
  loadCandles();
  setInterval(loadCandles, 20000);
}

function status(message, kind = "") {
  statusBox.textContent = message;
  statusBox.dataset.kind = kind;
}
function pathForTrade() {
  return mode === "buy" ? [WBNB, TOKEN] : [TOKEN, WBNB];
}
function parseAmount() {
  const value = amountInput.value.trim();
  if (!value || !/^(?:\d+\.?\d*|\.\d+)$/.test(value)) throw new Error("Enter a valid amount.");
  return ethers.parseUnits(value, 18);
}
function format(value) {
  return Number(ethers.formatUnits(value, 18)).toLocaleString(undefined, { maximumFractionDigits: 6 });
}
function slippageBps() {
  const value = Number(slippageInput.value);
  if (!Number.isFinite(value) || value < 0.1 || value > 20) throw new Error("Slippage must be between 0.1% and 20%.");
  return BigInt(Math.round(value * 100));
}
async function refreshQuote() {
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(async () => {
    try {
      const amount = parseAmount();
      const amounts = await readRouter.getAmountsOut(amount, pathForTrade());
      quoteOutput.textContent = format(amounts[1]) + (mode === "buy" ? " PIPU" : " tBNB");
      quoteHint.textContent = "Estimated output · actual execution may differ";
      tradeButton.disabled = !account;
    } catch (error) {
      quoteOutput.textContent = "—";
      quoteHint.textContent = error?.shortMessage || error?.reason || "Enter an amount to get a quote.";
      tradeButton.disabled = true;
    }
  }, 350);
}
async function ensureTestnet() {
  const chain = await injectedProvider.request({ method: "eth_chainId" });
  if (chain === CHAIN_HEX) return;
  try {
    await injectedProvider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
  } catch (error) {
    if (error.code !== 4902) throw error;
    await injectedProvider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: CHAIN_HEX,
        chainName: "BNB Smart Chain Testnet",
        nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
        rpcUrls: [RPC],
        blockExplorerUrls: ["https://testnet.bscscan.com"]
      }]
    });
  }
}
async function connectWallet() {
  if (!window.ethereum) {
    status("No wallet detected. Open this page in MetaMask's browser, or install a compatible wallet.", "error");
    return;
  }
  try {
    injectedProvider = window.ethereum;
    await injectedProvider.request({ method: "eth_requestAccounts" });
    await ensureTestnet();
    const browserProvider = new ethers.BrowserProvider(injectedProvider);
    signer = await browserProvider.getSigner();
    account = await signer.getAddress();
    walletLabel.textContent = account.slice(0, 6) + "…" + account.slice(-4);
    connectButton.textContent = "Wallet Connected";
    tradeButton.disabled = false;
    status("Connected to BNB Smart Chain Testnet.", "success");
    await refreshQuote();
  } catch (error) {
    status(error?.shortMessage || error?.message || "Wallet connection failed.", "error");
  }
}
async function executeTrade() {
  if (!signer || !account) return status("Connect your wallet first.", "error");
  tradeButton.disabled = true;
  try {
    await ensureTestnet();
    const amountIn = parseAmount();
    const tolerance = slippageBps();
    const amounts = await readRouter.getAmountsOut(amountIn, pathForTrade());
    const minOut = amounts[1] * (10000n - tolerance) / 10000n;
    if (minOut <= 0n) throw new Error("Quoted output is too small.");
    const router = new ethers.Contract(ROUTER, routerAbi, signer);
    let tx;
    const deadline = Math.floor(Date.now() / 1000) + 20 * 60;
    if (mode === "buy") {
      tx = await router.swapExactETHForTokensSupportingFeeOnTransferTokens(
        minOut, pathForTrade(), account, deadline, { value: amountIn }
      );
    } else {
      const token = new ethers.Contract(TOKEN, tokenAbi, signer);
      const allowance = await token.allowance(account, ROUTER);
      if (allowance < amountIn) {
        status("Please confirm PIPU approval in your wallet…");
        const approval = await token.approve(ROUTER, amountIn);
        status("Waiting for approval confirmation…");
        await approval.wait();
      }
      status("Please confirm the swap in your wallet…");
      tx = await router.swapExactTokensForETHSupportingFeeOnTransferTokens(
        amountIn, minOut, pathForTrade(), account, deadline
      );
    }
    status("Transaction submitted: " + tx.hash, "pending");
    await tx.wait();
    status("Swap confirmed! View transaction on BscScan.", "success");
    const link = document.createElement("a");
    link.href = "https://testnet.bscscan.com/tx/" + tx.hash;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "View transaction ↗";
    statusBox.append(" ", link);
    amountInput.value = "";
    await refreshQuote();
  } catch (error) {
    status(error?.shortMessage || error?.reason || error?.message || "Swap failed.", "error");
  } finally {
    tradeButton.disabled = !account;
  }
}
modeButtons.forEach(button => button.addEventListener("click", () => {
  mode = button.dataset.mode;
  $("input-ticker").textContent = mode === "buy" ? "tBNB" : "PIPU";
  modeButtons.forEach(item => item.classList.toggle("active", item === button));
  $("amount-label").textContent = mode === "buy" ? "You pay (tBNB)" : "You sell (PIPU)";
  $("quote-label").textContent = mode === "buy" ? "You receive" : "You receive";
  tradeButton.textContent = mode === "buy" ? "Buy PIPU" : "Sell PIPU";
  amountInput.value = "";
  quoteOutput.textContent = "—";
  quoteHint.textContent = "Enter an amount to get a quote.";
  refreshQuote();
}));
amountInput.addEventListener("input", refreshQuote);
slippageInput.addEventListener("change", refreshQuote);
connectButton.addEventListener("click", connectWallet);
tradeButton.addEventListener("click", executeTrade);
if (window.ethereum) {
  window.ethereum.on?.("accountsChanged", () => location.reload());
  window.ethereum.on?.("chainChanged", () => location.reload());
}
refreshQuote();
