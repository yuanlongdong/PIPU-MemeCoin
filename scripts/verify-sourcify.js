import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const address = "0x9953A02560669C2f057F74D9885e14BD4cA46485";
const chainId = "97";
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

function findPipuContract(value, path = []) {
  if (!value || typeof value !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(value, "PIPU")) {
    return { sourceName: path[path.length - 1], contract: value.PIPU };
  }
  for (const [key, child] of Object.entries(value)) {
    const found = findPipuContract(child, [...path, key]);
    if (found) return found;
  }
  return undefined;
}

async function main() {
  const files = await findJsonFiles(buildInfoRoot);
  let selected;
  let contractIdentifier;
  const diagnostics = [];

  for (const file of files) {
    if (file.endsWith(".output.json")) continue;
    const info = JSON.parse(await readFile(file, "utf8"));
    const outputPath = file.replace(/\\.json$/, ".output.json");
    let outputDocument;
    try {
      outputDocument = JSON.parse(await readFile(outputPath, "utf8"));
    } catch {
      outputDocument = info.output ?? info;
    }
    const compilerOutput = outputDocument.output ?? outputDocument;
    const found = findPipuContract(compilerOutput.contracts ?? compilerOutput);
    diagnostics.push({
      file,
      infoKeys: Object.keys(info),
      infoSolc: info.solcLongVersion ?? info.compilerVersion ?? info.solcVersion,
      infoInputKeys: Object.keys(info.input ?? {}),
      outputKeys: Object.keys(outputDocument),
      compilerOutputKeys: Object.keys(compilerOutput),
      contractsKeys: Object.keys(compilerOutput.contracts ?? {}),
      found: found ? found.sourceName : null
    });
    if (found) {
      selected = {
        input: info.input ?? outputDocument.input,
        solcLongVersion: info.solcLongVersion ?? info.compilerVersion ?? info.solcVersion ??
          outputDocument.solcLongVersion ?? outputDocument.compilerVersion ?? outputDocument.solcVersion
      };
      contractIdentifier = `${found.sourceName}:PIPU`;
      break;
    }
  }

  if (!selected?.input || !selected.solcLongVersion || !contractIdentifier) {
    throw new Error(`Could not locate complete PIPU build info. Diagnostics: ${JSON.stringify(diagnostics)}`);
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
