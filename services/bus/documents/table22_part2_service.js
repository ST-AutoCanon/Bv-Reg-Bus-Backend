import JSZip from "jszip";

/* -------------------------------------------------------------------------- */
/* CONFIGURATION                                                              */
/* -------------------------------------------------------------------------- */

const DOCX_DEBUG = true;
const TABLE_IDENTIFIER = "T22P2";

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

const getClauseNumbers = (value) => {
  if (value === undefined || value === null) return [];

  return String(value).split(",").map(normalizeClauseNumber).filter(Boolean);
};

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

/* -------------------------------------------------------------------------- */
/* DOCX ROW / CELL PARSING                                                    */
/* -------------------------------------------------------------------------- */

const getRows = (documentXml) => [
  ...String(documentXml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g),
];

const getCells = (rowXml) => [
  ...String(rowXml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g),
];

const getCellText = (cellXml) => normalizeText(stripXml(cellXml));

/* -------------------------------------------------------------------------- */
/* TABLE DATA                                                                 */
/* -------------------------------------------------------------------------- */

const getRawDataObject = (tableData) => {
  if (
    tableData?.data &&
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
    ? result.slice(0, maxLength) + "... [truncated]"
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

  return undefined;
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

      if (found !== undefined) return found;
    }

    return undefined;
  }

  // Search exact field name first.
  for (const [key, rawValue] of Object.entries(object)) {
    if (key.trim().toLowerCase() !== target) continue;

    const actualValue = getActualValue(rawValue);

    if (DOCX_DEBUG) {
      // console.log("[DOCX][T22P2][FIELD MATCH]", {
      //   fieldName,
      //   path: `${path}.${key}`,
      //   rawValue: debugValue(rawValue),
      //   extractedValue: debugValue(actualValue),
      // });
    }

    return actualValue;
  }

  // Search nested objects.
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
/* FIELD DEFINITIONS                                                          */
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

/* -------------------------------------------------------------------------- */
/* TABLE 22 PART 2 IDENTIFIER                                                 */
/* -------------------------------------------------------------------------- */

const normalizeTableIdentifier = (value) =>
  String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s_]/g, "")
    .replace(/-\d+$/, "")
    .replace(/-/g, "");

const isTable22Part2 = (value) => normalizeTableIdentifier(value) === "T22P2";

/* -------------------------------------------------------------------------- */
/* CREATE TABLE 22 PART 2 CLAUSE FIELD MAP                                    */
/* -------------------------------------------------------------------------- */

const createTable22Part2ClauseFieldMap = (fields = []) => {
  const map = new Map();

  if (DOCX_DEBUG) {
    // console.log("[DOCX][T22P2][RAW FIELD COUNT]", fields.length);
  }

  for (const rawField of fields) {
    const field = normalizeFieldDefinition(rawField);

    if (DOCX_DEBUG) {
      // console.log("[DOCX][T22P2][FIELD INSPECTION]", {
      //   name: rawField?.name,
      //   clauseNumber: rawField?.clauseNumber,
      //   tables: rawField?.tables,
      //   normalized: field
      //     ? {
      //         name: field.name,
      //         clauseNumbers: field.clauseNumbers,
      //         tables: field.tables,
      //       }
      //     : null,
      // });

      
    }

    if (!field || !field.name) continue;

    for (let i = 0; i < field.tables.length; i++) {
      const fieldTable = field.tables[i];

      if (!isTable22Part2(fieldTable)) continue;
      

      const clauseNumber = field.clauseNumbers[i];

      if (!clauseNumber) {
        console.warn(`[DOCX][T22P2][MISSING CLAUSE] ${field.name}`, {
          tableIdentifier: fieldTable,
          tableIndex: i,
          tables: field.tables,
          clauseNumbers: field.clauseNumbers,
        });

        continue;
      }

      const normalizedClause = normalizeClauseNumber(clauseNumber);

      const existingField = map.get(normalizedClause);

      if (existingField && existingField.name !== field.name) {
        console.warn(`[DOCX][T22P2][DUPLICATE MAPPING] ${normalizedClause}`, {
          existingField: existingField.name,
          newField: field.name,
        });

        continue;
      }

      map.set(normalizedClause, field);

      if (DOCX_DEBUG) {
        // console.log(
        //   `[DOCX][T22P2][MAPPING] ${normalizedClause} -> ${field.name}`,
        // );
      }
    }
  }

  // console.log("[DOCX][T22P2][MAPPING SUMMARY] Total mappings:", map.size);

  return map;
};

/* -------------------------------------------------------------------------- */
/* FIND VALUE FOR CLAUSE                                                      */
/* -------------------------------------------------------------------------- */

const getValueForClause = ({ tableData, clauseNumber, clauseFieldMap }) => {
  const normalizedClause = normalizeClauseNumber(clauseNumber);

  if (!normalizedClause) return undefined;

  const field = clauseFieldMap.get(normalizedClause);

  if (!field) {

    return undefined;
  }

  const data = getRawDataObject(tableData);

  if (DOCX_DEBUG) {
    // console.log("[DOCX][T22P2][LOOKUP START]", {
    //   clause: normalizedClause,
    //   fieldName: field.name,
    //   dataKeys: Object.keys(data),
    // });
  }

  const rawValue = findValueByFieldName(data, field.name);
  const value = getActualValue(rawValue);
   if (normalizedClause === "1.1") {
    console.log("[T22P2 CLAUSE 1.1 CHECK]", {
      clauseNumber: normalizedClause,
      fieldName: field.name,
      dataKeys: Object.keys(data),
      rawValue: debugValue(rawValue),
      foundValue: debugValue(value),
      formattedValue: formatValue(value),
    });
  }

  if (DOCX_DEBUG) {
    // console.log("[DOCX][T22P2][LOOKUP RESULT]", {
    //   clause: normalizedClause,
    //   fieldName: field.name,
    //   rawValue: debugValue(rawValue),
    //   finalValue: debugValue(value),
    //   hasValue: hasValue(value),
    // });
  }

  if (!hasValue(value)) {
    // console.warn(
    //   `[DOCX][T22P2][EMPTY VALUE] ${normalizedClause} | ${field.name}`,
    // );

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

  const pPr = existingParagraph?.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] || "";

  const runMatch = existingParagraph?.match(/<w:r\b[\s\S]*?<\/w:r>/);

  const rPr = runMatch?.[0]?.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] || "";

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

  if (!cells.length) return rowXml;

  const lastCell = cells[cells.length - 1][0];

  const openingTag = lastCell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";

  const tcPr = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] || "";

  const existingParagraph = lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

  const newParagraph = createValueParagraph(existingParagraph, value);

  const newCell = `${openingTag}${tcPr}${newParagraph}</w:tc>`;

  const index = rowXml.lastIndexOf(lastCell);

  if (index === -1) return rowXml;

  return (
    rowXml.slice(0, index) + newCell + rowXml.slice(index + lastCell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* REMOVE VERTICAL MERGE FROM LAST CELL                                       */
/* -------------------------------------------------------------------------- */

const removeVerticalMergeFromLastCell = (rowXml) => {
  const cells = getCells(rowXml);

  if (!cells.length) return rowXml;

  const lastCell = cells[cells.length - 1][0];

  const updatedCell = lastCell.replace(
    /<w:vMerge\b[^>]*\/>|<w:vMerge\b[^>]*>[\s\S]*?<\/w:vMerge>/g,
    "",
  );

  const index = rowXml.lastIndexOf(lastCell);

  if (index === -1) return rowXml;

  return (
    rowXml.slice(0, index) + updatedCell + rowXml.slice(index + lastCell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* SET TABLE 22 PART 2 ROW VALUE                                              */
/* -------------------------------------------------------------------------- */

const setTable22Part2RowValue = (rowXml, value) => {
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

  const match = text.match(/^\[?([A-Z]?\d+(?:\.\d+)+)\]?$/i);

  return match
    ? normalizeClauseNumber(match[1])
    : "";
};

/* -------------------------------------------------------------------------- */
/* GET TABLE 22 ROW INFORMATION                                               */
/* -------------------------------------------------------------------------- */

const getTable22RowInfo = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length < 2) return null;

  const firstCellText = getCellText(cells[0][0]);
  const secondCellText = getCellText(cells[1][0]);

  if (!firstCellText && !secondCellText) return null;



  const clauseNumber = extractTable22ClauseNumber(stripXml(cells[0][0]));

  return {
    clauseNumber,
    serialNumber: firstCellText,
    label: secondCellText,
    cellCount: cells.length,
  };
};



/* -------------------------------------------------------------------------- */
/* PATCH TABLE 22 PART 2 DOCUMENT XML                                         */
/* -------------------------------------------------------------------------- */

const patchTable22Part2DocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);

  let updatedXml = documentXml;

  let populatedRows = 0;
  let mappedRows = 0;
  let missingValueRows = 0;
  let unmappedRows = 0;

  const clauseFieldMap = createTable22Part2ClauseFieldMap(fields);

  if (DOCX_DEBUG) {
    // console.log(
    //   "[DOCX][T22P2][TEMPLATE ROWS]",
    //   rows
    //     .map((rowMatch) => {
    //       const info = getTable22RowInfo(rowMatch[0]);

    //       return info
    //         ? {
    //             clause: info.clauseNumber,
    //             label: info.label,
    //             cells: info.cellCount,
    //           }
    //         : null;
    //     })
    //     .filter(Boolean),
    // );
  }

  // Process bottom-to-top to preserve original XML offsets.
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowMatch = rows[index];

    const rowXml = rowMatch[0];
    const originalRowIndex = rowMatch.index;

    const rowInfo = getTable22RowInfo(rowXml);

    if (!rowInfo) continue;

    // Only process data rows.
    if (rowInfo.cellCount < 3 || !rowInfo.clauseNumber) {
      continue;
    }

    const clauseNumber = rowInfo.clauseNumber;
    const field = clauseFieldMap.get(clauseNumber);

    if (!field) {
      unmappedRows++;

      if (DOCX_DEBUG) {
        // console.warn(
        //   `[DOCX][T22P2][ROW UNMAPPED] ${clauseNumber} | ${rowInfo.label}`,
        // );
      }

      continue;
    }

    mappedRows++;

    const value = getValueForClause({
      tableData,
      clauseNumber,
      clauseFieldMap,
    });
    

    const printableValue = formatFieldValue(value, field);

    if (!printableValue) {
      missingValueRows++;

      const updatedRow = setTable22Part2RowValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      // console.log(`[DOCX][T22P2][ROW BLANK] ${clauseNumber} | ${field.name}`);

      continue;
    }

    const updatedRow = setTable22Part2RowValue(rowXml, printableValue);

    if (updatedRow === rowXml) continue;

    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    populatedRows++;

    // console.log(
    //   `[DOCX][T22P2][ROW POPULATED] ${clauseNumber} | ` +
    //     `${field.name} | ${printableValue}`,
    // );
  }

  // console.log("[DOCX][T22P2][SUMMARY]", {
  //   totalTemplateRows: rows.length,
  //   totalMappings: clauseFieldMap.size,
  //   mappedRows,
  //   populatedRows,
  //   rowsWithoutValues: missingValueRows,
  //   unmappedRows,
  // });

  return updatedXml;
};

/* -------------------------------------------------------------------------- */
/* RENDER TABLE 22 PART 2 DOCX                                                */
/* -------------------------------------------------------------------------- */

export const renderTable22Part2Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("Table 22 Part 2 DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No Table 22 Part 2 data found for this submission.");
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
  console.log("[T22P2 DOCX DATA CHECK]", {
  submissionId,
  tableDataKeys: Object.keys(tableData || {}),
  dataKeys: Object.keys(tableData?.data || {}),
  manufacturerNameAddress: tableData?.data?.nameaddressmanufacture,
  fieldsCount: fields.length,
  matchingField: fields.find(
    (field) => field.name === "nameaddressmanufacture"
  ),
});

  if (DOCX_DEBUG) {
    // console.log("[DOCX][T22P2][RENDER START]", {
    //   submissionId,
    //   fieldsCount: fields.length,
    //   tableIdentifier: TABLE_IDENTIFIER,
    //   tableDataKeys: Object.keys(tableData),
    //   dataKeys: Object.keys(getRawDataObject(tableData)),
    //   rawFields: debugValue(fields, 5000),
    // });
  }
//   console.log("[T22P2][FULL TABLE DATA]", {
//   submissionId,
//   tableDataId: tableData._id || tableData.id,
//   tableDataKeys: Object.keys(tableData || {}),
//   data: debugValue(tableData.data, 10000),
//   fullTableData: debugValue(tableData, 15000),
// });

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error(
      "Invalid Table 22 Part 2 DOCX template: word/document.xml not found.",
    );
  }

  const documentXml = await documentFile.async("string");

  const updatedDocumentXml = patchTable22Part2DocumentXml({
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
    // console.log("[DOCX][T22P2][RENDER COMPLETE]", {
    //   submissionId,
    //   outputBytes: outputBuffer.length,
    // });
  }

  return outputBuffer;
};