import { randomBytes, scrypt as scryptCallback, createCipheriv } from "node:crypto";
import { promisify } from "node:util";
import { writeFile, chmod } from "node:fs/promises";
import { Wallet } from "ethers";

const scrypt = promisify(scryptCallback);
const password = await readHiddenPassword("Create a password for the encrypted wallet backup (min 16 chars): ");
if (password.length < 16) throw new Error("Use at least 16 characters for the backup password.");
const confirm = await readHiddenPassword("Re-enter backup password: ");
if (password !== confirm) throw new Error("Passwords do not match.");

function readHiddenPassword(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const isTTY = Boolean(input.isTTY);
    let value = "";
    const cleanup = () => {
      input.off("data", onData);
      if (isTTY) input.setRawMode(false);
      input.pause();
      process.stdout.write("\\n");
    };
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\\n" || ch === "\\r") {
          cleanup();
          resolve(value);
          return;
        }
        if (ch === "\\u0003") {
          cleanup();
          reject(new Error("Cancelled."));
          return;
        }
        if (ch === "\\u007f" || ch === "\\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    process.stdout.write(prompt);
    if (isTTY) input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

const roles = [
  ["deployer", "PIPU_TESTNET_PRIVATE_KEY"],
  ["liquidity", "PIPU_LIQUIDITY_RECIPIENT"],
  ["community", "PIPU_COMMUNITY_RECIPIENT"],
  ["ecosystem", "PIPU_ECOSYSTEM_RECIPIENT"],
  ["treasury", "PIPU_TREASURY_RECIPIENT"],
  ["marketing", "PIPU_MARKETING_RECIPIENT"]
];
const wallets = Object.fromEntries(roles.map(([role]) => [role, Wallet.createRandom()]));
const envLines = [
  `PIPU_TESTNET_PRIVATE_KEY=${wallets.deployer.privateKey}`,
  `PIPU_LIQUIDITY_RECIPIENT=${wallets.liquidity.address}`,
  `PIPU_COMMUNITY_RECIPIENT=${wallets.community.address}`,
  `PIPU_ECOSYSTEM_RECIPIENT=${wallets.ecosystem.address}`,
  `PIPU_TREASURY_RECIPIENT=${wallets.treasury.address}`,
  `PIPU_MARKETING_RECIPIENT=${wallets.marketing.address}`
];
const envPath = ".env.testnet.local";
await writeFile(envPath, envLines.join("\n") + "\n", { mode: 0o600 });
await chmod(envPath, 0o600);

const backupData = JSON.stringify({
  network: "BNB Smart Chain Testnet",
  chainId: 97,
  createdAt: new Date().toISOString(),
  wallets: Object.fromEntries(roles.map(([role]) => [role, {
    address: wallets[role].address,
    privateKey: wallets[role].privateKey
  }]))
});
const salt = randomBytes(16);
const iv = randomBytes(12);
const key = await scrypt(password, salt, 32);
const cipher = createCipheriv("aes-256-gcm", key, iv);
const ciphertext = Buffer.concat([cipher.update(backupData, "utf8"), cipher.final()]);
const tag = cipher.getAuthTag();
const backupPath = "pipu-testnet-wallets.encrypted.json";
await writeFile(backupPath, JSON.stringify({
  algorithm: "aes-256-gcm",
  kdf: "scrypt",
  salt: salt.toString("hex"),
  iv: iv.toString("hex"),
  tag: tag.toString("hex"),
  ciphertext: ciphertext.toString("hex")
}, null, 2), { mode: 0o600 });
await chmod(backupPath, 0o600);

console.log("\nGenerated six independent BSC Testnet wallets (Chain ID 97).");
console.log("Keep .env.testnet.local private; it contains the deployer key.");
console.log("Encrypted backup:", backupPath);
console.log("\nPublic recipient addresses:");
for (const [role] of roles.slice(1)) console.log(`${role}: ${wallets[role].address}`);
console.log("\nDeployer address:", wallets.deployer.address);
console.log("\nNext: run bash scripts/set-github-testnet-secrets.sh to upload secrets using GitHub CLI.");
console.log("Do not share the password, .env file, or decrypted backup.");
