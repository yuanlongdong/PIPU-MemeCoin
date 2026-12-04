import "dotenv/config";
import { defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

const deployerKey = process.env.DEPLOYER_PRIVATE_KEY;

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
    }
  },
  test: { mocha: { timeout: 60000 } }
});
