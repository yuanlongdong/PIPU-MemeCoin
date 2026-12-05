import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const address = "0x4772E5dA6FF024841104edDd89a36a89B20FC18C";
const chainId = "56";
const apiUrl = "https://api.etherscan.io/v2/api";
const apiKey = process.env.ETHERSCAN_API_KEY;

if (!apiKey) {
  throw new Error("Missing ETHERSCAN_API_KEY. Add an Etherscan API key as a GitHub Actions repository secret.");
}

async function findJsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findJsonFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".json") && !entry.name.endsWith(".output.json")) files.push(path);
  }
  return files;
}

async function apiRequest(params, method = "POST") {
  const body = new URLSearchParams({ ...params, chainid: chainId, apikey: apiKey });
  const url = method === "GET" ? apiUrl + "?" + body.toString() : apiUrl;
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    ...(method === "POST" ? { body } : { }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Etherscan API HTTP ${response.status}: ${JSON.stringify(result)}`);
  return result;
}

async function main() {
  const files = await findJsonFiles("artifacts/build-info");
  let selected;
  let sourceName;
  const diagnostics = [];

  for (const file of files) {
    const info = JSON.parse(await readFile(file, "utf8"));
    const sources = info.input?.sources ?? {};
    const candidate = Object.keys(sources).find((name) => name.endsWith("contracts/PIPU.sol") || name === "contracts/PIPU.sol");
    diagnostics.push({ file, candidate, compiler: info.solcLongVersion });
    if (candidate && info.solcLongVersion && info.input?.settings) {
      selected = info;
      sourceName = candidate;
      break;
    }
  }

  if (!selected) throw new Error(`Could not find production build-info for contracts/PIPU.sol: ${JSON.stringify(diagnostics)}`);

  // Five constructor addresses, ABI-encoded as five 32-byte address words.
  const recipients = [
    "e25e5848139d32c386ded3a99cbbe81606c4fd35",
    "54c894f7eb85e374cbee785e5afa2df148eb35fa",
    "464f877774dcf08ae03bab059979519fc77d5491",
    "f5496b6977a91ba8848b8730c48b1245dce090dc",
    "77ae8c6c73498bbd65889cc0ccda28eee38ed02b",
  ];
  const constructorArguments = recipients.map((value) => value.toLowerCase().padStart(64, "0")).join("");

  const payload = {
    module: "contract",
    action: "verifysourcecode",
    contractaddress: address,
    sourceCode: JSON.stringify(selected.input),
    codeformat: "solidity-standard-json-input",
    contractname: `${sourceName}:PIPU`,
    compilerversion: `v${selected.solcLongVersion}`,
    constructorArguments,
    constructorArguements: constructorArguments,
  };

  console.log("Submitting PIPU mainnet source to BscScan/Etherscan V2.");
  console.log(JSON.stringify({
    chainId,
    address,
    compilerVersion: payload.compilerversion,
    contractName: payload.contractname,
    sourceKey: sourceName,
    constructorArgumentsIncluded: true,
  }));

  const submission = await apiRequest(payload);
  if (submission.status !== "1") {
    const message = String(submission.result ?? submission.message ?? "");
    if (!/already verified/i.test(message)) {
      throw new Error(`BscScan submission rejected: ${JSON.stringify(submission)}`);
    }
    const existing = await apiRequest({
      module: "contract",
      action: "getsourcecode",
      address,
    }, "GET");
    if (existing.status !== "1" || !existing.result?.[0]?.SourceCode) {
      throw new Error(`BscScan says already verified but source lookup did not confirm it: ${JSON.stringify(existing)}`);
    }
    console.log("BscScan reports the contract is already source-verified.");
    return;
  }

  const guid = submission.result;
  console.log("BscScan verification GUID:", guid);

  for (let attempt = 0; attempt < 36; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const status = await apiRequest({
      module: "contract",
      action: "checkverifystatus",
      guid,
    }, "GET");
    console.log("BscScan verification status:", JSON.stringify(status));
    const result = String(status.result ?? "");
    if (status.status === "1" && /^pass/i.test(result)) {
      console.log("BSCSCAN_VERIFIED:", JSON.stringify({ chainId, address, result }));
      return;
    }
    if (/^fail/i.test(result)) {
      throw new Error(`BscScan verification failed: ${JSON.stringify(status)}`);
    }
    if (/pending in queue|queued|in progress/i.test(result)) continue;
  }
  throw new Error("BscScan verification is still pending after 3 minutes; check the GUID in the BscScan verification status page.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
