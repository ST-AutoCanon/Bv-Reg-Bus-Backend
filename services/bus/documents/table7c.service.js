import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const DOCX_DEBUG = true;
const TABLE_IDENTIFIER = "T7C";

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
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
        case "&amp;":
          return "&";
        case "&lt;":
          return "<";
        case "&gt;":
          return ">";
        case "&quot;":
          return '"';
        case "&apos;":
        case "&#39;":
          return "'";
        default:
          try {
            if (decimalCode !== undefined) {
              return String.fromCodePoint(Number(decimalCode));
            }
            if (hexCode !== undefined) {
              return String.fromCodePoint(parseInt(hexCode, 16));
            }
          } catch {
            return entity;
          }
          return entity;
      }
    },
  );

const stripXml = (xml) =>
  decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, " ")
      .replace(/<w:cr\b[^>]*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const normalizeText = (value) =>
  decodeXml(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/\u2002|\u2003|\u2009|\u200a/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const normalizeClauseNumber = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();

const getClauseNumbers = (value) =>
  value === undefined || value === null
    ? []
    : String(value).split(",").map(normalizeClauseNumber).filter(Boolean);

const getRows = (documentXml) => [
  ...String(documentXml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g),
];

const getCells = (rowXml) => [
  ...String(rowXml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g),
];

const getCellText = (cellXml) => normalizeText(stripXml(cellXml));

/* -------------------------------------------------------------------------- */
/* TABLE DATA / VALUE HELPERS                                                 */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (!tableData) return {};

  if (
    tableData.data &&
    typeof tableData.data === "object" &&
    !Array.isArray(tableData.data)
  ) {
    return tableData.data;
  }

  return {};
};

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const debugValue = (value, maxLength = 1200) => {
  let result;

  try {
    result = JSON.stringify(value, null, 2);
  } catch {
    result = String(value);
  }

  if (result === undefined) result = String(value);

  return result.length > maxLength
    ? `${result.slice(0, maxLength)}... [truncated]`
    : result;
};

const ANSWER_VALUE_KEYS = [
  "value",
  "answer",
  "text",
  "selectedValue",
  "displayValue",
];

const getActualValue = (value, depth = 0) => {
  if (depth > 20 || value === undefined || value === null) {
    return undefined;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    if (typeof value === "string" && !value.trim()) {
      return undefined;
    }

    if (typeof value === "number" && !Number.isFinite(value)) {
      return undefined;
    }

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

  // Preserve variant objects such as { base, variant1, variant2 }.
  return value;
};

const hasValue = (value) => getActualValue(value) !== undefined;

const formatValue = (value) => {
  const actualValue = getActualValue(value);

  if (actualValue === undefined) return "";

  if (typeof actualValue === "boolean") {
    return actualValue ? "Yes" : "No";
  }

  if (typeof actualValue === "string") {
    return actualValue.trim();
  }

  if (typeof actualValue === "number") {
    return Number.isFinite(actualValue) ? String(actualValue) : "";
  }

  if (Array.isArray(actualValue)) {
    return actualValue.map(formatValue).filter(Boolean).join(", ");
  }

  if (isPlainObject(actualValue)) return "";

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


/* -------------------------------------------------------------------------- */
/* FIND VALUE BY FIELD NAME                                                   */
/* -------------------------------------------------------------------------- */

const findValueByFieldName = (object, fieldName, path = "data", depth = 0) => {
  if (
    object === null ||
    object === undefined ||
    !fieldName ||
    typeof object !== "object" ||
    depth > 30
  ) {
    return undefined;
  }

  const target = String(fieldName).trim().toLowerCase();

  if (Array.isArray(object)) {
    for (let index = 0; index < object.length; index++) {
      const found = findValueByFieldName(
        object[index],
        fieldName,
        `${path}[${index}]`,
        depth + 1,
      );

      if (found !== undefined) return found;
    }

    return undefined;
  }

  for (const [key, rawValue] of Object.entries(object)) {
    if (key.trim().toLowerCase() !== target) continue;

    const actualValue = getActualValue(rawValue);

    if (DOCX_DEBUG) {
      console.log("[DOCX][T7C][FIELD MATCH]", {
        fieldName,
        path: `${path}.${key}`,
        rawValue: debugValue(rawValue),
        extractedValue: debugValue(actualValue),
      });
    }

    return actualValue;
  }

  for (const [key, value] of Object.entries(object)) {
    if (value === null || typeof value !== "object") continue;

    const found = findValueByFieldName(
      value,
      fieldName,
      `${path}.${key}`,
      depth + 1,
    );

    if (found !== undefined) return found;
  }

  return undefined;
};

/* -------------------------------------------------------------------------- */
/* FIELD DEFINITIONS / TABLE 7C MAPPING                                       */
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

const isTable7C = (value) => {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/-\d+$/, "");

  return normalized === TABLE_IDENTIFIER;
};

const createTable7CClauseFieldMap = (fields = []) => {
  const map = new Map();

  for (const field of fields) {
    if (!field?.name || !Array.isArray(field.tables)) continue;

    const clauseNumbers = String(field.clauseNumber ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    for (let i = 0; i < field.tables.length; i++) {
      if (!isTable7C(field.tables[i])) continue;

      const clauseNumber = clauseNumbers[i];

      if (!clauseNumber) continue;

      map.set(clauseNumber.toUpperCase(), field);

      console.log(`[DOCX][T7C][MAPPING] ${clauseNumber} -> ${field.name}`);
    }
  }

  console.log("[DOCX][T7C][MAPPING SUMMARY] Total mappings:", map.size);

  return map;
};

const getValueForClause = ({ tableData, clauseNumber, clauseFieldMap }) => {
  const normalizedClause = normalizeClauseNumber(clauseNumber);
  const field = clauseFieldMap.get(normalizedClause);

  if (!field) {
    console.warn(`[DOCX][T7C][MISSING MAPPING] ${normalizedClause}`);

    return undefined;
  }

  const data = getRawDataObject(tableData);
  const rawValue = findValueByFieldName(data, field.name);
  const value = getActualValue(rawValue);

  if (DOCX_DEBUG) {
    console.log("[DOCX][T7C][LOOKUP RESULT]", {
      clause: normalizedClause,
      fieldName: field.name,
      rawValue: debugValue(rawValue),
      finalValue: debugValue(value),
      hasValue: hasValue(value),
    });
  }

  return hasValue(value) ? value : undefined;
};

/* -------------------------------------------------------------------------- */
/* WORD PARAGRAPH / CELL WRITERS                                              */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (existingParagraph, value) => {
  const text = escapeXml(formatValue(value));

  const pPr = existingParagraph?.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] || "";

  const firstRun = existingParagraph?.match(/<w:r\b[\s\S]*?<\/w:r>/)?.[0];

  const rPr = firstRun?.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] || "";

  return (
    `<w:p>${pPr}` +
    `<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`
  );
};

const replaceCellParagraphs = (cellXml, value) => {
  const openingTag = cellXml.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";

  const tcPr = cellXml.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] || "";

  const existingParagraph = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

  const newParagraph = createValueParagraph(existingParagraph, value);

  return `${openingTag}${tcPr}${newParagraph}</w:tc>`;
};

const replaceRowCells = (rowXml, replacements) => {
  const matches = getCells(rowXml);
  let updatedRow = rowXml;

  // Work right-to-left so replacement offsets do not invalidate later cells.
  for (const [cellIndex, value] of [...replacements.entries()].sort(
    (a, b) => b[0] - a[0],
  )) {
    const cell = matches[cellIndex]?.[0];

    if (!cell) continue;

    const position = updatedRow.lastIndexOf(cell);

    if (position < 0) continue;

    const newCell = replaceCellParagraphs(cell, value);

    updatedRow =
      updatedRow.slice(0, position) +
      newCell +
      updatedRow.slice(position + cell.length);
  }

  return updatedRow;
};

/* -------------------------------------------------------------------------- */
/* CLAUSE / ROW INFORMATION                                                   */
/* -------------------------------------------------------------------------- */

// Table 7C contains clauses with one, two, three and four numeric levels:
// 8, 3.1, 4.1.1 and 4.2.5.1.

const extractTable7CClauseNumber = (value) => {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, "");

  const match = text.match(/^(?:\[)?\d{1,2}(?:\.\d{1,2}){0,3}(?:\])?$/);

  return match ? normalizeClauseNumber(text.replace(/^\[|\]$/g, "")) : "";
};

const getTable7CRowInfo = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length < 2) return null;

  const firstCellText = stripXml(cells[0][0]);
  const secondCellText = stripXml(cells[1][0]);

  if (!firstCellText && !secondCellText) return null;

  return {
    clauseNumber: extractTable7CClauseNumber(firstCellText),
    serialNumber: firstCellText,
    label: secondCellText,
    cellCount: cells.length,
    cellTexts: cells.map((cell) => stripXml(cell[0])),
  };
};

/* -------------------------------------------------------------------------- */
/* WEIGHTS VARIANT VALUES                                                     */
/* -------------------------------------------------------------------------- */

// Table 7C clause 16 weights rows contain three answer columns:
// Base, Variant 1 and Variant 2.
//
// Values may be supplied as an array or object.
// Supported object keys include base, variant1 and variant2.

const getWeightVariantValues = (value) => {
  const actualValue = getActualValue(value);

  if (Array.isArray(actualValue)) {
    return [actualValue[0] ?? "", actualValue[1] ?? "", actualValue[2] ?? ""];
  }

  if (isPlainObject(actualValue)) {
    const entries = Object.entries(actualValue);

    const findByNames = (names) => {
      const found = entries.find(([key]) =>
        names.includes(key.toLowerCase().replace(/[\s_-]/g, "")),
      );

      return found ? found[1] : "";
    };

    return [
      findByNames(["base", "basevariant"]),
      findByNames(["variant1", "variantone"]),
      findByNames(["variant2", "varianttwo"]),
    ];
  }

  // A single scalar belongs to the Base column.
  // Do not copy it to variants.
  return [actualValue ?? "", "", ""];
};

const isWeightsAnswerRow = (rowInfo) => {
  if (!rowInfo || rowInfo.cellCount !== 5) return false;

  // The actual weights header row contains Base / Variant 1 / Variant 2.
  // Data rows below it have blank cells in these three positions.

  return rowInfo.cellTexts.slice(2, 5).every((text) => !text);
};

/* -------------------------------------------------------------------------- */
/* PATCH TABLE 7C DOCUMENT XML                                                */
/* -------------------------------------------------------------------------- */

const patchTable7CDocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);

  let updatedXml = documentXml;

  let matchedRows = 0;
  let mappedRows = 0;
  let missingValueRows = 0;
  let unmappedRows = 0;
  let skippedRows = 0;

  const clauseFieldMap = createTable7CClauseFieldMap(fields);

  if (DOCX_DEBUG) {
    console.log(
      "[DOCX][T7C][TEMPLATE ROWS]",
      rows
        .map((rowMatch, index) => {
          const info = getTable7CRowInfo(rowMatch[0]);

          return info
            ? {
                row: index,
                clause: info.clauseNumber,
                label: info.label,
                cells: info.cellCount,
              }
            : null;
        })
        .filter(Boolean),
    );
  }

  // Process from bottom to top to preserve the original XML positions.
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowMatch = rows[index];
    const rowXml = rowMatch[0];
    const originalRowIndex = rowMatch.index;

    const rowInfo = getTable7CRowInfo(rowXml);

    if (!rowInfo || !rowInfo.clauseNumber) {
      skippedRows++;
      continue;
    }

    const clauseNumber = rowInfo.clauseNumber;
    const field = clauseFieldMap.get(clauseNumber);

    // Rows with no corresponding T7C field definition are left unchanged.
    if (!field) {
      unmappedRows++;

      if (DOCX_DEBUG) {
        console.warn(
          `[DOCX][T7C][ROW UNMAPPED] ${clauseNumber} | ${rowInfo.label}`,
        );
      }

      continue;
    }

    mappedRows++;

    const value = getValueForClause({
      tableData,
      clauseNumber,
      clauseFieldMap,
    });

    let replacements;

    if (isWeightsAnswerRow(rowInfo)) {
      const variantValues = getWeightVariantValues(value);

      replacements = new Map([
        [2, variantValues[0]],
        [3, variantValues[1]],
        [4, variantValues[2]],
      ]);

      const hasAnyVariantValue = variantValues.some(
        (item) => formatValue(item) !== "",
      );

      if (!hasAnyVariantValue) {
        missingValueRows++;
      } else {
        matchedRows++;
      }

      if (DOCX_DEBUG) {
        console.log("[DOCX][T7C][WEIGHTS ROW]", {
          clause: clauseNumber,
          field: field.name,
          base: formatValue(variantValues[0]),
          variant1: formatValue(variantValues[1]),
          variant2: formatValue(variantValues[2]),
        });
      }
    } else {
      // Ordinary Table 7C rows have clause, description and answer cells.
      // Write to the final physical cell, preserving its cell properties.

     const printableValue = formatFieldValue(value, field);
      const lastCellIndex = rowInfo.cellCount - 1;

      replacements = new Map([[lastCellIndex, printableValue]]);

      if (!printableValue) {
        missingValueRows++;

        console.log(`[DOCX][T7C][ROW BLANK] ${clauseNumber} | ${field.name}`);
      } else {
        matchedRows++;

        console.log(
          `[DOCX][T7C][ROW POPULATED] ${clauseNumber} | ` +
            `${field.name} | ${printableValue}`,
        );
      }
    }

    const updatedRow = replaceRowCells(rowXml, replacements);

    if (updatedRow !== rowXml) {
      updatedXml =
        updatedXml.slice(0, originalRowIndex) +
        updatedRow +
        updatedXml.slice(originalRowIndex + rowXml.length);
    }
  }

  console.log("[DOCX][T7C][SUMMARY]", {
    totalTemplateRows: rows.length,
    mappedRows,
    populatedRows: matchedRows,
    rowsWithoutValues: missingValueRows,
    unmappedRows,
    skippedRows,
  });

  return updatedXml;
};

/* -------------------------------------------------------------------------- */
/* RENDER TABLE 7C DOCX                                                       */
/* -------------------------------------------------------------------------- */

export const renderTable7CDocx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("Table 7C DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No Table 7C data found for this submission.");
  }

  if (!submissionId) {
    throw new Error("Submission ID is required.");
  }

  if (!Array.isArray(fields)) {
    throw new Error("Field definitions must be an array.");
  }

  // Validate submission ownership, matching the Table 22 implementation.
  if (
    tableData.submissionId &&
    String(tableData.submissionId) !== String(submissionId)
  ) {
    throw new Error(
      `Table 7C data does not belong to submission ${submissionId}.`,
    );
  }

  if (DOCX_DEBUG) {
    console.log("[DOCX][T7C][RENDER START]", {
      submissionId,
      fieldsCount: fields.length,
      tableDataKeys: Object.keys(tableData),
      dataKeys: Object.keys(getRawDataObject(tableData)),
    });
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error(
      "Invalid Table 7C DOCX template: word/document.xml not found.",
    );
  }

  const documentXml = await documentFile.async("string");

  const updatedDocumentXml = patchTable7CDocumentXml({
    documentXml,
    tableData,
    fields,
  });

  // Replace only document.xml; preserve the rest of the DOCX package.
  zip.file("word/document.xml", updatedDocumentXml);

  const outputBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });

  if (DOCX_DEBUG) {
    console.log("[DOCX][T7C][RENDER COMPLETE]", {
      submissionId,
      outputBytes: outputBuffer.length,
    });
  }

  return outputBuffer;
};
