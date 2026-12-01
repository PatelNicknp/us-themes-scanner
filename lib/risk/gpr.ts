import type { Point } from "./types";

const ENDOFCHAIN = 0xfffffffe;

/** Excel day count to YYYY-MM-DD. Modern dates use the 1899-12-30 epoch. */
export function excelSerialToIso(serial: number): string {
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86_400_000;
  return new Date(utc).toISOString().slice(0, 10);
}

export function decodeRk(value: number): number {
  let num: number;
  if (value & 2) {
    num = value >> 2;
  } else {
    const buf = Buffer.alloc(8);
    buf.writeUInt32LE(value & 0xfffffffc, 4);
    num = buf.readDoubleLE(0);
  }
  if (value & 1) num /= 100;
  return num;
}

/** Pull numeric cells out of a BIFF8 worksheet stream. */
export function readBiffNumbers(stream: Buffer): Map<string, number> {
  const cells = new Map<string, number>();
  let pos = 0;
  while (pos + 4 <= stream.length) {
    const id = stream.readUInt16LE(pos);
    const size = stream.readUInt16LE(pos + 2);
    const start = pos + 4;
    const end = start + size;
    if (end > stream.length) break;
    if (id === 0x0203 && size >= 14) {
      const row = stream.readUInt16LE(start);
      const col = stream.readUInt16LE(start + 2);
      cells.set(`${row}:${col}`, stream.readDoubleLE(start + 6));
    } else if (id === 0x027e && size >= 10) {
      const row = stream.readUInt16LE(start);
      const col = stream.readUInt16LE(start + 2);
      cells.set(`${row}:${col}`, decodeRk(stream.readUInt32LE(start + 6)));
    } else if (id === 0x00bd && size >= 6) {
      const row = stream.readUInt16LE(start);
      let col = stream.readUInt16LE(start + 2);
      let cursor = start + 4;
      const last = stream.readUInt16LE(end - 2);
      while (cursor + 6 <= end - 2 && col <= last) {
        cells.set(`${row}:${col}`, decodeRk(stream.readUInt32LE(cursor + 2)));
        cursor += 6;
        col += 1;
      }
    }
    pos = end;
  }
  return cells;
}

function sectorOffset(sector: number, sectorSize: number): number {
  return (sector + 1) * sectorSize;
}

function readChain(buf: Buffer, fat: number[], start: number, sectorSize: number, size?: number): Buffer {
  const chunks: Buffer[] = [];
  let sector = start;
  let guard = 0;
  const limit = size == null ? Number.POSITIVE_INFINITY : size + sectorSize;
  while (sector < 0xfffffffc && chunks.length * sectorSize < limit && guard < 200_000) {
    const offset = sectorOffset(sector, sectorSize);
    if (offset < 0 || offset + sectorSize > buf.length) break;
    chunks.push(buf.subarray(offset, offset + sectorSize));
    const next = fat[sector];
    if (next === undefined || next === sector) break;
    sector = next;
    guard += 1;
  }
  const joined = Buffer.concat(chunks);
  return size == null ? joined : joined.subarray(0, size);
}

function entryName(entry: Buffer): string {
  const bytes = entry.readUInt16LE(0x40);
  const chars = Math.max(0, Math.floor(bytes / 2) - 1);
  return entry.toString("utf16le", 0, chars * 2).replace(/\0/g, "");
}

export function readWorkbookStream(buf: Buffer): Buffer {
  if (buf.length < 512 || buf.readUInt32LE(0) !== 0xe011cfd0) {
    throw new Error("The geopolitical risk file was not a workbook.");
  }
  const sectorSize = 1 << buf.readUInt16LE(0x1e);
  const fatCount = buf.readUInt32LE(0x2c);
  const dirStart = buf.readUInt32LE(0x30);
  const difat: number[] = [];
  for (let i = 0; i < 109 && difat.length < fatCount; i++) {
    const sector = buf.readUInt32LE(0x4c + i * 4);
    if (sector >= 0xfffffffc) break;
    difat.push(sector);
  }
  let difatSector = buf.readUInt32LE(0x44);
  let guard = 0;
  while (difat.length < fatCount && difatSector < 0xfffffffc && guard < 64) {
    const offset = sectorOffset(difatSector, sectorSize);
    const entries = sectorSize / 4 - 1;
    for (let i = 0; i < entries && difat.length < fatCount; i++) {
      const sector = buf.readUInt32LE(offset + i * 4);
      if (sector < 0xfffffffc) difat.push(sector);
    }
    difatSector = buf.readUInt32LE(offset + sectorSize - 4);
    guard += 1;
  }
  const fat: number[] = [];
  for (const sector of difat) {
    const offset = sectorOffset(sector, sectorSize);
    for (let i = 0; i < sectorSize / 4; i++) fat.push(buf.readUInt32LE(offset + i * 4));
  }
  const directory = readChain(buf, fat, dirStart, sectorSize);
  for (let offset = 0; offset + 128 <= directory.length; offset += 128) {
    const entry = directory.subarray(offset, offset + 128);
    const name = entryName(entry);
    if (name !== "Workbook" && name !== "Book") continue;
    const start = entry.readUInt32LE(0x74);
    const size = entry.readUInt32LE(0x78);
    if (size < 4096 && start !== ENDOFCHAIN) {
      throw new Error("The geopolitical risk workbook was smaller than expected.");
    }
    return readChain(buf, fat, start, sectorSize, size);
  }
  throw new Error("The geopolitical risk workbook had no sheet.");
}

/**
 * Monthly GPR index from the Caldara–Iacoviello workbook.
 * Column A is the month, column B is GPR, and column E (GPRH) fills the years before GPR itself starts.
 */
export function parseGprWorkbook(buf: Buffer): Point[] {
  const cells = readBiffNumbers(readWorkbookStream(buf));
  const byRow = new Map<number, { month?: number; gpr?: number; historical?: number }>();
  for (const [key, value] of cells) {
    const [rowText, colText] = key.split(":");
    const row = Number(rowText);
    const col = Number(colText);
    if (col !== 0 && col !== 1 && col !== 4) continue;
    const cell = byRow.get(row) ?? {};
    if (col === 0) cell.month = value;
    else if (col === 1) cell.gpr = value;
    else cell.historical = value;
    byRow.set(row, cell);
  }
  const points: Point[] = [];
  for (const cell of byRow.values()) {
    const level = cell.gpr ?? cell.historical;
    if (cell.month == null || level == null) continue;
    if (cell.month < 1 || cell.month > 80_000 || !Number.isFinite(level)) continue;
    points.push({ date: excelSerialToIso(cell.month), value: level });
  }
  points.sort((a, b) => a.date.localeCompare(b.date));
  if (points.length < 24) throw new Error("The geopolitical risk file did not include a usable history.");
  return points;
}
