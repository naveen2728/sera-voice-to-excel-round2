"use strict";

// Write the small, uncompressed Open XML package used by mobile trackers.
const SeraExcel = (() => {
  const encoder = new TextEncoder();
  const contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const sheets = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const crcTable = Uint32Array.from({length: 256}, (_, byte) => {
    for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
    return byte;
  });

  function xml(value) {
    return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
      .replace(/_x[\da-f]{4}_/gi, code => "_x005F_" + code.slice(1))
      .replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
      })[character]);
  }

  function zip(files) {
    const contents = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const [path, value] of Object.entries(files)) {
      const name = encoder.encode(path);
      const data = encoder.encode(declaration + value);
      let checksum = 0xffffffff;
      for (const byte of data) checksum = (checksum >>> 8) ^ crcTable[(checksum ^ byte) & 255];
      checksum ^= 0xffffffff;

      const entry = new DataView(new ArrayBuffer(30));
      entry.setUint32(0, 0x04034b50, true);
      entry.setUint16(4, 20, true);
      entry.setUint16(12, 33, true);
      entry.setUint32(14, checksum, true);
      entry.setUint32(18, data.length, true);
      entry.setUint32(22, data.length, true);
      entry.setUint16(26, name.length, true);
      contents.push(entry.buffer, name, data);

      const record = new DataView(new ArrayBuffer(46));
      record.setUint32(0, 0x02014b50, true);
      record.setUint16(4, 20, true);
      new Uint8Array(record.buffer).set(new Uint8Array(entry.buffer, 4, 26), 6);
      record.setUint32(42, offset, true);
      directory.push(record.buffer, name);
      directorySize += record.byteLength + name.length;
      offset += entry.byteLength + name.length + data.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, directory.length / 2, true);
    end.setUint16(10, directory.length / 2, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...contents, ...directory, end.buffer], {type: contentType});
  }

  function cell(value, column, row, kind) {
    if (value == null) return "";
    const reference = String.fromCharCode(65 + column) + row;
    const opening = '<c r="' + reference + '"';
    if (kind === "text" || kind === "header") {
      const style = kind === "header" ? ' s="3"' : "";
      return opening + style + ' t="inlineStr"><is><t xml:space="preserve">' + xml(value) + "</t></is></c>";
    }
    if (kind === "date") {
      const days = Date.parse(value) / 86400000 + 25569;
      const serial = days < 61 ? days - 1 : days;
      return opening + ' s="1"><v>' + serial + "</v></c>";
    }
    return opening + (kind === "money" ? ' s="2"' : "") + "><v>" + value + "</v></c>";
  }

  function workbook(plan, rows) {
    const header = plan.columns.map((column, index) => cell(column.name, index, 1, "header")).join("");
    const data = rows.map(({values}, index) => {
      const rowNumber = index + 2;
      const cells = plan.columns.map((column, position) => cell(values[position], position, rowNumber, column.kind));
      return '<row r="' + rowNumber + '">' + cells.join("") + "</row>";
    }).join("");
    const widths = plan.columns.map((column, index) => {
      const width = Math.max(15, Math.min(40, column.name.length + 5));
      return '<col min="' + (index + 1) + '" max="' + (index + 1) + '" width="' + width + '" customWidth="1"/>';
    }).join("");

    return zip({
      "[Content_Types].xml":
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="' + contentType + '.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      "_rels/.rels":
        '<Relationships xmlns="' + packageRelationships + '"><Relationship Id="rId1" Type="' +
        relationships + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      "xl/workbook.xml":
        '<workbook xmlns="' + sheets + '" xmlns:r="' + relationships + '"><sheets><sheet name="' +
        xml(plan.sheet) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships xmlns="' + packageRelationships + '"><Relationship Id="rId1" Type="' + relationships +
        '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' +
        relationships + '/styles" Target="styles.xml"/></Relationships>',
      "xl/styles.xml":
        '<styleSheet xmlns="' + sheets + '"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/>' +
        '<numFmt numFmtId="165" formatCode="&quot;₹&quot;#,##0.00"/></numFmts>' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/>' +
        '<sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF153A2E"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      "xl/worksheets/sheet1.xml":
        '<worksheet xmlns="' + sheets + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" ' +
        'topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' +
        widths + '</cols><sheetData><row r="1">' + header + "</row>" + data + "</sheetData></worksheet>",
    });
  }

  return {workbook};
})();
