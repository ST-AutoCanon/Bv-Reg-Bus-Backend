import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const DOCX_DEBUG = true;
const TABLE_IDENTIFIER = "T6";
const TABLE_LABEL = "Table 6";
const CLAUSE_PREFIX = "E";

/* -------------------------------------------------------------------------- */
/* XML / NORMALIZATION HELPERS                                                */
/* -------------------------------------------------------------------------- */

const escapeXml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const decodeXml = (value) =>
  String(value ?? "").replace(
    /&amp;|&lt;|&gt;|&quot;|&apos;|&#39;|&#(\d+);|&#x([0-9a-f]+);/gi,
    (entity, decimalCode, hexCode) => {
      switch (entity.toLowerCase()) {
        case "&amp;": return "&";
        case "&lt;": return "<";
        case "&gt;": return ">";
        case "&quot;": return '"';
        case "&apos;":
        case "&#39;": return "'";
        default:
          try {
            if (decimalCode !== undefined) return String.fromCodePoint(Number(decimalCode));
            if (hexCode !== undefined) return String.fromCodePoint(parseInt(hexCode, 16));
          } catch {
            return entity;
          }
          return entity;
      }
    },
  );

const normalizeText = (value) =>
  decodeXml(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/\u2002|\u2003|\u2009|\u200a/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const normalizeClauseNumber = (value) =>
  String(value ?? "").trim().replace(/\s+/g, "").toUpperCase();

const getClauseNumbers = (value) =>
  value === undefined || value === null
    ? []
    : String(value).split(",").map(normalizeClauseNumber).filter(Boolean);

const stripXml = (xml) =>
  decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, " ")
      .replace(/<w:cr\b[^>]*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\u00a0/g, " ")
    .trim();

const normalizeTableIdentifier = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/^TABLE/, "")
    .replace(/[\s_-]/g, "")
    .replace(/-PART\d+$/, "");

const isTargetTable = (value) => {
  const normalized = normalizeTableIdentifier(value);
  return normalized === TABLE_IDENTIFIER ||
    normalized === TABLE_IDENTIFIER.replace(/^T/, "");
};

/* -------------------------------------------------------------------------- */
/* DOCX ROW / CELL PARSING                                                    */
/* -------------------------------------------------------------------------- */

const getRows = (documentXml) =>
  [...String(documentXml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];

const getCells = (rowXml) =>
  [...String(rowXml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];

const getCellText = (cellXml) => normalizeText(stripXml(cellXml));

const extractClauseNumber = (value) => {
  const text = String(value ?? "").trim().replace(/\s+/g, "");
  const match = text.match(/^(?:\[)?([DE]?\d+(?:\.\d+)+)(?:\])?$/i);
  return match ? normalizeClauseNumber(match[1]) : "";
};

const getRowInfo = (rowXml) => {
  const cells = getCells(rowXml);
  if (cells.length < 2) return null;

  const firstCellText = stripXml(cells[0][0]);
  const secondCellText = stripXml(cells[1][0]);
  const clauseNumber = extractClauseNumber(firstCellText);

  if (!firstCellText.trim() && !secondCellText.trim()) return null;

  return {
    clauseNumber,
    serialNumber: normalizeText(firstCellText),
    label: normalizeText(secondCellText),
    cellCount: cells.length,
  };
};

/* -------------------------------------------------------------------------- */
/* TABLE DATA / VALUE HELPERS                                                 */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (
    tableData?.data &&
    typeof tableData.data === "object" &&
    !Array.isArray(tableData.data)
  ) return tableData.data;

  return {};
};

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const ANSWER_VALUE_KEYS = [
  "value", "answer", "text", "selectedValue", "displayValue",
];

const getActualValue = (value, depth = 0) => {
  if (depth > 20 || value === undefined || value === null) return undefined;

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    if (typeof value === "string" && !value.trim()) return undefined;
    if (typeof value === "number" && !Number.isFinite(value)) return undefined;
    return value;
  }

  if (Array.isArray(value)) {
    const extracted = value
      .map((item) => getActualValue(item, depth + 1))
      .filter((item) => item !== undefined);
    return extracted.length ? extracted : undefined;
  }

  if (!isPlainObject(value)) return undefined;

  for (const answerKey of ANSWER_VALUE_KEYS) {
    const matchingKey = Object.keys(value).find(
      (key) => key.toLowerCase() === answerKey.toLowerCase(),
    );
    if (!matchingKey) continue;

    const extracted = getActualValue(value[matchingKey], depth + 1);
    if (extracted !== undefined) return extracted;
  }

  return undefined;
};

const hasValue = (value) => getActualValue(value) !== undefined;

const formatValue = (value) => {
  const actualValue = getActualValue(value);
  if (actualValue === undefined) return "";
  if (typeof actualValue === "boolean") return actualValue ? "Yes" : "No";
  if (typeof actualValue === "string") return actualValue.trim();
  if (typeof actualValue === "number") {
    return Number.isFinite(actualValue) ? String(actualValue) : "";
  }
  if (Array.isArray(actualValue)) {
    return actualValue.map(formatValue).filter(Boolean).join(", ");
  }
  return "";
};

/* -------------------------------------------------------------------------- */
/* APPLY FIELD PREFIX AND SUFFIX                                              */
/* -------------------------------------------------------------------------- */

const formatFieldValue = (value, field = {}) => {
  const actualValue = getActualValue(value);

  if (actualValue === undefined) {
    return "";
  }

  const formattedValue = formatValue(actualValue);

  if (!formattedValue) {
    return "";
  }

  const prefix = String(field.prefix ?? "");
  const suffix = String(field.suffix ?? "");

  const prefixText = prefix
    ? `${prefix}${/\s$/.test(prefix) ? "" : " "}`
    : "";

  const suffixText = suffix
    ? `${/^\s/.test(suffix) ? "" : " "}${suffix}`
    : "";

  return `${prefixText}${formattedValue}${suffixText}`;
};

const findValueByFieldName = (object, fieldName, path = "data", depth = 0) => {
  if (
    object === null ||
    object === undefined ||
    !fieldName ||
    typeof object !== "object" ||
    depth > 30
  ) return undefined;

  const target = String(fieldName).trim().toLowerCase();

  if (Array.isArray(object)) {
    for (let index = 0; index < object.length; index++) {
      const found = findValueByFieldName(
        object[index], fieldName, `${path}[${index}]`, depth + 1,
      );
      if (found !== undefined) return found;
    }
    return undefined;
  }

  for (const [key, rawValue] of Object.entries(object)) {
    if (key.trim().toLowerCase() !== target) continue;

    const actualValue = getActualValue(rawValue);
    if (DOCX_DEBUG) {
      console.log(`[DOCX][${TABLE_IDENTIFIER}][FIELD MATCH]`, {
        fieldName,
        path: `${path}.${key}`,
        extractedValue: actualValue,
      });
    }
    return actualValue;
  }

  for (const [key, value] of Object.entries(object)) {
    if (value === null || typeof value !== "object") continue;
    const found = findValueByFieldName(
      value, fieldName, `${path}.${key}`, depth + 1,
    );
    if (found !== undefined) return found;
  }

  return undefined;
};

/* -------------------------------------------------------------------------- */
/* FIELD DEFINITIONS / CLAUSE MAP                                             */
/* -------------------------------------------------------------------------- */

const normalizeFieldDefinition = (field) => {
  if (!field || typeof field !== "object") return null;

  const clauseNumbers = getClauseNumbers(field.clauseNumber);
  if (!clauseNumbers.length) return null;

  return {
    ...field,
    clauseNumbers,
    name: field.name ? String(field.name).trim() : "",
    label: field.label ? String(field.label).trim() : "",
    tables: Array.isArray(field.tables)
      ? field.tables.map((table) => String(table).trim())
      : [],
  };
};

const createClauseFieldMap = (fields = []) => {
  const map = new Map();

  for (const rawField of fields) {
    const field = normalizeFieldDefinition(rawField);
    if (!field || !field.name) continue;

    for (let index = 0; index < field.tables.length; index++) {
      const fieldTable = field.tables[index];
      if (!isTargetTable(fieldTable)) continue;

      const clauseNumber = field.clauseNumbers[index];
      if (!clauseNumber) {
        console.warn(`[DOCX][${TABLE_IDENTIFIER}][MISSING CLAUSE]`, field.name);
        continue;
      }

      const normalizedClause = normalizeClauseNumber(clauseNumber);
      const existing = map.get(normalizedClause);

      if (existing && existing.name !== field.name) {
        console.warn(`[DOCX][${TABLE_IDENTIFIER}][DUPLICATE MAPPING]`, {
          clause: normalizedClause,
          existingField: existing.name,
          newField: field.name,
        });
        continue;
      }

      map.set(normalizedClause, field);
    }
  }

  console.log(`[DOCX][${TABLE_IDENTIFIER}][MAPPING SUMMARY]`, {
    totalMappings: map.size,
  });

  return map;
};

const getValueForClause = ({ tableData, clauseNumber, clauseFieldMap }) => {
  const field = clauseFieldMap.get(normalizeClauseNumber(clauseNumber));
  if (!field) return undefined;

  const rawValue = findValueByFieldName(
    getRawDataObject(tableData),
    field.name,
  );
  const value = getActualValue(rawValue);

  if (!hasValue(value)) return undefined;
  return value;
};

/* -------------------------------------------------------------------------- */
/* WRITE VALUE INTO LAST CELL                                                 */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (existingParagraph, value) => {
  const printableValue = formatValue(value);
  const text = escapeXml(printableValue);
  const pPr =
    existingParagraph?.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] || "";
  const runMatch = existingParagraph?.match(/<w:r\b[\s\S]*?<\/w:r>/);
  const rPr =
    runMatch?.[0]?.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] || "";

  return (
    `<w:p>${pPr}<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`
  );
};

const setLastCellValue = (rowXml, value) => {
  const cells = getCells(rowXml);
  if (!cells.length) return rowXml;

  const lastCell = cells[cells.length - 1][0];
  const openingTag = lastCell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";
  const tcPr = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] || "";
  const existingParagraph =
    lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";
  const newCell =
    `${openingTag}${tcPr}${createValueParagraph(existingParagraph, value)}</w:tc>`;
  const index = rowXml.lastIndexOf(lastCell);

  if (index === -1) return rowXml;
  return rowXml.slice(0, index) + newCell +
    rowXml.slice(index + lastCell.length);
};

/* -------------------------------------------------------------------------- */
/* PATCH DOCUMENT XML                                                         */
/* -------------------------------------------------------------------------- */

const patchDocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);
  let updatedXml = documentXml;
  let mappedRows = 0;
  let populatedRows = 0;
  let emptyRows = 0;
  let unmappedRows = 0;

  const clauseFieldMap = createClauseFieldMap(fields);

  if (DOCX_DEBUG) {
    console.log(`[DOCX][${TABLE_IDENTIFIER}][TEMPLATE ROWS]`,
      rows.map((match) => {
        const info = getRowInfo(match[0]);
        return info?.clauseNumber
          ? { clause: info.clauseNumber, label: info.label, cells: info.cellCount }
          : null;
      }).filter(Boolean),
    );
  }

  // Work bottom-to-top so replacements do not invalidate earlier offsets.
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowXml = rows[index][0];
    const rowOffset = rows[index].index;
    const info = getRowInfo(rowXml);

    if (!info?.clauseNumber || info.cellCount < 2) continue;

    const field = clauseFieldMap.get(info.clauseNumber);
    if (!field) {
      unmappedRows++;
      continue;
    }

    mappedRows++;
    const value = getValueForClause({
      tableData,
      clauseNumber: info.clauseNumber,
      clauseFieldMap,
    });
   const printableValue = formatFieldValue(value, field);
    const updatedRow = setLastCellValue(rowXml, printableValue);

    if (updatedRow !== rowXml) {
      updatedXml =
        updatedXml.slice(0, rowOffset) +
        updatedRow +
        updatedXml.slice(rowOffset + rowXml.length);
    }

    if (printableValue) {
      populatedRows++;
      if (DOCX_DEBUG) {
        console.log(`[DOCX][${TABLE_IDENTIFIER}][POPULATED]`, {
          clause: info.clauseNumber,
          field: field.name,
          value: printableValue,
        });
      }
    } else {
      emptyRows++;
    }
  }

  console.log(`[DOCX][${TABLE_IDENTIFIER}][SUMMARY]`, {
    templateRows: rows.length,
    mappings: clauseFieldMap.size,
    mappedRows,
    populatedRows,
    rowsWithoutValues: emptyRows,
    unmappedRows,
  });

  return updatedXml;
};


const removeTrailingPageBreaks = (xml) => {
  return xml.replace(
    /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<w:br\b[^>]*w:type=["']page["'][^>]*\/?>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>(?=\s*(?:<w:sectPr\b|<\/w:body>))/g,
    (paragraph) => {
      const text = stripXml(
        paragraph.replace(/<w:br\b[^>]*\/?>/g, "")
      );

      return text ? paragraph : "";
    }
  );
};

/* -------------------------------------------------------------------------- */
/* RENDER DOCX                                                                */
/* -------------------------------------------------------------------------- */

export const renderTable6Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error(`${TABLE_LABEL} DOCX template is missing.`);
  }
  if (!tableData) {
    throw new Error(`No ${TABLE_LABEL} data found for this submission.`);
  }
  if (!submissionId) {
    throw new Error("Submission ID is required.");
  }
  if (!Array.isArray(fields)) {
    throw new Error("Field definitions must be an array.");
  }

  if (
    tableData.submissionId &&
    String(tableData.submissionId) !== String(submissionId)
  ) {
    throw new Error(
      `${TABLE_LABEL} data does not belong to submission ${submissionId}.`,
    );
  }

  if (DOCX_DEBUG) {
    console.log(`[DOCX][${TABLE_IDENTIFIER}][RENDER START]`, {
      submissionId,
      fieldsCount: fields.length,
      tableIdentifier: TABLE_IDENTIFIER,
      tableDataKeys: Object.keys(tableData),
      dataKeys: Object.keys(getRawDataObject(tableData)),
    });
  }

  const zip = await JSZip.loadAsync(templateBuffer);
  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error(
      `Invalid ${TABLE_LABEL} DOCX template: word/document.xml not found.`,
    );
  }

  const documentXml = await documentFile.async("string");
  const updatedDocumentXml = patchDocumentXml({
    documentXml,
    tableData,
    fields,
  });

  // Remove trailing explicit page breaks.
updatedDocumentXml = removeTrailingPageBreaks(updatedDocumentXml);

  zip.file("word/document.xml", updatedDocumentXml);

  const outputBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  if (DOCX_DEBUG) {
    console.log(`[DOCX][${TABLE_IDENTIFIER}][RENDER COMPLETE]`, {
      submissionId,
      outputBytes: outputBuffer.length,
    });
  }

  return outputBuffer;
};