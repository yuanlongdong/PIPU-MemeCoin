import "dotenv/config";
import { defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

// GitHub Secrets may contain a raw 64-character key without the 0x prefix.
// Normalize harmless formatting differences without logging or exposing the key.
const rawDeployerKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
const unquotedDeployerKey =
  rawDeployerKey?.length >= 2 &&
  ((rawDeployerKey.startsWith('"') && rawDeployerKey.endsWith('"')) ||
    (rawDeployerKey.startsWith("'") && rawDeployerKey.endsWith("'")))
    ? rawDeployerKey.slice(1, -1).trim()
    : rawDeployerKey;
const deployerKey = unquotedDeployerKey
  ? /^[0-9a-fA-F]{64}$/.test(unquotedDeployerKey)
    ? `0x${unquotedDeployerKey}`
    : unquotedDeployerKey.replace(/^0X/, "0x")
  : undefined;

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    profiles: {
      default: { version: "0.8.24" },
      production: {
        version: "0.8.24",
        settings: { optimizer: { enabled: true, runs: 200 } }
      }
    }
  },
  networks: {
    bscTestnet: {
      type: "http",
      chainType: "generic",
      url: process.env.BSC_TESTNET_RPC_URL || "https://bsc-testnet-dataseed.bnbchain.org",
      chainId: 97,
      accounts: deployerKey ? [deployerKey] : []
    },
    bscMainnet: {
      type: "http",
      chainType: "generic",
      // Official public BNB Chain endpoint; override with a trusted provider if needed.
      url: process.env.BSC_MAINNET_RPC_URL || "https://bsc-dataseed.bnbchain.org",
      chainId: 56,
      accounts: deployerKey ? [deployerKey] : []
    }
  },
  test: { mocha: { timeout: 60000 } }
});
