import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const address = "0x4772E5dA6FF024841104edDd89a36a89B20FC18C";
const chainId = "56";
const buildInfoRoot = "artifacts/build-info";

async function findJsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findJsonFiles(path));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(path);
  }
  return files;
}

async function main() {
  const deploymentTxHash = "0x344b507e9b4541f481a384a15dd957437b6b952d4758a03aae366dcdbc4ac47a";
  const rpcResponse = await fetch("https://bsc-dataseed.bnbchain.org", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getTransactionByHash",
      params: [deploymentTxHash]
    })
  });
  const rpcResult = await rpcResponse.json();
  if (!rpcResponse.ok || !rpcResult.result?.input) {
    throw new Error(`Could not retrieve deployment transaction: ${JSON.stringify(rpcResult)}`);
  }
  console.log("PIPU_DEPLOYMENT_TX:", JSON.stringify({
    hash: deploymentTxHash,
    from: rpcResult.result.from,
    to: rpcResult.result.to,
    nonce: rpcResult.result.nonce,
    input: rpcResult.result.input
  }));

  const files = await findJsonFiles(buildInfoRoot);
  let selected;
  let contractIdentifier;
  const diagnostics = [];

  for (const file of files) {
    if (file.endsWith(".output.json")) continue;
    const info = JSON.parse(await readFile(file, "utf8"));
    const sources = info.input?.sources ?? {};
    const sourceName = Object.keys(sources).find((name) => name.toLowerCase().includes("pipu"));
    diagnostics.push({
      inputSourceNames: Object.keys(sources),
      sourceName,
      solcLongVersion: info.solcLongVersion
    });
    if (sourceName && info.solcLongVersion) {
      selected = info;
      // Hardhat 3 prefixes project-relative source names with "project/" in build-info.
      // Sourcify's contract identifier uses the project-relative source path.
      contractIdentifier = `${sourceName}:PIPU`;
      const normalizedSourceName = sourceName.startsWith("project/") ? sourceName.slice("project/".length) : sourceName;
      contractIdentifier = `${normalizedSourceName}:PIPU`;
      break;
    }
  }

  if (!selected?.input || !selected.solcLongVersion || !contractIdentifier) {
    throw new Error(`Could not locate PIPU compiler input in ${buildInfoRoot}. Diagnostics: ${JSON.stringify(diagnostics)}`);
  }

  const payload = {
    stdJsonInput: selected.input,
    compilerVersion: selected.solcLongVersion,
    contractIdentifier
  };

  const endpoint = `https://sourcify.dev/server/v2/verify/${chainId}/${address}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "PIPU-MemeCoin-contract-verifier/1.0 (+https://github.com/yuanlongdong/PIPU-MemeCoin)"
    },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));

  if (response.status === 409) {
    console.log("Sourcify reports this contract is already submitted/verified.");
  } else {
    if (!response.ok) {
      throw new Error(`Sourcify submission failed (HTTP ${response.status}): ${JSON.stringify(result)}`);
    }
    const verificationId = result.verificationId;
    if (!verificationId) {
      throw new Error(`Sourcify did not return a verification job ID: ${JSON.stringify(result)}`);
    }
    console.log("Sourcify verification job:", verificationId);

    let completed = false;
    for (let attempt = 0; attempt < 36; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const statusResponse = await fetch(
        `https://sourcify.dev/server/v2/verify/${verificationId}`,
        { headers: { "User-Agent": "PIPU-MemeCoin-contract-verifier/1.0 (+https://github.com/yuanlongdong/PIPU-MemeCoin)" } }
      );
      const status = await statusResponse.json().catch(() => ({}));
      console.log("Verification status:", JSON.stringify(status));
      if (status.isJobCompleted === true) {
        if (status.result?.error || status.result?.status === "error") {
          throw new Error(`Sourcify verification failed: ${JSON.stringify(status.result)}`);
        }
        completed = true;
        break;
      }
    }
    if (!completed) throw new Error("Sourcify verification job did not finish within 3 minutes.");
  }

  const lookup = await fetch(
    `https://sourcify.dev/server/v2/contract/${chainId}/${address}`,
    { headers: { "User-Agent": "PIPU-MemeCoin-contract-verifier/1.0 (+https://github.com/yuanlongdong/PIPU-MemeCoin)" } }
  );
  if (!lookup.ok) {
    const detail = await lookup.text();
    throw new Error(`Verification is not confirmed in Sourcify registry (HTTP ${lookup.status}): ${detail}`);
  }
  const verified = await lookup.json();
  console.log("SOURCIFY_VERIFIED:", JSON.stringify({
    chainId: verified.chainId,
    address: verified.address,
    match: verified.match,
    creationMatch: verified.creationMatch,
    runtimeMatch: verified.runtimeMatch,
    verifiedAt: verified.verifiedAt
  }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
