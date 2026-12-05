import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.5/+esm";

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
let chartLoading = false;
let chartRefreshQueued = false;
let lastScannedBlock = PAIR_CREATED_BLOCK - 1;
const cachedTrades = [];
const seenLogIds = new Set();
const blockTimes = new Map();
let volumeSeries;
if (chartNode) {
  try {
    if (!window.klinecharts || typeof window.klinecharts.init !== "function") {
      throw new Error("KLineChart CDN did not load (window.klinecharts.init is missing)");
    }
    // KLineChart 9.x expects layout to be an array of pane definitions.
    // Keep initialization minimal here; create the VOL pane through createIndicator below.
    chart = window.klinecharts.init(chartNode, {
      locale: "en-US",
      timezone: "Asia/Taipei",
      styles: "dark"
    });
    if (!chart || typeof chart.applyNewData !== "function") {
      throw new Error("KLineChart API mismatch: applyNewData is unavailable");
    }
    chart.setStyles({
      grid: {
        horizontal: { color: "#35204c" },
        vertical: { color: "#35204c" }
      },
      candle: {
        bar: {
          upColor: "#36c98a", downColor: "#ef647c", noChangeColor: "#a98cbd",
          upBorderColor: "#36c98a", downBorderColor: "#ef647c", noChangeBorderColor: "#a98cbd",
          upWickColor: "#36c98a", downWickColor: "#ef647c", noChangeWickColor: "#a98cbd"
        }
      },
      xAxis: {
        axisLine: { color: "#57317b" },
        tickText: { color: "#cbb5df" },
        tickLine: { color: "#57317b" }
      },
      yAxis: {
        axisLine: { color: "#57317b" },
        tickText: { color: "#cbb5df" },
        tickLine: { color: "#57317b" }
      },
      separator: { color: "#57317b" },
      crosshair: {
        horizontal: { line: { color: "#8866a8" }, text: { backgroundColor: "#6b2bb2" } },
        vertical: { line: { color: "#8866a8" }, text: { backgroundColor: "#6b2bb2" } }
      }
    });
    chart.setPriceVolumePrecision(10, 2);
    chart.createIndicator("VOL", false, { height: 72 });
    if (window.ResizeObserver) {
      new ResizeObserver(() => chart.resize()).observe(chartNode);
    }
    document.querySelectorAll("[data-period]").forEach(button => button.addEventListener("click", () => {
      chartPeriod = Number(button.dataset.period);
      document.querySelectorAll("[data-period]").forEach(item => item.classList.toggle("active", item === button));
      loadCandles(true);
    }));
    chartNote.textContent = "Chart library ready. Connecting to BNB Smart Chain Testnet…";
  } catch (error) {
    chart = null;
    chartNote.textContent = "Chart initialization failed: " + (error?.message || String(error));
  }
}
async function loadCandles(force = false) {
  if (!chart) return;
  // Never drop a refresh requested after a confirmed swap or timeframe change.
  if (chartLoading) {
    chartRefreshQueued = true;
    return;
  }
  chartLoading = true;
  try {
    chartNote.textContent = "Connecting to BNB Smart Chain Testnet RPC…";
    const network = await readProvider.getNetwork();
    if (Number(network.chainId) !== CHAIN_ID) throw new Error("RPC returned chain ID " + network.chainId + ", expected 97");
    const latestBlock = await readProvider.getBlockNumber();
    // Re-scan a small overlap to tolerate RPC indexing delays; log IDs prevent duplicates.
    let from = Math.max(PAIR_CREATED_BLOCK, lastScannedBlock - 12);
    let scannedThrough = lastScannedBlock;
    while (from <= latestBlock) {
      let chunkSize = 1500;
      let to;
      let logs;
      // Some public RPC nodes impose getLogs range limits. Adaptively shrink the range.
      while (true) {
        to = Math.min(from + chunkSize - 1, latestBlock);
        chartNote.textContent = "Reading on-chain swaps · blocks " + from.toLocaleString() + "–" + to.toLocaleString() + "…";
        try {
          logs = await readProvider.getLogs({
            address: PAIR,
            topics: [swapTopic],
            fromBlock: from,
            toBlock: to
          });
          break;
        } catch (rpcError) {
          if (chunkSize <= 100) throw rpcError;
          chunkSize = Math.max(100, Math.floor(chunkSize / 2));
        }
      }

      for (const log of logs) {
        const logId = log.transactionHash + ":" + (log.index ?? 0);
        if (seenLogIds.has(logId)) continue;
        seenLogIds.add(logId);
        const parsed = pairInterface.parseLog(log);
        const a0In = parsed.args.amount0In;
        const a1In = parsed.args.amount1In;
        const a0Out = parsed.args.amount0Out;
        const a1Out = parsed.args.amount1Out;
        let pipuAmount, bnbAmount, side;
        // Pair token0 is PIPU and token1 is WBNB.
        if (a0In > 0n && a1Out > 0n) {
          pipuAmount = Number(ethers.formatUnits(a0In, 18));
          bnbAmount = Number(ethers.formatUnits(a1Out, 18));
          side = "sell";
        } else if (a1In > 0n && a0Out > 0n) {
          pipuAmount = Number(ethers.formatUnits(a0Out, 18));
          bnbAmount = Number(ethers.formatUnits(a1In, 18));
          side = "buy";
        } else continue;
        if (!Number.isFinite(pipuAmount) || !Number.isFinite(bnbAmount) || pipuAmount <= 0 || bnbAmount <= 0) continue;
        cachedTrades.push({
          blockNumber: log.blockNumber,
          logIndex: log.index ?? 0,
          price: bnbAmount / pipuAmount,
          pipuVolume: pipuAmount,
          side,
          txHash: log.transactionHash
        });
      }
      scannedThrough = to;
      lastScannedBlock = to;
      from = to + 1;
    }

    chartNote.textContent = "Read complete. Found " + cachedTrades.length + " swap event(s). Building candles…";
    cachedTrades.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
    const uniqueBlocks = [...new Set(cachedTrades.map(trade => trade.blockNumber))];
    await Promise.all(uniqueBlocks.map(async blockNumber => {
      if (!blockTimes.has(blockNumber)) {
        blockTimes.set(blockNumber, readProvider.getBlock(blockNumber).then(block => {
          if (!block) throw new Error("Missing block timestamp for block " + blockNumber);
          return Number(block.timestamp);
        }));
      }
    }));

    const candles = new Map();
    for (const trade of cachedTrades) {
      const timestamp = await blockTimes.get(trade.blockNumber);
      const bucket = Math.floor(timestamp / chartPeriod) * chartPeriod;
      const current = candles.get(bucket);
      if (!current) {
        candles.set(bucket, {
          time: bucket, open: trade.price, high: trade.price,
          low: trade.price, close: trade.price, volume: trade.pipuVolume
        });
      } else {
        current.high = Math.max(current.high, trade.price);
        current.low = Math.min(current.low, trade.price);
        current.close = trade.price;
        current.volume += trade.pipuVolume;
      }
    }

    const data = [...candles.values()].sort((a, b) => a.time - b.time);
    // KLineChart handles candlesticks, volume bars, scaling, crosshair and touch gestures.
    // Its v9 data contract uses millisecond timestamps.
    if (!data.length) chart.applyNewData([]);
    else chart.applyNewData(data.map(candle => ({
      timestamp: candle.time * 1000,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      volume: candle.volume
    })));
    chart.scrollToRealTime();

    if (data.length) {
      const last = data[data.length - 1];
      chartPrice.textContent = last.close.toFixed(10) + " tBNB / PIPU";
      chartNote.textContent = cachedTrades.length + " real on-chain swap(s) · " + data.length +
        " candle(s) · volume shown in PIPU. Scanned through block " +
        Math.max(scannedThrough, lastScannedBlock).toLocaleString() + ".";
      if (!chartLoaded) chart.scrollToRealTime();
    } else {
      chartPrice.textContent = "No trades yet";
      chartNote.textContent = "No Swap events found for this pool through block " +
        lastScannedBlock.toLocaleString() + ". A candle is created only after a confirmed buy or sell.";
    }
    chartLoaded = true;
  } catch (error) {
    chartNote.textContent = "Chart data error: " + (error?.shortMessage || error?.message || "RPC error") +
      ". Scanned through block " + lastScannedBlock.toLocaleString() + ".";
  } finally {
    chartLoading = false;
    // If a swap finished while a poll was running, immediately run one more scan.
    if (chartRefreshQueued) {
      chartRefreshQueued = false;
      setTimeout(() => loadCandles(true), 0);
    }
  }
}
if (chart) {
  loadCandles();
  setInterval(() => loadCandles(), 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) loadCandles(true);
  });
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
    status("Swap confirmed! Updating the on-chain price chart…", "success");
    await loadCandles(true);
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
