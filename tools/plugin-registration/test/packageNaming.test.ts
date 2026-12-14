import { describe, expect, it } from "vitest";
import { hasDoublePrefix, packageNameFor, splitPackageName } from "../src/utils/packageNaming";

describe("packageNameFor", () => {
    it("joins the prefix and the package id, keeping its dots", () => {
        expect(packageNameFor("cust", "Willhem.RentalPlatform.Plugins")).toBe("cust_Willhem.RentalPlatform.Plugins");
    });
});

describe("splitPackageName", () => {
    it("splits at the first underscore", () => {
        expect(splitPackageName("cust_Willhem_Plugins")).toEqual({ prefix: "cust", packageId: "Willhem_Plugins" });
    });

    it("treats a name without an underscore as an id without a prefix", () => {
        expect(splitPackageName("Plugins")).toEqual({ prefix: "", packageId: "Plugins" });
    });
});

describe("hasDoublePrefix", () => {
    it("detects a package id that already starts with the prefix, ignoring case", () => {
        expect(hasDoublePrefix("cust", "cust_Willhem.RentalPlatform.Plugins")).toBe(true);
        expect(hasDoublePrefix("cust", "CUST_Willhem.Plugins")).toBe(true);
    });

    it("ignores ids without the prefix and a missing prefix", () => {
        expect(hasDoublePrefix("cust", "customer_Plugins")).toBe(false);
        expect(hasDoublePrefix("", "cust_Plugins")).toBe(false);
    });
});
