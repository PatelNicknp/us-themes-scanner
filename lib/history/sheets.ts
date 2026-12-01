import { inflateRawSync } from "zlib";
import { decodeRk, readWorkbookStream } from "../risk/gpr";

/** One cell map per worksheet. Keys are "row:col". */
export function readBiffSheets(stream: Buffer): Map<string, number>[] {
  const sheets: Map<string, number>[] = [];
  let current: Map<string, number> | null = null;
  let pos = 0;
  while (pos + 4 <= stream.length) {
    const id = stream.readUInt16LE(pos);
    const size = stream.readUInt16LE(pos + 2);
    const start = pos + 4;
    const end = start + size;
    if (end > stream.length) break;
    if (id === 0x0809 && size >= 4) {
      const kind = stream.readUInt16LE(start + 2);
      current = kind === 0x0010 ? new Map() : null;
      if (current) sheets.push(current);
    } else if (current && (id === 0x0203 || id === 0x0006) && size >= 14) {
      const row = stream.readUInt16LE(start);
      const col = stream.readUInt16LE(start + 2);
      if (stream.readUInt16LE(start + 6) !== 0xffff) current.set(`${row}:${col}`, stream.readDoubleLE(start + 6));
    } else if (current && id === 0x027e && size >= 10) {
      const row = stream.readUInt16LE(start);
      const col = stream.readUInt16LE(start + 2);
      current.set(`${row}:${col}`, decodeRk(stream.readUInt32LE(start + 6)));
    } else if (current && id === 0x00bd && size >= 6) {
      const row = stream.readUInt16LE(start);
      let col = stream.readUInt16LE(start + 2);
      let cursor = start + 4;
      const last = stream.readUInt16LE(end - 2);
      while (cursor + 6 <= end - 2 && col <= last) {
        current.set(`${row}:${col}`, decodeRk(stream.readUInt32LE(cursor + 2)));
        cursor += 6;
        col += 1;
      }
    }
    pos = end;
  }
  return sheets;
}

export function readBiffWorkbook(buf: Buffer): Map<string, number>[] {
  return readBiffSheets(readWorkbookStream(buf));
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

export function unzip(buf: Buffer): ZipEntry[] {
  const out: ZipEntry[] = [];
  let pos = 0;
  while (pos + 30 <= buf.length && buf.readUInt32LE(pos) === 0x04034b50) {
    const method = buf.readUInt16LE(pos + 8);
    const compressed = buf.readUInt32LE(pos + 18);
    const nameLen = buf.readUInt16LE(pos + 26);
    const extraLen = buf.readUInt16LE(pos + 28);
    const name = buf.toString("utf8", pos + 30, pos + 30 + nameLen);
    const dataStart = pos + 30 + nameLen + extraLen;
    const raw = buf.subarray(dataStart, dataStart + compressed);
    const data = method === 0 ? Buffer.from(raw) : inflateRawSync(raw);
    out.push({ name, data });
    pos = dataStart + compressed;
  }
  return out;
}

/** First worksheet of a simple xlsx file, as rows of strings and numbers. */
export function readXlsxRows(buf: Buffer): (string | number | null)[][] {
  const files = new Map(unzip(buf).map((entry) => [entry.name, entry.data]));
  const shared = parseSharedStrings(files.get("xl/sharedStrings.xml"));
  const sheet = files.get("xl/worksheets/sheet1.xml");
  if (!sheet) throw new Error("The spreadsheet had no sheet.");
  return parseSheet(sheet.toString("utf8"), shared);
}

function parseSharedStrings(xml: Buffer | undefined): string[] {
  if (!xml) return [];
  const text = xml.toString("utf8");
  const out: string[] = [];
  const parts = text.split(/<si\b[^>]*>/);
  for (let i = 1; i < parts.length; i++) {
    const body = parts[i].split("</si>")[0] ?? "";
    const bits = [...body.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((match) => decodeXml(match[1]));
    out.push(bits.join(""));
  }
  return out;
}

function parseSheet(xml: string, shared: string[]): (string | number | null)[][] {
  const rows: (string | number | null)[][] = [];
  const chunks = xml.split(/<row\b[^>]*>/);
  for (let i = 1; i < chunks.length; i++) {
    const body = chunks[i].split("</row>")[0] ?? "";
    const row: (string | number | null)[] = [];
    const cells = body.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g);
    for (const cell of cells) {
      const attrs = cell[1];
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? "A";
      const col = columnIndex(ref);
      const type = /t="([^"]+)"/.exec(attrs)?.[1];
      const raw = /<v>([^<]*)<\/v>/.exec(cell[2])?.[1];
      let value: string | number | null = null;
      if (raw != null) {
        if (type === "s") value = shared[Number(raw)] ?? null;
        else if (type === "str") value = decodeXml(raw);
        else {
          const num = Number(raw);
          value = Number.isFinite(num) ? num : raw;
        }
      }
      while (row.length < col) row.push(null);
      row[col] = value;
    }
    rows.push(row);
  }
  return rows;
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const char of letters) n = n * 26 + (char.charCodeAt(0) - 64);
  return n - 1;
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}
