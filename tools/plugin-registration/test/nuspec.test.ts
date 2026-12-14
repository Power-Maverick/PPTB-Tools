import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readNuspec } from "../src/utils/nuspec";

interface Entry { name: string; data: string; deflate?: boolean }

/** Builds a minimal zip archive, the format of a .nupkg. */
function zip(entries: Entry[]): Uint8Array {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const entry of entries) {
        const name = Buffer.from(entry.name);
        const raw = Buffer.from(entry.data);
        const data = entry.deflate ? deflateRawSync(raw) : raw;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(entry.deflate ? 8 : 0, 8);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(name.length, 26);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(entry.deflate ? 8 : 0, 10);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt32LE(offset, 42);
        locals.push(local, name, data);
        centrals.push(central, name);
        offset += local.length + name.length + data.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

const nuspec = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://schemas.microsoft.com/packaging/2012/06/nuspec.xsd">
  <metadata>
    <id>cust_Willhem.RentalPlatform.Plugins</id>
    <version>1.0.0</version>
    <dependencies><group targetFramework=".NETFramework4.8" /></dependencies>
  </metadata>
</package>`;

describe("readNuspec", () => {
    it("reads the id and version from a deflated root .nuspec", async () => {
        const bytes = zip([
            { name: "lib/net48/Plugins.dll", data: "binary" },
            { name: "cust_Willhem.RentalPlatform.Plugins.nuspec", data: nuspec, deflate: true },
        ]);

        await expect(readNuspec(bytes)).resolves.toEqual({ id: "cust_Willhem.RentalPlatform.Plugins", version: "1.0.0" });
    });

    it("ignores .nuspec files below the package root", async () => {
        const bytes = zip([{ name: "content/other.nuspec", data: nuspec }]);

        await expect(readNuspec(bytes)).rejects.toThrow("no .nuspec manifest");
    });

    it("rejects a file that isn't a zip", async () => {
        await expect(readNuspec(new TextEncoder().encode("not a package"))).rejects.toThrow("not a valid .nupkg");
    });
});
