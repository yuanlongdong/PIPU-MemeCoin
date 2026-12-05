import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.5/+esm";

const CHAIN_ID = 97;
const CHAIN_HEX = "0x61";
const TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const ROUTER = "0x9Ac64Cc6e4415144C455BD8E4837Fea55603e5c3";
const WBNB = "0xae13d989daC2f0dEbFf460aC112a837c89baa7cd";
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
