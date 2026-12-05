import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.5/+esm";

const CHAIN_ID = 56;
const CHAIN_HEX = "0x38";
const RPC = "https://bsc-dataseed.bnbchain.org";
const PAIR = "0xbc6ed2258a0a62c10fc4702f8ffb1bc4b8338569";
const EXPECTED_TOKEN = "0x4772e5da6ff024841104eddd89a36a89b20fc18c";
const ROUTER = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const FACTORY = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const EXPECTED_SUPPLY = 24000000n * 10n ** 18n;
const routerAbi = [
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
  "function getAmountsOut(uint256 amountIn,address[] path) view returns (uint256[] amounts)",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256 amountOutMin,address[] path,address to,uint256 deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256 amountIn,uint256 amountOutMin,address[] path,address to,uint256 deadline)"
];
const factoryAbi = ["function getPair(address,address) view returns (address)"];
const pairAbi = [
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function getReserves() view returns (uint112,uint112,uint32)"
];
const tokenAbi = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)"
];
const $ = id => document.getElementById(id);
const connectButton=$("connect"), tradeButton=$("trade"), amountInput=$("amount");
const quoteOutput=$("quote-output"), quoteHint=$("quote-hint"), statusBox=$("status");
const walletLabel=$("wallet"), modeButtons=[...document.querySelectorAll("[data-mode]")];
let mode="buy", injected, provider, signer, account="", tokenAddress="", token, router, readRouter, pair, reservePipu=0n, reserveWbnb=0n, quoteTimer;

function status(message,kind=""){statusBox.textContent=message;statusBox.dataset.kind=kind;}
function fmt(value,digits=6){return Number(ethers.formatUnits(value,18)).toLocaleString(undefined,{maximumFractionDigits:digits});}
function parseAmount(){const s=amountInput.value.trim();if(!s||!/^(?:\d+\.?\d*|\.\d+)$/.test(s))throw new Error("请输入有效金额。");return ethers.parseUnits(s,18);}
function slippageBps(){const n=Number($("slippage").value);if(!Number.isFinite(n)||n<0.1||n>20)throw new Error("滑点必须在 0.1% 到 20% 之间。");return BigInt(Math.round(n*100));}
function path(){return mode==="buy"?[WBNB,tokenAddress]:[tokenAddress,WBNB];}
async function ensureMainnet(){
  const chain=await injected.request({method:"eth_chainId"});
  if(chain===CHAIN_HEX)return;
  try{await injected.request({method:"wallet_switchEthereumChain",params:[{chainId:CHAIN_HEX}]});}
  catch(e){if(e.code!==4902)throw e;await injected.request({method:"wallet_addEthereumChain",params:[{chainId:CHAIN_HEX,chainName:"BNB Smart Chain",nativeCurrency:{name:"BNB",symbol:"BNB",decimals:18},rpcUrls:[RPC]}]});}
}
async function validatePool(){
  const pairContract=new ethers.Contract(PAIR,pairAbi,provider);
  const [a0,a1,reserves]=await Promise.all([pairContract.token0(),pairContract.token1(),pairContract.getReserves()]);
  const candidates=[a0,a1].filter(a=>a.toLowerCase()!==WBNB.toLowerCase());
  if(candidates.length!==1||![a0,a1].some(a=>a.toLowerCase()===WBNB.toLowerCase()))throw new Error("Pair 的两个资产与 WBNB 不匹配，已停止交易。");
  tokenAddress=ethers.getAddress(candidates[0]);
  if(tokenAddress.toLowerCase()!==EXPECTED_TOKEN)throw new Error("池子中的代币地址与官方 PIPU 主网合约不符，已停止交易。");
  token=new ethers.Contract(tokenAddress,tokenAbi,provider);
  const [symbol,decimals,supply,factoryOfRouter,wethOfRouter,factoryPair]=await Promise.all([
    token.symbol(),token.decimals(),token.totalSupply(),
    new ethers.Contract(ROUTER,routerAbi,provider).factory(),
    new ethers.Contract(ROUTER,routerAbi,provider).WETH(),
    new ethers.Contract(FACTORY,factoryAbi,provider).getPair(tokenAddress,WBNB)
  ]);
  if(symbol!=="PIPU"||Number(decimals)!==18||supply!==EXPECTED_SUPPLY)throw new Error("Pair 中的非 WBNB 资产未通过 PIPU 身份校验，已停止交易。");
  if(factoryOfRouter.toLowerCase()!==FACTORY.toLowerCase()||wethOfRouter.toLowerCase()!==WBNB.toLowerCase()||factoryPair.toLowerCase()!==PAIR.toLowerCase())throw new Error("PancakeSwap 路由器、工厂或交易池地址不匹配，已停止交易。");
  const r0=BigInt(reserves[0]),r1=BigInt(reserves[1]);
  reservePipu=a0.toLowerCase()===tokenAddress.toLowerCase()?r0:r1;
  reserveWbnb=a0.toLowerCase()===WBNB.toLowerCase()?r0:r1;
  if(reservePipu===0n||reserveWbnb===0n)throw new Error("流动性池储备为零，已停止交易。");
  $("pipu-reserve").textContent=fmt(reservePipu)+" PIPU";
  $("bnb-reserve").textContent=fmt(reserveWbnb)+" BNB";
  $("pool-state").textContent="链上校验通过";
  $("token-link").hidden=false;
  $("token-link").href="#";
  $("token-link").textContent="PIPU 合约："+tokenAddress.slice(0,10)+"…"+tokenAddress.slice(-8);
  $("token-link").onclick=async e=>{e.preventDefault();await navigator.clipboard.writeText(tokenAddress);status("已复制 PIPU 合约地址。","success");};
  readRouter=new ethers.Contract(ROUTER,routerAbi,provider);
  router=new ethers.Contract(ROUTER,routerAbi,signer);
}
async function refreshQuote(){
  clearTimeout(quoteTimer);
  quoteTimer=setTimeout(async()=>{
    try{
      if(!readRouter||!tokenAddress){quoteOutput.textContent="—";quoteHint.textContent="请先连接钱包并完成池子校验。";return;}
      const amount=parseAmount();
      const amounts=await readRouter.getAmountsOut(amount,path());
      quoteOutput.textContent=fmt(amounts[1])+(mode==="buy"?" PIPU":" BNB");
      quoteHint.textContent="实时链上预估；不包含价格变动和最终成交差异。";
      tradeButton.disabled=!account;
    }catch(e){quoteOutput.textContent="—";quoteHint.textContent=e.shortMessage||e.reason||e.message||"暂无报价";tradeButton.disabled=true;}
  },300);
}
async function connectWallet(){
  if(!window.ethereum){status("未检测到钱包。请在 MetaMask 内置浏览器打开官网。","error");return;}
  connectButton.disabled=true;
  try{
    injected=window.ethereum;
    await injected.request({method:"eth_requestAccounts"});
    await ensureMainnet();
    provider=new ethers.BrowserProvider(injected);
    signer=await provider.getSigner();
    account=await signer.getAddress();
    walletLabel.textContent=account.slice(0,8)+"…"+account.slice(-6);
    await validatePool();
    router=new ethers.Contract(ROUTER,routerAbi,signer);
    connectButton.textContent="钱包已连接";
    status("已连接 BNB Chain 主网，PIPU 和池子身份校验成功。","success");
    await refreshQuote();
  }catch(e){status(e.shortMessage||e.reason||e.message||"连接或池子校验失败。","error");}
  finally{connectButton.disabled=false;}
}
async function executeTrade(){
  if(!signer||!account)return status("请先连接钱包。","error");
  tradeButton.disabled=true;
  try{
    await ensureMainnet();
    const amount=parseAmount(),tolerance=slippageBps();
    const amounts=await readRouter.getAmountsOut(amount,path());
    const minOut=amounts[1]*(10000n-tolerance)/10000n;
    if(minOut<=0n)throw new Error("预估输出过小，已停止交易。");
    const deadline=Math.floor(Date.now()/1000)+20*60;
    let tx;
    if(mode==="buy"){
      status("请在 MetaMask 中确认买入交易…","pending");
      tx=await router.swapExactETHForTokensSupportingFeeOnTransferTokens(minOut,path(),account,deadline,{value:amount});
    }else{
      const tokenSigner=token.connect(signer);
      const allowance=await tokenSigner.allowance(account,ROUTER);
      if(allowance<amount){
        status("请在 MetaMask 中确认 PIPU 授权…","pending");
        const approval=await tokenSigner.approve(ROUTER,amount);
        status("等待授权上链确认…","pending");
        await approval.wait();
      }
      status("请在 MetaMask 中确认卖出交易…","pending");
      tx=await router.swapExactTokensForETHSupportingFeeOnTransferTokens(amount,minOut,path(),account,deadline);
    }
    status("交易已提交："+tx.hash+"，等待链上确认…","pending");
    const receipt=await tx.wait();
    if(!receipt||receipt.status!==1)throw new Error("交易未成功确认。");
    status("交易成功确认。你可以继续查看钱包余额或刷新报价。","success");
    amountInput.value="";
    await validatePool();
    await refreshQuote();
  }catch(e){status(e.shortMessage||e.reason||e.message||"交易失败。","error");}
  finally{tradeButton.disabled=!account;}
}
modeButtons.forEach(button=>button.addEventListener("click",()=>{
  mode=button.dataset.mode;
  modeButtons.forEach(x=>x.classList.toggle("active",x===button));
  $("amount-label").textContent=mode==="buy"?"支付 BNB":"卖出 PIPU";
  $("input-ticker").textContent=mode==="buy"?"BNB":"PIPU";
  tradeButton.textContent=mode==="buy"?"买入 PIPU":"卖出 PIPU";
  amountInput.value="";quoteOutput.textContent="—";refreshQuote();
}));
amountInput.addEventListener("input",refreshQuote);
$("slippage").addEventListener("change",refreshQuote);
connectButton.addEventListener("click",connectWallet);
tradeButton.addEventListener("click",executeTrade);
if(window.ethereum){
  window.ethereum.on?.("accountsChanged",()=>location.reload());
  window.ethereum.on?.("chainChanged",()=>location.reload());
}
