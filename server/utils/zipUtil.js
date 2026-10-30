/**
 * Zero-dependency Native ZIP Archive Builder
 * Built using Node.js built-in 'zlib' and 'fs' modules.
 * Generates standard PKZIP 2.0 archives compatible with Windows Explorer, macOS Finder, Linux unzip, etc.
 */

const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

// Precomputed CRC32 Lookup Table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c;
}

function calculateCRC32(buffer) {
  let crc = 0 ^ (-1);
  for (let i = 0; i < buffer.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xFF];
  }
  return (crc ^ (-1)) >>> 0;
}

// Convert JS Date to DOS Date/Time (2 bytes each)
function getDosDateTime(date = new Date()) {
  const d = (date instanceof Date && !isNaN(date.getTime())) ? date : new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2));
  const dateVal = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date: dateVal };
}

/**
 * Creates a valid ZIP buffer from an array of file entries.
 *
 * @param {Array<{path: string, content?: Buffer|string, diskPath?: string, mtime?: Date}>} files
 * @returns {Buffer} ZIP file buffer
 */
function createZipBuffer(files = []) {
  const entries = [];
  const parts = [];
  let currentOffset = 0;

  for (const item of files) {
    let content = Buffer.alloc(0);
    let mtime = item.mtime || new Date();

    if (item.diskPath) {
      if (fs.existsSync(item.diskPath)) {
        try {
          content = fs.readFileSync(item.diskPath);
          const stat = fs.statSync(item.diskPath);
          mtime = stat.mtime;
        } catch (e) {
          console.warn(`[zipUtil] Could not read file: ${item.diskPath}`, e.message);
          continue;
        }
      } else {
        // Skip missing files gracefully
        continue;
      }
    } else if (item.content !== undefined) {
      content = Buffer.isBuffer(item.content) ? item.content : Buffer.from(String(item.content), 'utf8');
    }

    // Normalize path with forward slashes, trim leading slashes
    const zipPath = item.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuffer = Buffer.from(zipPath, 'utf8');

    // Compress content using Deflate
    const compressedData = content.length > 0 ? zlib.deflateRawSync(content) : Buffer.alloc(0);
    const crc = calculateCRC32(content);
    const { time: dosTime, date: dosDate } = getDosDateTime(mtime);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30 + nameBuffer.length);
    localHeader.writeUInt32LE(0x04034b50, 0);          // Signature
    localHeader.writeUInt16LE(20, 4);                  // Version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6);              // General purpose flag (Bit 11: UTF-8 filename)
    localHeader.writeUInt16LE(8, 8);                   // Compression method (8 = Deflate)
    localHeader.writeUInt16LE(dosTime, 10);            // DOS Last Mod Time
    localHeader.writeUInt16LE(dosDate, 12);            // DOS Last Mod Date
    localHeader.writeUInt32LE(crc, 14);                // CRC-32
    localHeader.writeUInt32LE(compressedData.length, 18); // Compressed size
    localHeader.writeUInt32LE(content.length, 22);     // Uncompressed size
    localHeader.writeUInt16LE(nameBuffer.length, 26);  // Filename length
    localHeader.writeUInt16LE(0, 28);                  // Extra field length
    nameBuffer.copy(localHeader, 30);

    entries.push({
      nameBuffer,
      dosTime,
      dosDate,
      crc,
      compressedLen: compressedData.length,
      uncompressedLen: content.length,
      offset: currentOffset
    });

    parts.push(localHeader);
    if (compressedData.length > 0) {
      parts.push(compressedData);
    }
    currentOffset += localHeader.length + compressedData.length;
  }

  // Central Directory Records
  const centralDirStart = currentOffset;
  let centralDirSize = 0;

  for (const entry of entries) {
    const cdHeader = Buffer.alloc(46 + entry.nameBuffer.length);
    cdHeader.writeUInt32LE(0x02014b50, 0);             // Central Directory Signature
    cdHeader.writeUInt16LE(20, 4);                     // Version made by
    cdHeader.writeUInt16LE(20, 6);                     // Version needed
    cdHeader.writeUInt16LE(0x0800, 8);                 // Bit 11 UTF-8
    cdHeader.writeUInt16LE(8, 10);                     // Compression method
    cdHeader.writeUInt16LE(entry.dosTime, 12);         // DOS Time
    cdHeader.writeUInt16LE(entry.dosDate, 14);         // DOS Date
    cdHeader.writeUInt32LE(entry.crc, 16);             // CRC-32
    cdHeader.writeUInt32LE(entry.compressedLen, 20);   // Compressed size
    cdHeader.writeUInt32LE(entry.uncompressedLen, 24); // Uncompressed size
    cdHeader.writeUInt16LE(entry.nameBuffer.length, 28);// Filename length
    cdHeader.writeUInt16LE(0, 30);                     // Extra field length
    cdHeader.writeUInt16LE(0, 32);                     // Comment length
    cdHeader.writeUInt16LE(0, 34);                     // Disk number
    cdHeader.writeUInt16LE(0, 36);                     // Internal attributes
    cdHeader.writeUInt32LE(0, 38);                     // External attributes
    cdHeader.writeUInt32LE(entry.offset, 42);          // Relative offset of local header
    entry.nameBuffer.copy(cdHeader, 46);

    parts.push(cdHeader);
    centralDirSize += cdHeader.length;
  }

  // End of Central Directory (EOCD) Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);                   // EOCD Signature
  eocd.writeUInt16LE(0, 4);                            // Disk number
  eocd.writeUInt16LE(0, 6);                            // Disk with central dir
  eocd.writeUInt16LE(entries.length, 8);               // Entries on this disk
  eocd.writeUInt16LE(entries.length, 10);              // Total entries
  eocd.writeUInt32LE(centralDirSize, 12);              // Central directory size
  eocd.writeUInt32LE(centralDirStart, 16);             // Offset of central directory
  eocd.writeUInt16LE(0, 20);                           // Comment length
  parts.push(eocd);

  return Buffer.concat(parts);
}

module.exports = {
  createZipBuffer
};

