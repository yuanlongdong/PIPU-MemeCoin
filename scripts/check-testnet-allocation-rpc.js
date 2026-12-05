const RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545"
];
const TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
const EXPECTED = [
  10800000n * 10n ** 18n,
  6000000n * 10n ** 18n,
  3600000n * 10n ** 18n,
  2400000n * 10n ** 18n,
  1200000n * 10n ** 18n
];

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

  if (!Array.isArray(logs) || logs.length !== EXPECTED.length) {
    throw new Error(`expected 5 constructor mint logs, received ${logs?.length ?? "invalid response"} at block ${block}`);
  }

  const recipients = logs.map((log, index) => {
    if (log.topics?.length !== 3 || log.topics[0].toLowerCase() !== TRANSFER_TOPIC ||
        log.topics[1].toLowerCase() !== ZERO_TOPIC) {
      throw new Error(`mint log ${index + 1} has unexpected topics`);
    }
    const address = "0x" + log.topics[2].slice(-40);
    const amount = BigInt(log.data);
    if (amount !== EXPECTED[index]) {
      throw new Error(`allocation ${index + 1} amount mismatch: ${amount}`);
    }
    return address;
  });

  if (new Set(recipients.map(x => x.toLowerCase())).size !== 5) {
    throw new Error("allocation recipients are not unique");
  }
  console.log(`PASS ${url}: deployment block ${block}; five allocations verified`);
  recipients.forEach((address, i) => console.log(`  ${i + 1}. ${address} — ${EXPECTED[i].toString()}`));
}

(async () => {
  const failures = [];
  for (const url of RPCS) {
    try {
      await check(url);
      process.exit(0);
    } catch (error) {
      failures.push(`${url}: ${error.message}`);
      console.error(`FAIL ${url}: ${error.message}`);
    }
  }
  console.error("All configured BSC testnet RPC endpoints failed:");
  failures.forEach(x => console.error(" - " + x));
  process.exit(1);
})();
