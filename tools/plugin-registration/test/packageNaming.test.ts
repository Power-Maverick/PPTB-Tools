import { describe, expect, it } from "vitest";
import { derivePackageUniqueName, prefixOf, validatePackageUniqueName } from "../src/utils/packageNaming";
import type { PackageSolutionOption } from "../src/utils/packageNaming";

const defaultSolution: PackageSolutionOption = { uniquename: "Default", friendlyname: "Default Solution", prefix: "new", isDefault: true };
const rental: PackageSolutionOption = { uniquename: "RentalPlatform", friendlyname: "Rental Platform", prefix: "cust", isDefault: false };
const solutions = [defaultSolution, rental];

describe("derivePackageUniqueName", () => {
    it("joins the prefix and the display name in PascalCase", () => {
        expect(derivePackageUniqueName("Willhem Rental Platform Plugins", "cust")).toBe("cust_WillhemRentalPlatformPlugins");
    });

    it("drops characters a unique name can't hold", () => {
        expect(derivePackageUniqueName("contoso-plugins (v2)", "new")).toBe("new_ContosoPluginsV2");
    });

    it("suggests nothing for an empty display name", () => {
        expect(derivePackageUniqueName("  ", "cust")).toBe("");
    });
});

describe("prefixOf", () => {
    it("returns the part before the first underscore", () => {
        expect(prefixOf("cust_Contoso_Plugins")).toBe("cust");
        expect(prefixOf("Contoso")).toBe("");
    });
});

describe("validatePackageUniqueName", () => {
    it("accepts a name that starts with the solution publisher's prefix", () => {
        expect(validatePackageUniqueName("cust_WillhemRentalPlatformPlugins", rental, solutions)).toBeNull();
    });

    it("rejects a cust_ name in the Default Solution and names the solution that would take it", () => {
        const error = validatePackageUniqueName("cust_WillhemRentalPlatformPlugins", defaultSolution, solutions);
        expect(error).toContain('must start with "new_"');
        expect(error).toContain("Default Solution's publisher");
        expect(error).toContain("Rental Platform");
    });

    it("says when no solution uses the typed prefix", () => {
        expect(validatePackageUniqueName("abc_Plugins", rental, solutions)).toContain('No unmanaged solution here has a publisher with the "abc" prefix.');
    });

    it("rejects a bare prefix and characters outside letters, digits and underscores", () => {
        expect(validatePackageUniqueName("cust_", rental, solutions)).toContain('must start with "cust_"');
        expect(validatePackageUniqueName("cust_Contoso Plugins", rental, solutions)).toBe("Unique name can only contain letters, digits and underscores.");
    });

    it("skips the prefix check when no solution is known", () => {
        expect(validatePackageUniqueName("cust_Contoso", undefined, solutions)).toBeNull();
    });
});
