import { expect } from "chai";
import { network } from "hardhat";
import { describe, it } from "mocha";

const DAY = 24 * 60 * 60;

function sortedPairHash(a, b, ethers) {
  const [left, right] = BigInt(a) < BigInt(b) ? [a, b] : [b, a];
  return ethers.keccak256(ethers.concat([left, right]));
}

function makeLeaf(ethers, chainId, tokenAddress, campaignId, account, amount) {
  const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
    ["uint256", "address", "bytes32", "address", "uint256"],
    [chainId, tokenAddress, campaignId, account, amount]
  );
  return ethers.keccak256(encoded);
}

async function deployFixture({ fund = true } = {}) {
  const { ethers } = await network.create();
  const [deployer, community, alice, bob, attacker] = await ethers.getSigners();

  const Token = await ethers.getContractFactory("PIPU");
  const token = await Token.deploy(
    deployer.address,
    community.address,
    alice.address,
    bob.address,
    attacker.address
  );
  await token.waitForDeployment();

  const tokenAddress = await token.getAddress();
  const chainId = (await ethers.provider.getNetwork()).chainId;
  const campaignId = ethers.id("pipu-airdrop-test-campaign-v1");
  const aliceAmount = ethers.parseEther("1000");
  const bobAmount = ethers.parseEther("2000");

  const aliceLeaf = makeLeaf(
    ethers, chainId, tokenAddress, campaignId, alice.address, aliceAmount
  );
  const bobLeaf = makeLeaf(
    ethers, chainId, tokenAddress, campaignId, bob.address, bobAmount
  );
  const root = sortedPairHash(aliceLeaf, bobLeaf, ethers);
  const allocation = aliceAmount + bobAmount;

  const Vesting = await ethers.getContractFactory("PIPUAirdropVesting");
  const vesting = await Vesting.deploy(
    tokenAddress, root, campaignId, allocation
  );
  await vesting.waitForDeployment();

  if (fund) {
    await token.connect(community).transfer(await vesting.getAddress(), allocation);
  }

  return {
    ethers, token, vesting, alice, bob, attacker,
    aliceAmount, bobAmount, allocation,
    aliceProof: [bobLeaf],
    bobProof: [aliceLeaf]
  };
}

async function setNextTimestamp(ethers, timestamp) {
  await ethers.provider.send("evm_setNextBlockTimestamp", [Number(timestamp)]);
  await ethers.provider.send("evm_mine", []);
}

describe("PIPUAirdropVesting", function () {
  it("uses a 60-day cliff followed by 360-day linear vesting", async function () {
    const { ethers, token, vesting, alice, aliceAmount, aliceProof } = await deployFixture();
    const initialBalance = await token.balanceOf(alice.address);

    await vesting.connect(alice).claim(aliceAmount, aliceProof);
    const start = await vesting.claimTime(alice.address);
    const cliffEnd = start + 60n * BigInt(DAY);

    await setNextTimestamp(ethers, cliffEnd);
    expect(await vesting.vestedAmount(alice.address)).to.equal(0n);
    expect(await vesting.releasableAmount(alice.address)).to.equal(0n);

    await setNextTimestamp(ethers, cliffEnd + 180n * BigInt(DAY));
    expect(await vesting.vestedAmount(alice.address)).to.equal(aliceAmount / 2n);

    await vesting.connect(alice).release();
    expect(await vesting.releasedAmount(alice.address)).to.be.greaterThan(0n);
    expect(await token.balanceOf(alice.address)).to.equal(
      initialBalance + await vesting.releasedAmount(alice.address)
    );
  });

  it("starts an independent vesting clock for each beneficiary", async function () {
    const { ethers, vesting, alice, bob, aliceAmount, bobAmount, aliceProof, bobProof } =
      await deployFixture();

    await vesting.connect(alice).claim(aliceAmount, aliceProof);
    const aliceStart = await vesting.claimTime(alice.address);

    await ethers.provider.send("evm_increaseTime", [10 * DAY]);
    await ethers.provider.send("evm_mine", []);
    await vesting.connect(bob).claim(bobAmount, bobProof);
    const bobStart = await vesting.claimTime(bob.address);

    expect(bobStart - aliceStart).to.be.greaterThanOrEqual(10n * BigInt(DAY));
    expect(await vesting.vestedAmount(alice.address)).to.equal(0n);
    expect(await vesting.vestedAmount(bob.address)).to.equal(0n);
  });

  it("rejects invalid proofs, duplicate claims, and claims before full funding", async function () {
    const funded = await deployFixture();
    await expect(
      funded.vesting.connect(funded.attacker).claim(funded.aliceAmount, funded.aliceProof)
    ).to.be.revertedWithCustomError(funded.vesting, "InvalidProof");

    await funded.vesting.connect(funded.alice).claim(
      funded.aliceAmount, funded.aliceProof
    );
    await expect(
      funded.vesting.connect(funded.alice).claim(
        funded.aliceAmount, funded.aliceProof
      )
    ).to.be.revertedWithCustomError(funded.vesting, "AlreadyClaimed");

    const unfunded = await deployFixture({ fund: false });
    await expect(
      unfunded.vesting.connect(unfunded.alice).claim(
        unfunded.aliceAmount, unfunded.aliceProof
      )
    ).to.be.revertedWithCustomError(unfunded.vesting, "CampaignNotFullyFunded");
  });

  it("fully vests after 60 + 360 days", async function () {
    const { ethers, vesting, alice, aliceAmount, aliceProof } = await deployFixture();
    await vesting.connect(alice).claim(aliceAmount, aliceProof);

    const start = await vesting.claimTime(alice.address);
    await setNextTimestamp(ethers, start + 420n * BigInt(DAY));

    expect(await vesting.vestedAmount(alice.address)).to.equal(aliceAmount);
    expect(await vesting.releasableAmount(alice.address)).to.equal(aliceAmount);
  });
});

async function tokenBalance(ethers, tokenAddress, account) {
  const token = await ethers.getContractAt("PIPU", tokenAddress);
  return token.balanceOf(account);
}
