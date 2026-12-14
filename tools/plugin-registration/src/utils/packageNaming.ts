/**
 * Naming rules for plug-in packages, matching the XrmToolBox Plugin Registration tool.
 *
 * A package is registered in an unmanaged solution (never the Default Solution). Its name and unique
 * name are both the solution publisher's prefix, an underscore, then the NuGet package id from the
 * .nupkg's .nuspec. Dataverse rejects a name without the prefix with 0x80040265 ("The nuget file name does
 * not contain a solution prefix").
 */

/** A solution a new package can be registered in, with its publisher's customization prefix. */
export interface PackageSolutionOption {
  solutionid: string;
  uniquename: string;
  friendlyname: string;
  prefix: string;
}

/** The name and unique name of a package: "cust" and "Contoso.Plugins" give "cust_Contoso.Plugins". */
export function packageNameFor(prefix: string, packageId: string): string {
  return `${prefix}_${packageId}`;
}

/** Splits a registered package name at its first underscore into the prefix and the package id. */
export function splitPackageName(name: string): { prefix: string; packageId: string } {
  const index = name.indexOf("_");
  return index < 0 ? { prefix: "", packageId: name } : { prefix: name.slice(0, index), packageId: name.slice(index + 1) };
}

/** True when the package id already starts with the prefix, so the registered name would repeat it ("cust_cust_..."). */
export function hasDoublePrefix(prefix: string, packageId: string): boolean {
  return !!prefix && packageId.toLowerCase().startsWith(`${prefix}_`.toLowerCase());
}
