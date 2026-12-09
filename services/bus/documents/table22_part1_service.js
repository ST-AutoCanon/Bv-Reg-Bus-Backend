import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const DOCX_DEBUG = true;

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
/* -------------------------------------------------------------------------- */

const escapeXml = (value) => {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

const decodeXml = (value) => {
  return String(value ?? "").replace(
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
};

const normalizeText = (value) => {
  return decodeXml(String(value ?? ""))
    .replace(/\u00a0/g, " ")
    .replace(/\u2002|\u2003|\u2009|\u200a/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
};

const normalizeClauseNumber = (value) => {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
};

const getClauseNumbers = (value) => {
  if (value === undefined || value === null) {
    return [];
  }

  return String(value).split(",").map(normalizeClauseNumber).filter(Boolean);
};

const stripXml = (xml) => {
  return decodeXml(
    String(xml ?? "")
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, " ")
      .replace(/<w:cr\b[^>]*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\u00a0/g, " ")
    .trim();
};

/* -------------------------------------------------------------------------- */
/* DOCX ROW / CELL PARSING                                                    */
/* -------------------------------------------------------------------------- */

const getRows = (documentXml) => {
  return [...String(documentXml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
};

const getCells = (rowXml) => {
  return [...String(rowXml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];
};

const getCellText = (cellXml) => {
  return normalizeText(stripXml(cellXml));
};

/* -------------------------------------------------------------------------- */
/* TABLE DATA                                                                 */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (!tableData) {
    return {};
  }

  if (
    tableData.data &&
    typeof tableData.data === "object" &&
    !Array.isArray(tableData.data)
  ) {
    return tableData.data;
  }

  return {};
};

/* -------------------------------------------------------------------------- */
/* VALUE HELPERS                                                              */
/* -------------------------------------------------------------------------- */

const isPlainObject = (value) => {
  return value !== null && typeof value === "object" && !Array.isArray(value);
};

const debugValue = (value, maxLength = 1200) => {
  let result;

  try {
    result = JSON.stringify(value, null, 2);
  } catch {
    result = String(value);
  }

  if (result === undefined) {
    result = String(value);
  }

  if (result.length > maxLength) {
    result = result.slice(0, maxLength) + "... [truncated]";
  }

  return result;
};

const ANSWER_VALUE_KEYS = [
  "value",
  "answer",
  "text",
  "selectedValue",
  "displayValue",
];

const getActualValue = (value, depth = 0) => {
  if (depth > 20) {
    return undefined;
  }

  if (value === undefined || value === null) {
    return undefined;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    if (typeof value === "string" && value.trim() === "") {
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

  if (!isPlainObject(value)) {
    return undefined;
  }

  for (const answerKey of ANSWER_VALUE_KEYS) {
    const matchingKey = Object.keys(value).find(
      (key) => key.toLowerCase() === answerKey.toLowerCase(),
    );

    if (!matchingKey) {
      continue;
    }

    const extracted = getActualValue(value[matchingKey], depth + 1);

    if (extracted !== undefined) {
      return extracted;
    }
  }

  return undefined;
};

const hasValue = (value) => {
  return getActualValue(value) !== undefined;
};

const formatValue = (value) => {
  const actualValue = getActualValue(value);

  if (actualValue === undefined) {
    return "";
  }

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

  return "";
};

const formatFieldValue = (value, field = {}) => {
  const formattedValue = formatValue(value);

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

      if (found !== undefined) {
        return found;
      }
    }

    return undefined;
  }

  // First search for the exact field name.
  for (const [key, rawValue] of Object.entries(object)) {
    if (key.trim().toLowerCase() !== target) {
      continue;
    }

    const actualValue = getActualValue(rawValue);

    if (DOCX_DEBUG) {
      console.log("[DOCX][FIELD MATCH]", {
        fieldName,
        path: `${path}.${key}`,
        rawValue: debugValue(rawValue),
        extractedValue: debugValue(actualValue),
        isMetadataOnly: actualValue === undefined,
      });
    }

    return actualValue;
  }

  // Then search nested objects.
  for (const [key, value] of Object.entries(object)) {
    if (value === null || typeof value !== "object") {
      continue;
    }

    const found = findValueByFieldName(
      value,
      fieldName,
      `${path}.${key}`,
      depth + 1,
    );

    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
};

/* -------------------------------------------------------------------------- */
/* FIELD DEFINITIONS                                                          */
/* -------------------------------------------------------------------------- */

const normalizeFieldDefinition = (field) => {
  if (!field || typeof field !== "object") {
    return null;
  }

  const clauseNumbers = getClauseNumbers(field.clauseNumber);

  if (!clauseNumbers.length) {
    return null;
  }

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

/* -------------------------------------------------------------------------- */
/* TABLE 22 PART 1 IDENTIFIER                                                 */
/* -------------------------------------------------------------------------- */

const isTable22Part1 = (value) => {
  const normalized = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/-\d+$/, "");

  return normalized === "T22P1";
};

/* -------------------------------------------------------------------------- */
/* CREATE TABLE 22 PART 1 CLAUSE FIELD MAP                                    */
/* -------------------------------------------------------------------------- */

const createTable22ClauseFieldMap = (fields = []) => {
  const map = new Map();

  for (const rawField of fields) {
    const field = normalizeFieldDefinition(rawField);

    if (!field || !field.name) {
      continue;
    }

    for (let i = 0; i < field.tables.length; i++) {
      const fieldTable = field.tables[i];

      // Accept ONLY T22P1, after removing the trailing row number.
      if (!isTable22Part1(fieldTable)) {
        continue;
      }

      const clauseNumber = field.clauseNumbers[i];

      if (!clauseNumber) {
        console.warn(`[DOCX][T22][MISSING CLAUSE] Field "${field.name}"`, {
          tableIdentifier: fieldTable,
          tableIndex: i,
          tables: field.tables,
          clauseNumbers: field.clauseNumbers,
        });

        continue;
      }

      const normalizedClause = normalizeClauseNumber(clauseNumber);

      if (!normalizedClause) {
        continue;
      }

      const existingField = map.get(normalizedClause);

      if (existingField && existingField.name !== field.name) {
        console.warn(`[DOCX][T22][DUPLICATE MAPPING] ${normalizedClause}`, {
          existingField: existingField.name,
          newField: field.name,
        });

        continue;
      }

      map.set(normalizedClause, field);

      if (DOCX_DEBUG) {
        console.log(
          `[DOCX][T22][MAPPING] ${normalizedClause} -> ${field.name}`,
        );
      }
    }
  }

  console.log("[DOCX][T22][MAPPING SUMMARY] Total mappings:", map.size);

  return map;
};

/* -------------------------------------------------------------------------- */
/* FIND VALUE FOR CLAUSE                                                      */
/* -------------------------------------------------------------------------- */

const getValueForClause = ({ tableData, clauseNumber, clauseFieldMap }) => {
  const normalizedClause = normalizeClauseNumber(clauseNumber);

  if (!normalizedClause) {
    return undefined;
  }

  const field = clauseFieldMap.get(normalizedClause);

  if (!field) {
    console.warn(`[DOCX][T22][MISSING MAPPING] ${normalizedClause}`);

    return undefined;
  }

  const data = getRawDataObject(tableData);

  if (DOCX_DEBUG) {
    console.log("[DOCX][T22][LOOKUP START]", {
      clause: normalizedClause,
      fieldName: field.name,
      dataKeys: Object.keys(data),
    });
  }

  const rawValue = findValueByFieldName(data, field.name);

  const value = getActualValue(rawValue);

  if (DOCX_DEBUG) {
    console.log("[DOCX][T22][LOOKUP RESULT]", {
      clause: normalizedClause,
      fieldName: field.name,
      rawValue: debugValue(rawValue),
      finalValue: debugValue(value),
      hasValue: hasValue(value),
    });
  }

  if (!hasValue(value)) {
    console.warn(
      `[DOCX][T22][EMPTY VALUE] ${normalizedClause} | ${field.name}`,
    );

    return undefined;
  }

  return value;
};

/* -------------------------------------------------------------------------- */
/* CREATE VALUE PARAGRAPH                                                     */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (existingParagraph, value) => {
  const printableValue = formatValue(value);
   const text = escapeXml(String(value ?? ""));
  const pPrMatch = existingParagraph?.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/);

  const pPr = pPrMatch?.[0] || "";

  const runMatch = existingParagraph?.match(/<w:r\b[\s\S]*?<\/w:r>/);

  let rPr = "";

  if (runMatch) {
    const rPrMatch = runMatch[0].match(/<w:rPr\b[\s\S]*?<\/w:rPr>/);

    rPr = rPrMatch?.[0] || "";
  }

  return (
    `<w:p>${pPr}` +
    `<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`
  );
};

/* -------------------------------------------------------------------------- */
/* SET LAST CELL VALUE                                                        */
/* -------------------------------------------------------------------------- */

const setLastCellValue = (rowXml, value) => {
  const cells = getCells(rowXml);

  if (!cells.length) {
    return rowXml;
  }

  const lastCell = cells[cells.length - 1][0];

  const openingTag = lastCell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";

  const tcPrMatch = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);

  const tcPr = tcPrMatch?.[0] || "";

  const existingParagraph = lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

  const newParagraph = createValueParagraph(existingParagraph, value);

  const newCell = `${openingTag}${tcPr}${newParagraph}</w:tc>`;

  const lastCellIndex = rowXml.lastIndexOf(lastCell);

  if (lastCellIndex === -1) {
    return rowXml;
  }

  return (
    rowXml.slice(0, lastCellIndex) +
    newCell +
    rowXml.slice(lastCellIndex + lastCell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* SET MULTIPLE PARAGRAPHS IN ONE MERGED CELL                                 */
/* -------------------------------------------------------------------------- */

const setLastCellParagraphValues = (rowXml, values = []) => {
  const cells = getCells(rowXml);

  if (!cells.length) {
    return rowXml;
  }

  const lastCell = cells[cells.length - 1][0];

  const openingTag = lastCell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";

  // Preserve w:tcPr, including the vertical merge restart.
  const tcPrMatch = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);

  const tcPr = tcPrMatch?.[0] || "";

  // Preserve paragraph formatting from the original cell.
  const existingParagraph = lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

  // Create one paragraph for every clause.
  const paragraphs = values
    .map((value) => createValueParagraph(existingParagraph, value ?? ""))
    .join("");

  const newCell = `${openingTag}${tcPr}${paragraphs}</w:tc>`;

  const lastCellIndex = rowXml.lastIndexOf(lastCell);

  if (lastCellIndex === -1) {
    return rowXml;
  }

  return (
    rowXml.slice(0, lastCellIndex) +
    newCell +
    rowXml.slice(lastCellIndex + lastCell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* REMOVE VERTICAL MERGE FROM LAST CELL                                       */
/* -------------------------------------------------------------------------- */

const removeVerticalMergeFromLastCell = (rowXml) => {
  const cells = getCells(rowXml);

  if (!cells.length) {
    return rowXml;
  }

  const lastCell = cells[cells.length - 1][0];

  const updatedCell = lastCell.replace(
    /<w:vMerge\b[^>]*\/>|<w:vMerge\b[^>]*>[\s\S]*?<\/w:vMerge>/g,
    "",
  );

  const index = rowXml.lastIndexOf(lastCell);

  if (index === -1) {
    return rowXml;
  }

  return (
    rowXml.slice(0, index) + updatedCell + rowXml.slice(index + lastCell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* SET TABLE 22 NORMAL ROW VALUE                                              */
/* -------------------------------------------------------------------------- */

const setTable22RowValue = (rowXml, value) => {
  const unmergedRow = removeVerticalMergeFromLastCell(rowXml);

  return setLastCellValue(unmergedRow, value);
};

/* -------------------------------------------------------------------------- */
/* EXTRACT TABLE 22 CLAUSE NUMBER                                             */
/* -------------------------------------------------------------------------- */

const extractTable22ClauseNumber = (value) => {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, "");

  const match = text.match(/^(?:\[)?(\d{1,2}\.\d{1,2})(?:\])?$/);

  return match ? normalizeClauseNumber(match[1]) : "";
};

/* -------------------------------------------------------------------------- */
/* GET TABLE 22 ROW INFORMATION                                               */
/* -------------------------------------------------------------------------- */

const getTable22RowInfo = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length < 2) {
    return null;
  }

  const firstCellText = getCellText(cells[0][0]);
  const secondCellText = getCellText(cells[1][0]);

  if (!firstCellText && !secondCellText) {
    return null;
  }

  const clauseNumber = extractTable22ClauseNumber(stripXml(cells[0][0]));

  return {
    clauseNumber,
    serialNumber: firstCellText,
    label: secondCellText,
    cellCount: cells.length,
  };
};

/* -------------------------------------------------------------------------- */
/* PATCH TABLE 22 PART 1 DOCUMENT XML                                         */
/* -------------------------------------------------------------------------- */

const patchTable22Part1DocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);

  let updatedXml = documentXml;

  let matchedRows = 0;
  let mappedRows = 0;
  let missingValueRows = 0;
  let unmappedRows = 0;

  const clauseFieldMap = createTable22ClauseFieldMap(fields);

  // These four clauses share the answer cell starting in row 1.0.
  const mergedClauseNumbers = ["1.1", "1.2", "1.3", "1.4"];

  if (DOCX_DEBUG) {
    console.log(
      "[DOCX][T22][TEMPLATE ROWS]",
      rows
        .map((rowMatch) => {
          const rowInfo = getTable22RowInfo(rowMatch[0]);

          return rowInfo
            ? {
                clause: rowInfo.clauseNumber,
                label: rowInfo.label,
                cells: rowInfo.cellCount,
              }
            : null;
        })
        .filter(Boolean),
    );
  }

  // Process from bottom to top to preserve original XML positions.
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowMatch = rows[index];

    const rowXml = rowMatch[0];
    const originalRowIndex = rowMatch.index;

    const rowInfo = getTable22RowInfo(rowXml);

    if (!rowInfo) {
      continue;
    }

    if (rowInfo.cellCount < 3 || !rowInfo.clauseNumber) {
      continue;
    }

    const clauseNumber = rowInfo.clauseNumber;

    /* ---------------------------------------------------------------------- */
    /* SKIP ROWS 1.1 TO 1.4                                                   */
    /* ---------------------------------------------------------------------- */

    // Their values are written together into the merged answer cell in 1.0.
    if (mergedClauseNumbers.includes(clauseNumber)) {
      if (DOCX_DEBUG) {
        console.log(`[DOCX][T22][MERGED ROW SKIPPED] ${clauseNumber}`);
      }

      continue;
    }

    /* ---------------------------------------------------------------------- */
    /* MERGED CELL: CLAUSES 1.1 TO 1.4                                        */
    /* ---------------------------------------------------------------------- */

    if (clauseNumber === "1.0") {
      const combinedValues = [];

      for (const mergedClause of mergedClauseNumbers) {
        const field = clauseFieldMap.get(mergedClause);

        if (!field) {
          console.warn(`[DOCX][T22][MERGED MISSING MAPPING] ${mergedClause}`);

          combinedValues.push("");
          continue;
        }

        mappedRows++;

        const value = getValueForClause({
          tableData,
          clauseNumber: mergedClause,
          clauseFieldMap,
        });

        const printableValue = formatFieldValue(value, field);

        if (!printableValue) {
          missingValueRows++;

          combinedValues.push("");

          console.log(
            `[DOCX][T22][MERGED EMPTY] ${mergedClause} | ${field.name}`,
          );

          continue;
        }

        matchedRows++;
        combinedValues.push(printableValue);

        console.log(
          `[DOCX][T22][MERGED VALUE] ${mergedClause} | ` +
            `${field.name} | ${printableValue}`,
        );
      }

      // Keep the original vertical merge in the 1.0 answer cell.
      const updatedRow = setLastCellParagraphValues(rowXml, combinedValues);

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      console.log("[DOCX][T22][MERGED CELL POPULATED]", {
        startingClause: "1.0",
        clauses: mergedClauseNumbers,
        values: combinedValues,
      });

      continue;
    }

    /* ---------------------------------------------------------------------- */
    /* NORMAL TABLE 22 ROWS                                                   */
    /* ---------------------------------------------------------------------- */

    const field = clauseFieldMap.get(clauseNumber);

    if (!field) {
      unmappedRows++;

      if (DOCX_DEBUG) {
        console.warn(
          `[DOCX][T22][ROW UNMAPPED] ${clauseNumber} | ${rowInfo.label}`,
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

    if (!hasValue(value)) {
      missingValueRows++;

      const updatedRow = setTable22RowValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      console.log(`[DOCX][T22][ROW BLANK] ${clauseNumber} | ${field.name}`);

      continue;
    }

    const printableValue = formatFieldValue(value, field);

    if (!printableValue) {
      missingValueRows++;

      const updatedRow = setTable22RowValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      console.warn(`[DOCX][T22][FORMAT EMPTY] ${clauseNumber} | ${field.name}`);

      continue;
    }

    const updatedRow = setTable22RowValue(rowXml, printableValue);

    if (updatedRow === rowXml) {
      continue;
    }

    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    matchedRows++;

    console.log(
      `[DOCX][T22][ROW POPULATED] ${clauseNumber} | ` +
        `${field.name} | ${printableValue}`,
    );
  }

  console.log("[DOCX][T22][SUMMARY]", {
    totalTemplateRows: rows.length,
    mappedRows,
    populatedRows: matchedRows,
    rowsWithoutValues: missingValueRows,
    unmappedRows,
  });

  return updatedXml;
};

/* -------------------------------------------------------------------------- */
/* RENDER TABLE 22 PART 1 DOCX                                                */
/* -------------------------------------------------------------------------- */

export const renderTable22Part1Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("Table 22 Part 1 DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No Table 22 Part 1 data found for this submission.");
  }

  if (!submissionId) {
    throw new Error("Submission ID is required.");
  }

  if (!Array.isArray(fields)) {
    throw new Error("Field definitions must be an array.");
  }

  // Validate submission ownership.
  if (
    tableData.submissionId &&
    String(tableData.submissionId) !== String(submissionId)
  ) {
    throw new Error(
      `Table 22 data does not belong to submission ${submissionId}.`,
    );
  }

  if (DOCX_DEBUG) {
    console.log("[DOCX][T22][RENDER START]", {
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
      "Invalid Table 22 DOCX template: word/document.xml not found.",
    );
  }

  const documentXml = await documentFile.async("string");

  const updatedDocumentXml = patchTable22Part1DocumentXml({
    documentXml,
    tableData,
    fields,
  });

  // Replace only document.xml.
  zip.file("word/document.xml", updatedDocumentXml);

  const outputBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });

  if (DOCX_DEBUG) {
    console.log("[DOCX][T22][RENDER COMPLETE]", {
      submissionId,
      outputBytes: outputBuffer.length,
    });
  }

  return outputBuffer;
};