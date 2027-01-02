const test = require("node:test");
const assert = require("node:assert/strict");
const { deflateRawSync } = require("node:zlib");

const DOCX_XML = Buffer.from("word/document.xml");

function docxWithDocument(xml) {
  const compressed = deflateRawSync(Buffer.from(xml));
  const local = Buffer.alloc(30 + DOCX_XML.length + compressed.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt16LE(DOCX_XML.length, 26);
  DOCX_XML.copy(local, 30);
  compressed.copy(local, 30 + DOCX_XML.length);

  const central = Buffer.alloc(46 + DOCX_XML.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt16LE(DOCX_XML.length, 28);
  DOCX_XML.copy(central, 46);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length, 16);

  return Buffer.concat([local, central, eocd]);
}

function uploadedDocx(bytes) {
  return {
    name: "resume.docx",
    size: bytes.length,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
}

test("imports a normal deflated .docx document", async () => {
  const { extract } = await import("../web/src/lib/resume-import.js");
  const file = uploadedDocx(docxWithDocument("<w:document><w:p><w:t>Engineer</w:t></w:p></w:document>"));

  assert.equal(await extract(file), "Engineer");
});

test("rejects a .docx whose document expands beyond 20 MB", async () => {
  const { extract } = await import("../web/src/lib/resume-import.js");
  const xml = `<w:document>${"A".repeat(20 * 1024 * 1024)}</w:document>`;
  const file = uploadedDocx(docxWithDocument(xml));

  await assert.rejects(extract(file), /expands to more than 20 MB/);
});
