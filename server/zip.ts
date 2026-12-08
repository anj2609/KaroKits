import { readFileSync, writeFileSync } from "node:fs";

/**
 * Remove entries from a zip file (an .aab is a zip) in plain Node, so it works on Windows,
 * Linux and macOS without the `zip` tool. Entries are copied byte for byte, never recompressed.
 * Returns how many entries were removed. Zip64 archives (over 4 GB) aren't supported.
 */
export function removeZipEntries(file: string, drop: (name: string) => boolean): number {
  const buf = readFileSync(file);
  // end of central directory: the last "PK\x05\x06" within the final 64 KB + 22 bytes
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdStart = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdStart === 0xffffffff) throw new Error("Zip64 archives aren't supported");

  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  let removed = 0;
  let p = cdStart;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Broken zip central directory");
    const flags = buf.readUInt16LE(p + 8);
    const compressed = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localAt = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    const entry = buf.subarray(p, p + 46 + nameLen + extraLen + commentLen);
    p += entry.length;
    if (drop(name)) {
      removed++;
      continue;
    }
    // local header + data (+ data descriptor when bit 3 is set)
    const lName = buf.readUInt16LE(localAt + 26);
    const lExtra = buf.readUInt16LE(localAt + 28);
    let end = localAt + 30 + lName + lExtra + compressed;
    if (flags & 8) end += buf.readUInt32LE(end) === 0x08074b50 ? 16 : 12;
    const local = buf.subarray(localAt, end);
    const c = Buffer.from(entry);
    c.writeUInt32LE(offset, 42);
    locals.push(local);
    central.push(c);
    offset += local.length;
  }
  if (!removed) return 0;
  const cd = Buffer.concat(central);
  const end = Buffer.from(buf.subarray(eocd, eocd + 22 + buf.readUInt16LE(eocd + 20)));
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(file, Buffer.concat([...locals, cd, end]));
  void cdSize;
  return removed;
}
