const RPCS = ["https://bnb-testnet.api.onfinality.io/public"];
const TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
const EXPECTED = [10800000n, 6000000n, 3600000n, 2400000n, 1200000n].map(x => x * 10n ** 18n);

async function rpc(url, method, params) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || "JSON-RPC error");
  return payload.result;
}

async function check(url) {
  const chainId = await rpc(url, "eth_chainId", []);
  if (chainId !== "0x61") throw new Error(`wrong chain id ${chainId}`);
  const latest = await rpc(url, "eth_blockNumber", []);
  const latestCode = await rpc(url, "eth_getCode", [TOKEN, latest]);
  if (!latestCode || latestCode === "0x") throw new Error("contract bytecode unavailable at latest block");

  let low = 0n;
  let high = BigInt(latest);
  while (low < high) {
    const mid = (low + high) / 2n;
    const code = await rpc(url, "eth_getCode", [TOKEN, "0x" + mid.toString(16)]);
    if (code && code !== "0x") high = mid;
    else low = mid + 1n;
  }

  const block = "0x" + low.toString(16);
  const logs = await rpc(url, "eth_getLogs", [{
    address: TOKEN,
    fromBlock: block,
    toBlock: block,
    topics: [TRANSFER_TOPIC, ZERO_TOPIC]
  }]);
  if (!Array.isArray(logs) || logs.length !== 5) {
    throw new Error(`expected 5 constructor mint logs, received ${logs?.length ?? "invalid"} at ${block}`);
  }

  const recipients = logs.map((log, index) => {
    if (log.topics?.length !== 3 || log.topics[0].toLowerCase() !== TRANSFER_TOPIC ||
        log.topics[1].toLowerCase() !== ZERO_TOPIC) throw new Error(`unexpected mint log ${index + 1}`);
    const address = "0x" + log.topics[2].slice(-40);
    if (BigInt(log.data) !== EXPECTED[index]) throw new Error(`allocation ${index + 1} amount mismatch`);
    return address;
  });
  if (new Set(recipients.map(x => x.toLowerCase())).size !== 5) throw new Error("recipients are not unique");
  console.log(`PASS ${url}: chain 97, deployment block ${block}, all five allocation logs verified`);
  recipients.forEach((address, i) => console.log(`  ${i + 1}. ${address}`));
}

(async () => {
  try { await check(RPCS[0]); }
  catch (error) { console.error(`FAIL ${RPCS[0]}: ${error.message}`); process.exit(1); }
})();
