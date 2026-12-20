/**
 * Reading a ZIP in the renderer, for the ZIP and ePub viewers.
 *
 * Small on purpose: the central directory lists the entries, and an entry is
 * either stored or deflated — the browser's own `DecompressionStream`
 * inflates it. Zip64, encryption and other methods are reported, not read;
 * that is enough for source archives, `.whl`/`.jar` and every ePub.
 */
export interface ZipEntry {
  readonly path: string;
  readonly directory: boolean;
  readonly compressedSize: number;
  readonly size: number;
  /** 0 stored, 8 deflate; anything else cannot be opened here. */
  readonly method: number;
  readonly encrypted: boolean;
  readonly localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
/** The end record is 22 bytes plus a comment of at most 64 KiB. */
const EOCD_SEARCH_SPAN = 22 + 0xffff;

export class ZipFormatError extends Error {}

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = findEndOfCentralDirectory(view);
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (offset === 0xffffffff) throw new ZipFormatError("Zip64 archives are not supported");
  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index++) {
    if (view.getUint32(offset, true) !== CENTRAL_SIGNATURE) throw new ZipFormatError("Corrupt central directory");
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const path = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.push({
      path,
      directory: path.endsWith("/"),
      method: view.getUint16(offset + 10, true),
      encrypted: (view.getUint16(offset + 8, true) & 1) === 1,
      compressedSize: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      localHeaderOffset: view.getUint32(offset + 42, true),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function findEndOfCentralDirectory(view: DataView): number {
  const lowest = Math.max(0, view.byteLength - EOCD_SEARCH_SPAN);
  for (let offset = view.byteLength - 22; offset >= lowest; offset--) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) return offset;
  }
  throw new ZipFormatError("Not a zip archive");
}

/** An entry's bytes, inflated when it was deflated. */
export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted) throw new ZipFormatError("This entry is encrypted");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.localHeaderOffset;
  if (view.getUint32(at, true) !== LOCAL_SIGNATURE) throw new ZipFormatError("Corrupt local header");
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw new ZipFormatError(`Compression method ${entry.method} is not supported`);
  return inflateRaw(data);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZipText(bytes: Uint8Array, entries: readonly ZipEntry[], path: string): Promise<string | null> {
  const entry = entries.find((candidate) => candidate.path === path);
  return entry ? new TextDecoder().decode(await readZipEntry(bytes, entry)) : null;
}
