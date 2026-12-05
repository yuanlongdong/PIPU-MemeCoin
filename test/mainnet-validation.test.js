import { expect } from "chai";
import { describe, it } from "mocha";
import {
  parseDecimalUnits,
  parseGasReserveBnb,
  parseSlippageBps,
  validateDistinctRecipients
} from "../scripts/mainnet-validation.js";

const fakeEthers = {
  ZeroAddress: "0x0000000000000000000000000000000000000000",
  isAddress: (value) => /^0x[0-9a-fA-F]{40}$/.test(value),
  getAddress: (value) => value.toLowerCase()
};
const recipients = [1, 2, 3, 4, 5].map((n) => "0x" + String(n).padStart(40, "0"));
const labels = ["LIQUIDITY_RECIPIENT", "COMMUNITY_RECIPIENT", "ECOSYSTEM_RECIPIENT", "TREASURY_RECIPIENT", "MARKETING_RECIPIENT"];

describe("mainnet input validation", function () {
  describe("parseDecimalUnits", function () {
    it("converts exact 18-decimal values without floating point", function () {
      expect(parseDecimalUnits("1.000000000000000001", 18, "amount")).to.equal(1000000000000000001n);
      expect(parseDecimalUnits("12", 18, "amount")).to.equal(12000000000000000000n);
    });
    it("rejects zero, negative, exponent, and malformed values by default", function () {
      for (const value of ["0", "-1", "1e-3", ".5", "1.", "abc"]) {
        expect(() => parseDecimalUnits(value, 18, "amount")).to.throw();
      }
    });
    it("rejects precision beyond the token decimals", function () {
      expect(() => parseDecimalUnits("0.0000000000000000001", 18, "amount")).to.throw("at most 18 decimal places");
    });
    it("allows zero only when explicitly requested", function () {
      expect(parseDecimalUnits("0", 18, "reserve", { allowZero: true })).to.equal(0n);
    });
  });

  describe("slippage and gas reserve", function () {
    it("defaults slippage to 50 bps and accepts the 0-500 boundary", function () {
      expect(parseSlippageBps(undefined)).to.equal(50);
      expect(parseSlippageBps("0")).to.equal(0);
      expect(parseSlippageBps("500")).to.equal(500);
    });
    it("rejects invalid or excessive slippage", function () {
      for (const value of ["-1", "501", "1.5", "abc", "1e2"]) {
        expect(() => parseSlippageBps(value)).to.throw();
      }
    });
    it("defaults gas reserve to 0.0125 BNB and accepts explicit zero", function () {
      expect(parseGasReserveBnb(undefined)).to.equal(12500000000000000n);
      expect(parseGasReserveBnb("0")).to.equal(0n);
      expect(parseGasReserveBnb("0.01")).to.equal(10000000000000000n);
    });
    it("rejects malformed gas reserve and excessive precision", function () {
      expect(() => parseGasReserveBnb("-0.1")).to.throw();
      expect(() => parseGasReserveBnb("1e-3")).to.throw();
      expect(() => parseGasReserveBnb("0.0000000000000000001")).to.throw();
    });
  });

  describe("allocation recipients", function () {
    it("normalizes and accepts five distinct valid addresses", function () {
      expect(validateDistinctRecipients(fakeEthers, recipients, labels)).to.deep.equal(recipients);
    });
    it("rejects missing, invalid, zero, and duplicate addresses", function () {
      expect(() => validateDistinctRecipients(fakeEthers, [null, ...recipients.slice(1)], labels)).to.throw("LIQUIDITY_RECIPIENT");
      expect(() => validateDistinctRecipients(fakeEthers, ["bad", ...recipients.slice(1)], labels)).to.throw("LIQUIDITY_RECIPIENT");
      expect(() => validateDistinctRecipients(fakeEthers, [fakeEthers.ZeroAddress, ...recipients.slice(1)], labels)).to.throw("LIQUIDITY_RECIPIENT");
      expect(() => validateDistinctRecipients(fakeEthers, [recipients[0], recipients[0], ...recipients.slice(2)], labels)).to.throw("distinct");
    });
  });
});
