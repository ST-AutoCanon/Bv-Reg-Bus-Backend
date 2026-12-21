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

const normalizeTableIdentifier = (value) => {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/-\d+$/, "");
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
/* DOCX ROW / CELL PARSING                                                   */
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
const getInflationPressureUnits = (tableData) => {
  const data = getRawDataObject(tableData);

  const unladenUnit = findValueByFieldName(
    data,
    "tyreInflationPressureUnladenUnit"
  );

  const ladenUnit = findValueByFieldName(
    data,
    "tyreInflationPressureLadenUnit"
  );

  if (DOCX_DEBUG) {
    console.log("[T3-71][INFLATION UNITS]", {
      unladenUnit,
      ladenUnit,
      dataKeys: Object.keys(data),
    });
  }

  return {
    unladenUnit: formatValue(unladenUnit),
    ladenUnit: formatValue(ladenUnit),
  };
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

/**
 * These are allowed answer-value properties.
 *
 * Objects without one of these properties are not treated
 * as submitted answers.
 */
const ANSWER_VALUE_KEYS = [
  "value",
  "answer",
  "text",
  "selectedValue",
  "displayValue",
];

/**
 * Extract a real answer value.
 *
 * Valid:
 *   "4x2"
 *   344
 *   { value: "4x2" }
 *   { answer: "C2" }
 *
 * Invalid:
 *   { tableId: "T3-495", clauseNumber: "B36.1" }
 */
const getActualValue = (value, depth = 0) => {
  if (depth > 20) {
    return undefined;
  }

  if (value === undefined || value === null) {
    return undefined;
  }

  // Primitive values.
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

  // Arrays.
  if (Array.isArray(value)) {
    const extracted = value
      .map((item) => getActualValue(item, depth + 1))
      .filter((item) => item !== undefined);

    return extracted.length ? extracted : undefined;
  }

  // Non-plain objects are not printable answers.
  if (!isPlainObject(value)) {
    return undefined;
  }

  // Only inspect recognized answer keys.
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

  // Metadata-only object.
  return undefined;
};

/**
 * Determine whether a value can be printed.
 */
const hasValue = (value) => {
  return getActualValue(value) !== undefined;
};

/**
 * Convert values to printable text.
 *
 * Arbitrary objects are never serialized as key/value metadata.
 */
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

  // Do not print arbitrary objects.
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

  // Add a space between prefix and value when needed.
  const prefixText = prefix
    ? `${prefix}${/\s$/.test(prefix) ? "" : " "}`
    : "";

  // Add a space between value and suffix when needed.
  const suffixText = suffix
    ? `${/^\s/.test(suffix) ? "" : " "}${suffix}`
    : "";

  return `${prefixText}${formattedValue}${suffixText}`;
};


/* -------------------------------------------------------------------------- */
/* FIND VALUE BY FIELD NAME                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Recursively find a value by field name.
 *
 * Supports:
 *   data.maximumSpeedLaden
 *   data.vehicle.maximumSpeedLaden
 *   data.someArray[].maximumSpeedLaden
 *
 * Key matching is case-insensitive.
 */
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

  // Search arrays.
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

  // First: find the exact field name.
  for (const [key, rawValue] of Object.entries(object)) {
    if (key.trim().toLowerCase() !== target) {
      continue;
    }

    const actualValue = getActualValue(rawValue);

    if (DOCX_DEBUG) {
      // console.log("[DOCX][FIELD MATCH]", {
      //   fieldName,
      //   path: `${path}.${key}`,
      //   rawValue: debugValue(rawValue),
      //   extractedValue: debugValue(actualValue),
      //   isMetadataOnly: actualValue === undefined,
      // });
    }

    return actualValue;
  }

  // Second: search nested objects.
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

const getVariantValue = (data, fieldName, variant) => {
  const key = `${fieldName}_${variant}`;
  return findValueByFieldName(data, key);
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
/* GET CLAUSE FOR TABLE ENTRY                                                 */
/* -------------------------------------------------------------------------- */

const getClauseForTableEntry = ({ tables, clauseNumbers, tableIndex }) => {
  const tableIdentifier = tables[tableIndex];

  if (!tableIdentifier) {
    return null;
  }

  const normalizedTable = normalizeTableIdentifier(tableIdentifier);

  if (normalizedTable !== "T3") {
    return null;
  }

  return clauseNumbers[tableIndex] || null;
};

/* -------------------------------------------------------------------------- */
/* CREATE T3 CLAUSE FIELD MAP                                                 */
/* -------------------------------------------------------------------------- */

const createTable3ClauseFieldMap = (fields = []) => {
  const map = new Map();
  const targetTableName = "T3";

  for (const rawField of fields) {
    const field = normalizeFieldDefinition(rawField);

    if (!field || !field.name) {
      continue;
    }

    for (let i = 0; i < field.tables.length; i++) {
      const fieldTable = normalizeTableIdentifier(field.tables[i]);

      if (fieldTable !== targetTableName) {
        continue;
      }

      const clauseNumber = getClauseForTableEntry({
        tables: field.tables,
        clauseNumbers: field.clauseNumbers,
        tableIndex: i,
      });

      if (!clauseNumber) {
        // console.warn(`[DOCX][MISSING CLAUSE] Field "${field.name}"`, {
        //   tableIdentifier: field.tables[i],
        //   tableIndex: i,
        //   tables: field.tables,
        //   clauseNumbers: field.clauseNumbers,
        // });

        continue;
      }

      const normalizedClause = normalizeClauseNumber(clauseNumber);

      if (!normalizedClause) {
        continue;
      }

      const existingField = map.get(normalizedClause);

      if (existingField && existingField.name !== field.name) {
        // console.warn(`[DOCX][DUPLICATE MAPPING] ${normalizedClause}`, {
        //   existingField: existingField.name,
        //   newField: field.name,
        // });

        continue;
      }

      map.set(normalizedClause, field);

      if (DOCX_DEBUG) {
        // console.log(`[DOCX][MAPPING] ${normalizedClause} -> ${field.name}`);
      }
    }
  }

  // console.log("[DOCX][MAPPING SUMMARY] Total T3 mappings:", map.size);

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
    // console.warn(`[DOCX][MISSING MAPPING] ${normalizedClause}`);

    return undefined;
  }

  const data = getRawDataObject(tableData);

  if (DOCX_DEBUG) {
    // console.log("[DOCX][LOOKUP START]", {
    //   clause: normalizedClause,
    //   fieldName: field.name,
    //   dataKeys: Object.keys(data),
    // });
  }

  const rawValue = findValueByFieldName(data, field.name);

//   console.log("[T3][RAW VARIANT DATA]", {
//   clause: normalizedClause,
//   fieldName: field.name,
//   rawValue: debugValue(
//     data[field.name] ?? rawValue,
//     3000
//   ),
// });

  // Final safety filter.
  const value = getActualValue(rawValue);

  if (DOCX_DEBUG) {
    // console.log("[DOCX][LOOKUP RESULT]", {
    //   clause: normalizedClause,
    //   fieldName: field.name,
    //   rawValue: debugValue(rawValue),
    //   finalValue: debugValue(value),
    //   hasValue: hasValue(value),
    // });
  }

  if (!hasValue(value)) {
    // console.warn(`[DOCX][EMPTY VALUE] ${normalizedClause} | ${field.name}`);

    return undefined;
  }

  return value;
};

/* -------------------------------------------------------------------------- */
/* CREATE VALUE PARAGRAPH                                                     */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (existingParagraph, value) => {
  const printableValue = formatValue(value);
  const text = escapeXml(printableValue);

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
/* SET LAST CELL VALUE                                                       */
/* -------------------------------------------------------------------------- */

const setLastCellValue = (rowXml, value) => {
  const cells = getCells(rowXml);

  if (!cells.length) {
    return rowXml;
  }

  const lastCellMatch = cells[cells.length - 1];
  const lastCell = lastCellMatch[0];

  // Preserve cell opening tag and attributes.
  const openingTagMatch = lastCell.match(/^<w:tc\b[^>]*>/);

  const openingTag = openingTagMatch?.[0] || "<w:tc>";

  // Preserve cell properties.
  const tcPrMatch = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);

  const tcPr = tcPrMatch?.[0] || "";

  // Preserve paragraph formatting.
  const paragraphMatch = lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/);

  const existingParagraph = paragraphMatch?.[0] || "";

  const newParagraph = createValueParagraph(existingParagraph, value);

  const newCell = `${openingTag}${tcPr}` + `${newParagraph}</w:tc>`;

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


const setWeightVariantCellsValue = (rowXml, values) => {
  const cells = getCells(rowXml);

  // Clause | Description | Base | Variant 1 | Variant 2 | Variant 3 | Variant 4
  if (cells.length !== 7) {
    // console.warn("[T3] Unexpected weight row cell count:", cells.length);
    return rowXml;
  }

  const variantValues = [
    values.base,
    values.variant1,
    values.variant2,
    values.variant3,
    values.variant4,
  ];

  let updatedRow = rowXml;

  for (let i = 4; i >= 0; i--) {
    const cellIndex = i + 2;
    const currentCells = getCells(updatedRow);
    const oldCell = currentCells[cellIndex][0];

    const openingTag =
      oldCell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";

    const tcPr =
      oldCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] || "";

    const paragraph =
      oldCell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

    const newCell =
      `${openingTag}${tcPr}${createValueParagraph(
        paragraph,
        variantValues[i] ?? ""
      )}</w:tc>`;

    const position = updatedRow.indexOf(oldCell);

    updatedRow =
      updatedRow.slice(0, position) +
      newCell +
      updatedRow.slice(position + oldCell.length);
  }

  return updatedRow;
};


const setCellValue = (rowXml, cellIndex, value) => {
  const cells = getCells(rowXml);
  

  if (!cells[cellIndex]) return rowXml;

  const cell = cells[cellIndex][0];
  const openingTag = cell.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";
  const tcPr = cell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/)?.[0] || "";
  const paragraph = cell.match(/<w:p\b[\s\S]*?<\/w:p>/)?.[0] || "";

  const newCell =
    `${openingTag}${tcPr}${createValueParagraph(paragraph, value)}</w:tc>`;

  const cellIndexInRow = rowXml.indexOf(cell);

  return (
    rowXml.slice(0, cellIndexInRow) +
    newCell +
    rowXml.slice(cellIndexInRow + cell.length)
  );
};

/* -------------------------------------------------------------------------- */
/* EXTRACT CLAUSE NUMBER                                                      */
/* -------------------------------------------------------------------------- */

const extractClauseNumber = (value) => {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, "");

  const match = text.match(/(?:^|\[)([A-Z]*\d+(?:\.\d+)*)(?=\]|$|[.:])/i);

  return match ? normalizeClauseNumber(match[1]) : "";
};

/* -------------------------------------------------------------------------- */
/* GET ROW INFORMATION                                                        */
/* -------------------------------------------------------------------------- */

const getRowInfo = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length < 2) {
    return null;
  }

  const firstCellText = getCellText(cells[0][0]);
  const secondCellText = getCellText(cells[1][0]);

  if (!firstCellText && !secondCellText) {
    return null;
  }

  return {
    clauseNumber: extractClauseNumber(firstCellText),
    serialNumber: firstCellText,
    label: secondCellText,
    cellCount: cells.length,
  };
};

/* -------------------------------------------------------------------------- */
/* WEIGHT VARIANT FIELD MAPPING                                               */
/* -------------------------------------------------------------------------- */


const WEIGHT_FIELDS = {
  vehiclekerbweight: "vehicleKerbWeight",
  frontaxle1: "frontAxle1Weight",
  frontaxle2: "frontAxle2Weight",
  rearaxle: "rearAxleWeight",
};

const getWeightField = (rowXml) => {
  const cells = getCells(rowXml);

  // Only process the five-column variant weight rows.
  if (cells.length !== 7) {
    return null;
  }

  const label = getCellText(cells[1][0]);

  const normalizedLabel = label
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  const matchedField = Object.entries(WEIGHT_FIELDS).find(
    ([key]) => normalizedLabel.includes(key)
  );

  // console.log("[T3][WEIGHT ROW DETECTION]", {
  //   label,
  //   normalizedLabel,
  //   cellCount: cells.length,
  //   detectedField: matchedField?.[1] || null,
  // });

  return matchedField?.[1] || null;
};


/* -------------------------------------------------------------------------- */
/* PATCH T3 DOCUMENT XML                                                      */
/* -------------------------------------------------------------------------- */

const patchTable3DocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);

  let updatedXml = documentXml;
  let matchedRows = 0;
  let mappedRows = 0;
  let missingValueRows = 0;
  let unmappedRows = 0;

  const clauseFieldMap = createTable3ClauseFieldMap(fields);
  const inflationUnits = getInflationPressureUnits(tableData);

  if (DOCX_DEBUG) {
    // console.log(
    //   "[DOCX][T3 TEMPLATE ROWS]",
    //   rows
    //     .map((rowMatch) => {
    //       const rowInfo = getRowInfo(rowMatch[0]);

    //       return rowInfo
    //         ? {
    //             clause: rowInfo.clauseNumber,
    //             label: rowInfo.label,
    //             cells: rowInfo.cellCount,
    //           }
    //         : null;
    //     })
    //     .filter(Boolean),
    // );
  }

  /**
   * Process rows bottom-to-top.
   * This keeps original XML indexes valid.
   */
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowMatch = rows[index];
    const rowXml = rowMatch[0];
    const originalRowIndex = rowMatch.index;

    const rowInfo = getRowInfo(rowXml);

    // Handle five weight variants in Table 3.

const weightField = getWeightField(rowXml);

if (weightField) {
  const data = getRawDataObject(tableData);
  const weightData = data["wd-1"] || data;

//   console.log("[T3][WEIGHT DATA STRUCTURE]", {
//   weightField,
//   dataKeys: Object.keys(data),
//   weightDataKeys: Object.keys(weightData || {}),
//   weightData: debugValue(weightData, 5000),
// });

  const fieldDefinition = fields.find(
    (field) => field.name === weightField
  ) || {};

  const variants = [
    "base",
    "variant1",
    "variant2",
    "variant3",
    "variant4",
  ];

  const variantValues = {};

  for (const variant of variants) {
    const rawValue = getVariantValue(
      weightData,
      weightField,
      variant
    );

    variantValues[variant] = formatFieldValue(
      rawValue,
      fieldDefinition
    );
  }

  const updatedRow = setWeightVariantCellsValue(
    rowXml,
    variantValues
  );

  if (updatedRow !== rowXml) {
    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    matchedRows++;

    // console.log("[T3][WEIGHT VARIANT OUTPUT]", {
    //   field: weightField,
    //   ...variantValues,
    // });
  }

  continue;
}




    // Set the missing Variant 4 heading in the B2.0 Weights header row.
if (
  rowInfo?.clauseNumber === "B2.0" &&
  rowInfo.label.includes("weights")
) {
  const updatedRow = setCellValue(rowXml, 6, "Variant 4");

  updatedXml =
    updatedXml.slice(0, originalRowIndex) +
    updatedRow +
    updatedXml.slice(originalRowIndex + rowXml.length);

  continue;
}

    if (!rowInfo) {
      continue;
    }

    // Data rows must have clause, label, and value cells.
    if (rowInfo.cellCount < 3) {
      continue;
    }

    if (!rowInfo.clauseNumber) {
      continue;
    }

    const field = clauseFieldMap.get(rowInfo.clauseNumber);

    /**
     * No mapping: clear the value cell.
     */
    if (!field) {
      unmappedRows++;

      const updatedRow = setLastCellValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      if (DOCX_DEBUG) {
        // console.warn(`[DOCX][ROW UNMAPPED] ${rowInfo.clauseNumber} | blank`);
      }

      continue;
    }

    mappedRows++;

    const value = getValueForClause({
      tableData,
      clauseNumber: rowInfo.clauseNumber,
      clauseFieldMap,
    });

    /**
     * Missing or metadata-only value: blank cell.
     */
    if (!hasValue(value)) {
      missingValueRows++;

      const updatedRow = setLastCellValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      // console.log(`[DOCX][ROW BLANK] ${rowInfo.clauseNumber} | ${field.name}`);
      //console.log

      continue;
    }

    /**
     * Format only the actual answer.
     */
    let printableValue = formatFieldValue(value, field);

// Add the selected unit to the inflation pressure values.
if (
  field.name.startsWith("tyreUnladenPressure") &&
  inflationUnits.unladenUnit
) {
  printableValue = `${printableValue} ${inflationUnits.unladenUnit}`;
}

if (
  field.name.startsWith("tyreLadenPressure") &&
  inflationUnits.ladenUnit
) {
  printableValue = `${printableValue} ${inflationUnits.ladenUnit}`;
}

    if (!printableValue) {
      missingValueRows++;

      const updatedRow = setLastCellValue(rowXml, "");

      if (updatedRow !== rowXml) {
        updatedXml =
          updatedXml.slice(0, originalRowIndex) +
          updatedRow +
          updatedXml.slice(originalRowIndex + rowXml.length);
      }

      console.warn(
        `[DOCX][FORMAT EMPTY] ${rowInfo.clauseNumber} | ${field.name}`,
      );

      continue;
    }

    const updatedRow = setLastCellValue(rowXml, printableValue);

    if (updatedRow === rowXml) {
      continue;
    }

    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    matchedRows++;

    // console.log(
    //   `[DOCX][ROW POPULATED] ${rowInfo.clauseNumber} | ` +
    //     `${field.name} | ${printableValue}`,
    // );
  }

  // console.log("[DOCX][T3 SUMMARY]", {
  //   totalTemplateRows: rows.length,
  //   mappedRows,
  //   populatedRows: matchedRows,
  //   rowsWithoutValues: missingValueRows,
  //   unmappedRows,
  // });

  return updatedXml;
};

/* -------------------------------------------------------------------------- */
/* RENDER TABLE 3 DOCX                                                        */
/* -------------------------------------------------------------------------- */

export const renderTable3Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("T3 DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No T3 data found for this submission.");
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
    throw new Error(`T3 data does not belong to submission ${submissionId}.`);
  }

  if (DOCX_DEBUG) {
    // console.log("[DOCX][RENDER START]", {
    //   submissionId,
    //   fieldsCount: fields.length,
    //   tableDataKeys: Object.keys(tableData),
    //   dataKeys: Object.keys(getRawDataObject(tableData)),
    // });
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("Invalid DOCX template: word/document.xml not found.");
  }

  const documentXml = await documentFile.async("string");

  const updatedDocumentXml = patchTable3DocumentXml({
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
    // console.log("[DOCX][RENDER COMPLETE]", {
    //   submissionId,
    //   outputBytes: outputBuffer.length,
    // });
  }

  return outputBuffer;
};
