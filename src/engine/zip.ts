/* Writes many files as one uncompressed zip, or straight into a folder where the browser allows it. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = (b: Uint8Array) => { let c = ~0; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
export interface Sink { put(path: string, data: Blob): Promise<void>; done(): Promise<Blob | null>; bytes: number; files: number }
const LIMIT = 3.9e9;
export function zipSink(): Sink {
  const parts: BlobPart[] = [], dir: { name: Uint8Array; crc: number; size: number; at: number }[] = []; let at = 0; const enc = new TextEncoder(), known = new WeakMap<Blob, number>();
  const head = (e: typeof dir[0], central: boolean) => { const b = new DataView(new ArrayBuffer(central ? 46 : 30)), o = central ? 2 : 0; b.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); if (central) b.setUint16(4, 20, true); b.setUint16(4 + o, 20, true); b.setUint16(6 + o, 0x800, true); b.setUint16(12 + o, 0x5a21, true); b.setUint32(14 + o, e.crc, true); b.setUint32(18 + o, e.size, true); b.setUint32(22 + o, e.size, true); b.setUint16(26 + o, e.name.length, true); if (central) b.setUint32(42, e.at, true); return b.buffer; };
  return { bytes: 0, files: 0,
    async put(path, data) { let crc = known.get(data); if (crc === undefined) { crc = crc32(new Uint8Array(await data.arrayBuffer())); known.set(data, crc); } if (at + data.size > LIMIT || dir.length > 65000) throw new Error('This export is too large for one zip file. Choose a folder, a smaller size or a shorter range.'); const e = { name: enc.encode(path), crc, size: data.size, at }; dir.push(e); parts.push(head(e, false), e.name as BlobPart, data); at += 30 + e.name.length + data.size; this.bytes = at; this.files = dir.length; },
    async done() { let size = 0; for (const e of dir) { parts.push(head(e, true), e.name as BlobPart); size += 46 + e.name.length; } const b = new DataView(new ArrayBuffer(22)); b.setUint32(0, 0x06054b50, true); b.setUint16(8, dir.length, true); b.setUint16(10, dir.length, true); b.setUint32(12, size, true); b.setUint32(16, at, true); return new Blob([...parts, b.buffer], { type: 'application/zip' }); } };
}
export function folderSink(root: FileSystemDirectoryHandle): Sink {
  const dirs = new Map<string, Promise<FileSystemDirectoryHandle>>([['', Promise.resolve(root)]]), open = (p: string): Promise<FileSystemDirectoryHandle> => { let d = dirs.get(p); if (!d) { const i = p.lastIndexOf('/'); d = open(i < 0 ? '' : p.slice(0, i)).then(q => q.getDirectoryHandle(p.slice(i + 1), { create: true })); dirs.set(p, d); } return d; };
  return { bytes: 0, files: 0, async put(path, data) { const i = path.lastIndexOf('/'), d = await open(i < 0 ? '' : path.slice(0, i)), f = await (await d.getFileHandle(path.slice(i + 1), { create: true })).createWritable(); await f.write(data); await f.close(); this.bytes += data.size; this.files++; }, async done() { return null; } };
}
