/**
 * Reads the package id and version from the .nuspec manifest inside a .nupkg (a zip file).
 *
 * Dataverse requires a plug-in package's name to be the NuGet package id, which must start with the
 * solution publisher's prefix. Any other name fails with 0x80040265 ("The nuget file name does not contain
 * a solution prefix"), so the name is taken from the package rather than typed in.
 */

export interface NuspecInfo {
  id: string;
  version: string;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readNuspecXml(bytes: Uint8Array): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("The file is not a valid .nupkg (zip) file.");

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    offset += 46 + nameLength + extraLength + commentLength;

    // The manifest is the only .nuspec at the package root.
    if (name.includes("/") || !name.toLowerCase().endsWith(".nuspec")) continue;
    if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) break;
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.subarray(start, start + compressedSize);
    if (method === 0) return decoder.decode(data);
    if (method === 8) return decoder.decode(await inflateRaw(data));
    throw new Error(`The .nuspec in the package uses an unsupported compression method (${method}).`);
  }
  throw new Error("The package has no .nuspec manifest.");
}

function readElement(xml: string, tag: string): string {
  const match = new RegExp(`<(?:[\\w.-]+:)?${tag}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?${tag}>`).exec(xml);
  return (match?.[1] ?? "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

export async function readNuspec(bytes: Uint8Array): Promise<NuspecInfo> {
  const xml = await readNuspecXml(bytes);
  const metadata = /<(?:[\w.-]+:)?metadata[\s>][\s\S]*?<\/(?:[\w.-]+:)?metadata>/.exec(xml)?.[0] ?? xml;
  const id = readElement(metadata, "id");
  if (!id) throw new Error("The package's .nuspec has no <id>.");
  return { id, version: readElement(metadata, "version") };
}
