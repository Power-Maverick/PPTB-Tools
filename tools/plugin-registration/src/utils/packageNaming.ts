/**
 * Naming rules for plug-in packages.
 *
 * Dataverse checks that a package's unique name starts with the customization prefix of the publisher
 * of the solution it is created in. With no solution named on the create request, that is the Default
 * Solution's publisher, so a name like "cust_Contoso" fails with 0x800608ad ("Export key attribute
 * uniquename for component PluginPackage must start with a valid customization prefix") even when a
 * publisher with the "cust" prefix exists.
 */

/** A solution a new package can be created in, with its publisher's customization prefix. */
export interface PackageSolutionOption {
  uniquename: string;
  friendlyname: string;
  prefix: string;
  /** True for the environment's Default Solution, used when no solution is named on the request. */
  isDefault: boolean;
}

/**
 * Suggests a unique name from a display name: the publisher prefix, an underscore, then the display
 * name's letters and digits in PascalCase. "Contoso Plugins" with prefix "cust" gives "cust_ContosoPlugins".
 */
export function derivePackageUniqueName(displayName: string, prefix: string): string {
  const body = displayName
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
  if (!prefix) return body;
  return body ? `${prefix}_${body}` : "";
}

/** Returns the prefix part of a unique name ("cust" for "cust_Contoso"), or "" when it has none. */
export function prefixOf(uniqueName: string): string {
  const index = uniqueName.indexOf("_");
  return index > 0 ? uniqueName.slice(0, index) : "";
}

/**
 * Checks a unique name against the chosen solution's publisher prefix. Returns an error message, or null
 * when the name is fine. Other solutions whose publisher uses the name's prefix are named in the message,
 * so the user can pick one of them instead.
 */
export function validatePackageUniqueName(
  uniqueName: string,
  solution: PackageSolutionOption | undefined,
  solutions: PackageSolutionOption[],
): string | null {
  const name = uniqueName.trim();
  if (!name) return "Unique name is required.";
  if (!/^[A-Za-z0-9_]+$/.test(name)) return "Unique name can only contain letters, digits and underscores.";
  if (!solution) return null;

  const required = `${solution.prefix}_`;
  if (name.toLowerCase().startsWith(required.toLowerCase()) && name.length > required.length) return null;

  const where = solution.isDefault ? "the Default Solution's publisher" : `the publisher of ${solution.friendlyname}`;
  let message = `Unique name must start with "${required}", the prefix of ${where}.`;
  const typed = prefixOf(name).toLowerCase();
  if (typed && typed !== solution.prefix.toLowerCase()) {
    const matches = solutions.filter((s) => !s.isDefault && s.prefix.toLowerCase() === typed).map((s) => s.friendlyname);
    message += matches.length > 0
      ? ` To keep "${prefixOf(name)}_", choose a solution published with that prefix: ${matches.join(", ")}.`
      : ` No unmanaged solution here has a publisher with the "${prefixOf(name)}" prefix.`;
  }
  return message;
}
