import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.5/+esm";

const MAINNET_CHAIN_ID = 56n;
const MAINNET_CHAIN_HEX = "0x38";
const MAINNET_RPC = "https://bsc-dataseed.bnbchain.org";
const TESTNET_RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545"
];
const TESTNET_TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const ROUTER_ADDRESS = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const FACTORY_ADDRESS = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const WBNB_ADDRESS = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const GAS_RESERVE = ethers.parseEther("0.0125");
const PIPU_AMOUNT = ethers.parseEther("750");
const BNB_AMOUNT = ethers.parseEther("0.0015");
const SLIPPAGE_BPS = 50n;
const STORAGE_KEY = "pipu-mainnet-launch-v1";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
const EXPECTED = [
  { label: "流动性 · 45%", amount: ethers.parseEther("10800000") },
  { label: "社区 · 25%", amount: ethers.parseEther("6000000") },
  { label: "生态 · 15%", amount: ethers.parseEther("3600000") },
  { label: "国库 · 10%", amount: ethers.parseEther("2400000") },
  { label: "市场 · 5%", amount: ethers.parseEther("1200000") }
];
const TOKEN_ABI = [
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
const $ = (id) => document.getElementById(id);
let injected;
let provider;
let signer;
let account = "";
let recipients = [];
let artifact;

function setStatus(message, kind = "") {
  const node = $("status");
  node.textContent = message;
  node.dataset.kind = kind;
}
function setResult(id, message, kind = "") {
  const node = $(id);
  node.textContent = message;
  node.dataset.kind = kind;
}
function txLink(hash) {
  const link = document.createElement("a");
  link.href = "https://bscscan.com/tx/" + hash;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "查看 BscScan 交易 ↗";
  return link;
}
function addressLink(address) {
  const link = document.createElement("a");
  link.href = "https://bscscan.com/address/" + address;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = address;
  link.className = "link";
  return link;
}
function showStoredDeployment() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); }
  catch { saved = null; }
  if (!saved?.tokenAddress) return;
  $("deploy").disabled = true;
  $("liquidity").disabled = saved.status !== "confirmed" || Boolean(saved.liquidityTx && saved.liquidityStatus !== "failed");
  const node = $("deployment-result");
  node.replaceChildren(
    document.createTextNode(saved.status === "confirmed" ? "已确认的主网合约：" : "部署交易待核验，暂不允许重复部署："),
    addressLink(saved.tokenAddress)
  );
  if (saved.deployTx) node.append(document.createTextNode(" · "), txLink(saved.deployTx));
  if (saved.liquidityTx) node.append(document.createTextNode(" · 建池交易："), txLink(saved.liquidityTx));
}
async function recoverPendingLiquidity() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); }
  catch { return; }
  if (!saved?.liquidityTx || saved.liquidityStatus !== "pending") return;
  const receipt = await provider.getTransactionReceipt(saved.liquidityTx);
  if (!receipt) return;
  const next = { ...saved, liquidityStatus: receipt.status === 1 ? "confirmed" : "failed" };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  showStoredDeployment();
  if (receipt.status === 1) setResult("liquidity-result", "建池交易已确认：" + saved.liquidityTx, "success");
  else setResult("liquidity-result", "建池交易失败，可重新检查余额和授权后再试。", "error");
}
async function recoverPendingDeployment() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); }
  catch { return; }
  if (!saved?.tokenAddress || saved.status !== "pending" || !saved.deployTx || recipients.length !== 5) return;
  const receipt = await provider.getTransactionReceipt(saved.deployTx);
  if (!receipt) return;
  if (receipt.status !== 1) {
    localStorage.removeItem(STORAGE_KEY);
    $("deploy").disabled = false;
    setResult("deployment-result", "部署交易已明确失败（回执 status 0），可以重新核对参数后再次尝试。", "error");
    return;
  }
  const code = await provider.getCode(saved.tokenAddress);
  if (code === "0x") throw new Error("部署回执成功但合约代码暂不可读取，请稍后刷新核验");
  const token = new ethers.Contract(saved.tokenAddress, TOKEN_ABI, provider);
  const [symbol, decimals, supply] = await Promise.all([token.symbol(), token.decimals(), token.totalSupply()]);
  if (symbol !== "PIPU" || decimals !== 18n || supply !== ethers.parseEther("24000000")) {
    throw new Error("恢复核验失败：主网合约身份或供应量不匹配");
  }
  for (let i = 0; i < recipients.length; i++) {
    if (await token.balanceOf(recipients[i]) !== EXPECTED[i].amount) {
      throw new Error("恢复核验失败：分配余额不匹配");
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...saved, status: "confirmed" }));
  showStoredDeployment();
}
async function rpc(url, method, params) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  if (!response.ok) throw new Error("RPC HTTP " + response.status);
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || "RPC error");
  return data.result;
}
async function getTestnetDeploymentReceipt() {
  const metadataUrl = "https://sourcify.dev/server/v2/contract/97/" +
    TESTNET_TOKEN + "?fields=deployment";
  const response = await fetch(metadataUrl, { cache: "no-store" });
  if (!response.ok) throw new Error("Sourcify 部署信息查询失败（HTTP " + response.status + "）");
  const metadata = await response.json();
  if (String(metadata.chainId) !== "97" ||
      String(metadata.address || "").toLowerCase() !== TESTNET_TOKEN.toLowerCase()) {
    throw new Error("Sourcify 返回的测试网合约身份不匹配");
  }
  const txHash = metadata.deployment?.transactionHash;
  if (!txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    throw new Error("Sourcify 未提供有效的测试网部署交易哈希");
  }

  const errors = [];
  for (const url of TESTNET_RPCS) {
    try {
      const receipt = await rpc(url, "eth_getTransactionReceipt", [txHash]);
      if (!receipt) throw new Error("部署交易回执暂不可用");
      if (receipt.status !== "0x1") throw new Error("测试网部署交易未成功");
      if (String(receipt.contractAddress || "").toLowerCase() !== TESTNET_TOKEN.toLowerCase()) {
        throw new Error("部署交易回执中的合约地址不匹配");
      }
      return receipt;
    } catch (error) {
      errors.push(error?.message || String(error));
    }
  }
  throw new Error("无法读取测试网部署交易回执：" + errors.join("；"));
}

async function loadRecipients() {
  try {
    // Sourcify supplies the deployment transaction hash. Read that single receipt
    // instead of scanning historical state or issuing an unbounded eth_getLogs query.
    const receipt = await getTestnetDeploymentReceipt();
    const logs = receipt.logs.filter(log =>
      String(log.address).toLowerCase() === TESTNET_TOKEN.toLowerCase() &&
      log.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC &&
      log.topics?.[1]?.toLowerCase() === ZERO_TOPIC
    );
    const decoded = logs.map(log => ({
      address: ethers.getAddress("0x" + log.topics[2].slice(-40)),
      amount: BigInt(log.data)
    })).filter(item => item.amount > 0n);
    if (decoded.length !== 5) throw new Error("测试网部署回执中的初始铸币事件数量不是 5");
    decoded.sort((a, b) => a.amount > b.amount ? -1 : a.amount < b.amount ? 1 : 0);
    for (let i = 0; i < EXPECTED.length; i++) {
      if (decoded[i].amount !== EXPECTED[i].amount) throw new Error("测试网分配数量与当前合约不匹配");
    }
    if (new Set(decoded.map(item => item.address.toLowerCase())).size !== 5) {
      throw new Error("测试网分配地址存在重复");
    }
    recipients = decoded.map(item => item.address);
    const root = $("recipients");
    root.replaceChildren();
    recipients.forEach((address, index) => {
      const row = document.createElement("div");
      row.className = "recipient";
      const label = document.createElement("b");
      label.textContent = EXPECTED[index].label;
      const value = document.createElement("span");
      value.className = "address";
      value.textContent = address;
      row.append(label, value);
      root.append(row);
    });
    if (account) {
      $("deploy").disabled = Boolean(JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")?.tokenAddress);
      await recoverPendingDeployment();
    }
  } catch (error) {
    $("recipients").textContent = "无法自动读取测试网分配地址：" + (error?.message || String(error));
    setStatus("无法验证五个测试网分配地址，已阻止主网部署。", "error");
  }
}
async function ensureMainnet() {
  const chainId = await injected.request({ method: "eth_chainId" });
  if (chainId === MAINNET_CHAIN_HEX) return;
  try {
    await injected.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: MAINNET_CHAIN_HEX }]
    });
  } catch (error) {
    if (error.code !== 4902) throw error;
    await injected.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: MAINNET_CHAIN_HEX,
        chainName: "BNB Smart Chain",
        nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
        rpcUrls: [MAINNET_RPC],
        blockExplorerUrls: ["https://bscscan.com"]
      }]
    });
  }
  const current = await injected.request({ method: "eth_chainId" });
  if (current !== MAINNET_CHAIN_HEX) throw new Error("钱包未切换到 BNB Smart Chain 主网");
}
async function refreshWallet() {
  if (!injected || !account) return;
  await ensureMainnet();
  const balance = await provider.getBalance(account);
  $("bnb-balance").textContent = Number(ethers.formatEther(balance)).toFixed(6) + " BNB";
}
async function connectWallet() {
  if (!window.ethereum) {
    setStatus("未检测到钱包。请使用 MetaMask 内置浏览器打开此页面。", "error");
    return;
  }
  try {
    injected = window.ethereum;
    await injected.request({ method: "eth_requestAccounts" });
    await ensureMainnet();
    provider = new ethers.BrowserProvider(injected);
    signer = await provider.getSigner();
    account = ethers.getAddress(await signer.getAddress());
    $("wallet").textContent = "已连接：" + account;
    $("connect").textContent = "钱包已连接";
    await refreshWallet();
    if (recipients.length === 5) $("deploy").disabled = Boolean(JSON.parse(localStorage.getItem(STORAGE_KEY) || "null")?.tokenAddress);
    setStatus("已连接 BNB Smart Chain 主网。请核对下面五个分配地址。", "success");
    showStoredDeployment();
    await recoverPendingDeployment();
    await recoverPendingLiquidity();
  } catch (error) {
    setStatus(error?.shortMessage || error?.message || "钱包连接失败", "error");
  }
}
async function loadArtifact() {
  if (artifact) return artifact;
  const response = await fetch("./pipu-contract-artifact.json", { cache: "no-store" });
  if (!response.ok) throw new Error("主网合约编译产物尚未发布。请先部署包含该构建文件的官网版本。");
  artifact = await response.json();
  if (!Array.isArray(artifact.abi) || typeof artifact.bytecode !== "string" || !artifact.bytecode.startsWith("0x")) {
    throw new Error("合约编译产物格式不正确");
  }
  return artifact;
}
async function deployToken() {
  if (!signer || recipients.length !== 5) throw new Error("钱包或分配地址尚未就绪");
  $("deploy").disabled = true;
  try {
    await ensureMainnet();
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved?.tokenAddress) throw new Error("本浏览器已记录主网合约地址。如需继续建池，请使用下方流动性步骤，不能重复部署。");
    const build = await loadArtifact();
    const factory = new ethers.ContractFactory(build.abi, build.bytecode, signer);
    const request = await factory.getDeployTransaction(...recipients);
    const gasEstimate = await provider.estimateGas({ ...request, from: account });
    const fee = await provider.getFeeData();
    const gasPrice = fee.maxFeePerGas ?? fee.gasPrice;
    if (!gasPrice) throw new Error("无法读取当前主网 Gas 价格");
    const deployCost = gasEstimate * gasPrice;
    const required = deployCost * 120n / 100n + GAS_RESERVE;
    const balance = await provider.getBalance(account);
    if (balance < required) {
      throw new Error("余额不足。部署估算含 20% 缓冲及 0.0125 BNB 保留余额，需要 " +
        ethers.formatEther(required) + " BNB，当前 " + ethers.formatEther(balance) + " BNB");
    }
    setResult("deployment-result", "预计部署 Gas：" + gasEstimate.toString() +
      " · 预计费用：" + ethers.formatEther(deployCost) + " BNB · 部署后保留至少 0.0125 BNB");
    const nonce = await provider.getTransactionCount(account, "pending");
    const expectedAddress = ethers.getCreateAddress({ from: account, nonce });
    setStatus("请在 MetaMask 中确认 PIPU 合约部署交易。", "pending");
    const contract = await factory.deploy(...recipients);
    const tx = contract.deploymentTransaction();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      tokenAddress: expectedAddress,
      deployTx: tx?.hash || "",
      deployer: account,
      status: "pending"
    }));
    const result = $("deployment-result");
    result.replaceChildren(
      document.createTextNode("部署交易已提交 · 预计合约地址："),
      addressLink(expectedAddress),
      document.createTextNode(" · "),
      txLink(tx.hash)
    );
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("部署交易未成功，请检查交易回执");
    const code = await provider.getCode(expectedAddress);
    if (code === "0x") throw new Error("交易已确认，但未在预计地址读取到合约代码，请人工核对交易");
    const token = new ethers.Contract(expectedAddress, TOKEN_ABI, provider);
    const [symbol, decimals, supply] = await Promise.all([
      token.symbol(), token.decimals(), token.totalSupply()
    ]);
    if (symbol !== "PIPU" || decimals !== 18n || supply !== ethers.parseEther("24000000")) {
      throw new Error("主网合约身份或总供应量核验失败，请勿继续建池");
    }
    for (let i = 0; i < recipients.length; i++) {
      const actual = await token.balanceOf(recipients[i]);
      if (actual !== EXPECTED[i].amount) {
        throw new Error("第 " + (i + 1) + " 个分配地址余额核验失败，请勿继续建池");
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      tokenAddress: expectedAddress,
      deployTx: tx.hash,
      deployer: account,
      status: "confirmed"
    }));
    result.replaceChildren(
      document.createTextNode("部署成功并完成供应量、五笔分配余额核验："),
      addressLink(expectedAddress),
      document.createTextNode(" · "),
      txLink(tx.hash)
    );
    $("liquidity").disabled = false;
    setStatus("PIPU 主网合约已部署并通过基础链上核验。接下来连接持有流动性分配的地址创建池。", "success");
    await refreshWallet();
  } catch (error) {
    setResult("deployment-result", error?.shortMessage || error?.message || "部署失败", "error");
    setStatus(error?.shortMessage || error?.message || "部署失败", "error");
  } finally {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    $("deploy").disabled = !account || recipients.length !== 5 || Boolean(current?.tokenAddress);
  }
}
async function addLiquidity() {
  if (!signer || !account) throw new Error("请先连接钱包");
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  if (!saved?.tokenAddress || saved.status !== "confirmed") {
    throw new Error("尚未找到已确认的 PIPU 主网合约地址");
  }
  if (saved.liquidityStatus === "pending" || saved.liquidityStatus === "confirmed") {
    throw new Error("本地已记录建池交易，不会重复添加流动性。请先核对交易回执。");
  }
  $("liquidity").disabled = true;
  try {
    await ensureMainnet();
    const tokenAddress = ethers.getAddress(saved.tokenAddress);
    if (await provider.getCode(tokenAddress) === "0x") throw new Error("记录的 PIPU 地址没有合约代码");
    const token = new ethers.Contract(tokenAddress, TOKEN_ABI, signer);
    const [symbol, decimals, supply, tokenBalance, nativeBalance] = await Promise.all([
      token.symbol(), token.decimals(), token.totalSupply(),
      token.balanceOf(account), provider.getBalance(account)
    ]);
    if (symbol !== "PIPU" || decimals !== 18n || supply !== ethers.parseEther("24000000")) {
      throw new Error("PIPU 主网合约身份核验失败");
    }
    if (tokenBalance < PIPU_AMOUNT) {
      throw new Error("当前钱包 PIPU 余额不足 750。请切换到持有流动性分配的地址后重试。");
    }
    const router = new ethers.Contract(ROUTER_ADDRESS, ROUTER_ABI, signer);
    const factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider);
    const [routerFactory, routerWbnb, pairAddress] = await Promise.all([
      router.factory(), router.WETH(), factory.getPair(tokenAddress, WBNB_ADDRESS)
    ]);
    if (ethers.getAddress(routerFactory) !== ethers.getAddress(FACTORY_ADDRESS) ||
        ethers.getAddress(routerWbnb) !== ethers.getAddress(WBNB_ADDRESS)) {
      throw new Error("PancakeSwap V2 Router 配置核验失败");
    }
    for (const address of [ROUTER_ADDRESS, FACTORY_ADDRESS, WBNB_ADDRESS]) {
      if (await provider.getCode(address) === "0x") throw new Error("PancakeSwap V2 地址没有链上代码：" + address);
    }
    let expectedPipu = PIPU_AMOUNT;
    let expectedBnb = BNB_AMOUNT;
    let pair = null;
    let lpBefore = 0n;
    if (pairAddress !== ethers.ZeroAddress) {
      pair = new ethers.Contract(pairAddress, PAIR_ABI, provider);
      const [reserves, token0, token1, lp] = await Promise.all([
        pair.getReserves(), pair.token0(), pair.token1(), pair.balanceOf(account)
      ]);
      lpBefore = lp;
      const token0Address = ethers.getAddress(token0);
      if (!([token0Address, ethers.getAddress(token1)].includes(tokenAddress) &&
            [token0Address, ethers.getAddress(token1)].includes(WBNB_ADDRESS))) {
        throw new Error("现有交易对的代币身份不匹配");
      }
      const tokenIs0 = token0Address === tokenAddress;
      const reservePipu = tokenIs0 ? reserves[0] : reserves[1];
      const reserveWbnb = tokenIs0 ? reserves[1] : reserves[0];
      if ((reservePipu === 0n) !== (reserveWbnb === 0n)) {
        throw new Error("现有交易对储备异常，已停止添加流动性");
      }
      if (reservePipu > 0n && reserveWbnb > 0n) {
        const bnbOptimal = PIPU_AMOUNT * reserveWbnb / reservePipu;
        if (bnbOptimal <= BNB_AMOUNT) {
          expectedPipu = PIPU_AMOUNT;
          expectedBnb = bnbOptimal;
        } else {
          expectedPipu = BNB_AMOUNT * reservePipu / reserveWbnb;
          expectedBnb = BNB_AMOUNT;
        }
      }
    }
    const minPipu = expectedPipu * (10000n - SLIPPAGE_BPS) / 10000n;
    const minBnb = expectedBnb * (10000n - SLIPPAGE_BPS) / 10000n;
    if (minPipu === 0n || minBnb === 0n) throw new Error("滑点保护计算结果为零，已停止");
    const fee = await provider.getFeeData();
    const gasPrice = fee.maxFeePerGas ?? fee.gasPrice;
    if (!gasPrice) throw new Error("无法读取当前 Gas 价格");
    const allowance = await token.allowance(account, ROUTER_ADDRESS);
    if (allowance < PIPU_AMOUNT) {
      const approvalGas = await token.approve.estimateGas(ROUTER_ADDRESS, PIPU_AMOUNT);
      const approvalCost = approvalGas * gasPrice;
      const current = await provider.getBalance(account);
      const approvalRequired = approvalCost * 120n / 100n + BNB_AMOUNT + GAS_RESERVE;
      if (current < approvalRequired) {
        throw new Error("余额不足以支付授权、0.0015 BNB 建池投入并保留 0.0125 BNB。当前至少需要 " +
          ethers.formatEther(approvalRequired) + " BNB");
      }
      setResult("liquidity-result", "请在 MetaMask 确认 750 PIPU 的精确额度授权。");
      const approval = await token.approve(ROUTER_ADDRESS, PIPU_AMOUNT);
      await approval.wait();
    }
    const deadline = Math.floor(Date.now() / 1000) + 10 * 60;
    const liquidityGas = await router.addLiquidityETH.estimateGas(
      tokenAddress, PIPU_AMOUNT, minPipu, minBnb, account, deadline,
      { value: BNB_AMOUNT }
    );
    const liquidityCost = liquidityGas * gasPrice;
    const afterApprovalBalance = await provider.getBalance(account);
    const required = BNB_AMOUNT + GAS_RESERVE + liquidityCost * 120n / 100n;
    if (afterApprovalBalance < required) {
      throw new Error("授权完成，但剩余 BNB 不足以添加流动性并保留 0.0125 BNB。需要 " +
        ethers.formatEther(required) + " BNB，当前 " + ethers.formatEther(afterApprovalBalance) + " BNB。暂不发送建池交易。");
    }
    setResult("liquidity-result",
      "预计实际投入 " + ethers.formatEther(expectedPipu) + " PIPU / " +
      ethers.formatEther(expectedBnb) + " BNB；Gas 估算 " + liquidityGas.toString() +
      "，含 20% 缓冲并保留 0.0125 BNB。请确认下一笔钱包交易。");
    const tx = await router.addLiquidityETH(
      tokenAddress, PIPU_AMOUNT, minPipu, minBnb, account, deadline,
      { value: BNB_AMOUNT }
    );
    const pendingState = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...pendingState, liquidityTx: tx.hash, liquidityStatus: "pending"
    }));
    setResult("liquidity-result", "建池交易已提交：" + tx.hash);
    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) throw new Error("建池交易未成功");
    const finalPairAddress = await factory.getPair(tokenAddress, WBNB_ADDRESS);
    if (finalPairAddress === ethers.ZeroAddress) throw new Error("交易已确认，但未读取到 PIPU/WBNB Pair");
    pair = new ethers.Contract(finalPairAddress, PAIR_ABI, provider);
    const lpAfter = await pair.balanceOf(account);
    if (lpAfter <= lpBefore) throw new Error("交易已确认，但未检测到 LP 余额增加，请人工核对交易");
    const latestState = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...latestState, liquidityStatus: "confirmed", liquidityPair: finalPairAddress,
      liquidityLP: ethers.formatEther(lpAfter - lpBefore)
    }));
    const result = $("liquidity-result");
    result.replaceChildren(
      document.createTextNode("流动性已添加。LP 增加 " + ethers.formatEther(lpAfter - lpBefore) + " · "),
      addressLink(finalPairAddress),
      document.createTextNode(" · "),
      txLink(tx.hash)
    );
    setStatus("PIPU/BNB PancakeSwap V2 流动性添加成功。LP 代币由当前钱包持有，未锁仓。", "success");
    await refreshWallet();
  } catch (error) {
    setResult("liquidity-result", error?.shortMessage || error?.reason || error?.message || "建池失败", "error");
    setStatus(error?.shortMessage || error?.reason || error?.message || "建池失败", "error");
  } finally {
    const latest = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    $("liquidity").disabled = !account || Boolean(latest?.liquidityTx && latest.liquidityStatus !== "failed");
  }
}

$("connect").addEventListener("click", connectWallet);
$("refresh").addEventListener("click", async () => {
  try { await refreshWallet(); await loadRecipients(); showStoredDeployment(); }
  catch (error) { setStatus(error?.message || "刷新失败", "error"); }
});
$("deploy").addEventListener("click", deployToken);
$("liquidity").addEventListener("click", addLiquidity);
if (window.ethereum) {
  window.ethereum.on?.("accountsChanged", () => location.reload());
  window.ethereum.on?.("chainChanged", () => location.reload());
}
showStoredDeployment();
loadRecipients().catch(error => setStatus(error?.message || "读取测试网分配记录失败", "error"));
