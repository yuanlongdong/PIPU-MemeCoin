import { expect } from "chai";
import { network } from "hardhat";
import { describe, it } from "mocha";

describe("PIPU", function () {
  async function deploy() {
    const { ethers } = await network.create();
    const [, liquidity, community, ecosystem, treasury, marketing, user] =
      await ethers.getSigners();
    const Token = await ethers.getContractFactory("PIPU");
    const token = await Token.deploy(
      liquidity.address, community.address, ecosystem.address,
      treasury.address, marketing.address
    );
    await token.waitForDeployment();
    return { ethers, token, liquidity, community, ecosystem, treasury, marketing, user };
  }

  it("sets metadata and fixed total supply", async function () {
    const { ethers, token } = await deploy();
    expect(await token.name()).to.equal("PIPU");
    expect(await token.symbol()).to.equal("PIPU");
    expect(await token.decimals()).to.equal(18);
    expect(await token.totalSupply()).to.equal(ethers.parseEther("24000000"));
  });

  it("distributes the exact five allocations", async function () {
    const { ethers, token, liquidity, community, ecosystem, treasury, marketing } = await deploy();
    const expected = ["10800000", "6000000", "3600000", "2400000", "1200000"];
    const wallets = [liquidity, community, ecosystem, treasury, marketing];
    for (let i = 0; i < wallets.length; i++) {
      expect(await token.balanceOf(wallets[i].address)).to.equal(ethers.parseEther(expected[i]));
    }
  });

  it("transfers the exact amount with no token-level tax", async function () {
    const { ethers, token, community, user } = await deploy();
    const amount = ethers.parseEther("100");
    await token.connect(community).transfer(user.address, amount);
    expect(await token.balanceOf(user.address)).to.equal(amount);
    expect(await token.balanceOf(community.address)).to.equal(ethers.parseEther("5999900"));
    expect(await token.totalSupply()).to.equal(ethers.parseEther("24000000"));
  });

  it("rejects a zero recipient", async function () {
    const { ethers } = await network.create();
    const [a, b, c, d] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("PIPU");
    await expect(Token.deploy(a.address, b.address, c.address, d.address, ethers.ZeroAddress))
      .to.be.revertedWithCustomError(Token, "ZeroAddress");
  });

  it("rejects duplicate recipients", async function () {
    const { ethers } = await network.create();
    const [a, b, c, d] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("PIPU");
    await expect(Token.deploy(a.address, b.address, c.address, d.address, a.address))
      .to.be.revertedWithCustomError(Token, "DuplicateRecipient");
  });
});
