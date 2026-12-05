const TOKEN = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://bsc-prebsc-dataseed.bnbchain.org"
];
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO_TOPIC = "0x" + "0".repeat(64);
const EXPECTED = [10800000n, 6000000n, 3600000n, 2400000n, 1200000n].map(x => x * 10n ** 18n);

async function getCreationTx() {
  const url = new URL("https://api-testnet.bscscan.com/api");
  url.search = new URLSearchParams({
    module: "contract",
    action: "getcontractcreation",
    contractaddresses: TOKEN
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`BscScan API HTTP ${response.status}`);
  const data = await response.json();
  if (data.status !== "1" || !Array.isArray(data.result) || !data.result[0]?.txHash) {
    throw new Error("BscScan contract-creation lookup failed: " + JSON.stringify(data).slice(0, 400));
  }
  return data.result[0].txHash;
}

async function rpc(url, method, params) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`RPC HTTP ${response.status}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || "JSON-RPC error");
  return payload.result;
}

async function main() {
  const txHash = await getCreationTx();
  let receipt;
  let lastError;
  for (const endpoint of RPCS) {
    try {
      receipt = await rpc(endpoint, "eth_getTransactionReceipt", [txHash]);
      if (receipt) break;
    } catch (error) { lastError = error; }
  }
  if (!receipt || receipt.status !== "0x1") throw new Error("could not read successful deployment receipt: " + (lastError?.message || "receipt unavailable"));

  const logs = receipt.logs.filter(log =>
    log.address.toLowerCase() === TOKEN.toLowerCase() &&
    log.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC &&
    log.topics?.[1]?.toLowerCase() === ZERO_TOPIC
  );
  if (logs.length !== 5) throw new Error(`expected 5 constructor mint logs in deployment receipt, got ${logs.length}`);

  const recipients = logs.map((log, index) => {
    if (log.topics.length !== 3) throw new Error(`unexpected mint log topics at index ${index}`);
    const address = "0x" + log.topics[2].slice(-40);
    if (BigInt(log.data) !== EXPECTED[index]) throw new Error(`allocation ${index + 1} amount mismatch`);
    return address;
  });
  if (new Set(recipients.map(x => x.toLowerCase())).size !== 5) throw new Error("recipients are not unique");
  console.log(`PASS: BscScan creation tx ${txHash}; block ${BigInt(receipt.blockNumber)}; five allocations verified`);
  recipients.forEach((address, i) => console.log(`  ${i + 1}. ${address} — ${EXPECTED[i].toString()}`));
}
main().catch(error => { console.error("FAIL:", error.message); process.exit(1); });
