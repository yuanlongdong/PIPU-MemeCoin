import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const address = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const chainId = "97"; // BNB Smart Chain Testnet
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
  const files = await findJsonFiles(buildInfoRoot);
  let selected;
  for (const file of files) {
    const info = JSON.parse(await readFile(file, "utf8"));
    if (info.output?.contracts?.["contracts/PIPU.sol"]?.PIPU) {
      selected = info;
      break;
    }
  }

  if (!selected?.input || !selected.solcLongVersion) {
    throw new Error("Could not locate Hardhat build info for contracts/PIPU.sol:PIPU");
  }

  const payload = {
    stdJsonInput: selected.input,
    compilerVersion: selected.solcLongVersion,
    contractIdentifier: "contracts/PIPU.sol:PIPU"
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
  } else if (!response.ok) {
    throw new Error(`Sourcify submission failed (HTTP ${response.status}): ${JSON.stringify(result)}`);
  } else {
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
