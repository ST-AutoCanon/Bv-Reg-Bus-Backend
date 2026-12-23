import JSZip from "jszip";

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
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(parseInt(code, 16)),
    );
};

const normalizeText = (value) => {
  return decodeXml(String(value ?? ""))
    .replace(/\u00a0/g, " ")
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

/**
 * Normalize numbered table sections.
 *
 * T2     -> T2
 * T2-2   -> T2
 * T2-3   -> T2
 * T7C-1  -> T7C
 * T22-02 -> T22
 */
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
      .replace(/<w:br\b[^>]*\/?>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  ).trim();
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
/* TABLE DATA                                                                  */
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
/* VALUE HELPERS                                                               */
/* -------------------------------------------------------------------------- */

const hasValue = (value) => {
  if (value === undefined || value === null) {
    return false;
  }

  if (typeof value === "string") {
    return value.trim() !== "";
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  return true;
};

const formatValue = (value) => {
  if (value === undefined || value === null) {
    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, item]) => {
        const formatted = formatValue(item);

        if (!formatted) {
          return "";
        }

        return `${key}: ${formatted}`;
      })
      .filter(Boolean)
      .join(", ");
  }

  return String(value);
};


/* -------------------------------------------------------------------------- */
/* APPLY FIELD PREFIX AND SUFFIX                                              */
/* -------------------------------------------------------------------------- */

const formatFieldValue = (value, field = {}) => {
  if (!hasValue(value)) {
    return "";
  }

  const formattedValue = formatValue(value);

  if (!formattedValue) {
    return "";
  }

  const prefix = field.prefix ?? "";
  const suffix = field.suffix ?? "";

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
/* FIND VALUE BY FIELD NAME                                                    */
/* -------------------------------------------------------------------------- */

const findValueByFieldName = (object, fieldName) => {
  if (
    object === null ||
    object === undefined ||
    !fieldName ||
    typeof object !== "object"
  ) {
    return undefined;
  }

  const target = String(fieldName).trim().toLowerCase();

  if (Array.isArray(object)) {
    for (const item of object) {
      const found = findValueByFieldName(item, fieldName);

      if (found !== undefined) {
        return found;
      }
    }

    return undefined;
  }

  // Search matching field names, but do not return metadata objects.
  for (const [key, value] of Object.entries(object)) {
    if (String(key).trim().toLowerCase() === target) {
      if (
        value === null ||
        value === undefined ||
        typeof value !== "object"
      ) {
        return value;
      }

      if (Array.isArray(value)) {
        return value;
      }
    }
  }

  // Search nested sections for dynamic values.
  for (const value of Object.values(object)) {
    if (value && typeof value === "object") {
      const found = findValueByFieldName(value, fieldName);

      if (found !== undefined) {
        return found;
      }
    }
  }

  return undefined;
};


const getVariantValue = (data, fieldName, variant) => {
  const key = `${fieldName}_${variant}`;
  return findValueByFieldName(data, key);
};
/* -------------------------------------------------------------------------- */
/* FIELD DEFINITIONS                                                           */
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
    tables: Array.isArray(field.tables) ? field.tables : [],
  };
};

/* -------------------------------------------------------------------------- */
/* CREATE T2 CLAUSE FIELD MAP                                                  */
/* -------------------------------------------------------------------------- */

const createTable2ClauseFieldMap = (fields = []) => {
  const map = new Map();
  const targetTableName = "T2";

  for (const rawField of fields) {
    const field = normalizeFieldDefinition(rawField);

    if (!field || !field.name) {
      continue;
    }

    for (let i = 0; i < field.tables.length; i++) {
      const fieldTable = normalizeTableIdentifier(field.tables[i]);

      // Match T2, T2-2, T2-3, etc.
      if (fieldTable !== targetTableName) {
        continue;
      }

      let clauseNumber = field.clauseNumbers[i];

      // If only one clause exists, use it for the matching table.
      if (!clauseNumber && field.clauseNumbers.length === 1) {
        clauseNumber = field.clauseNumbers[0];
      }

      if (!clauseNumber) {
        console.warn(`[DOCX] Missing clause number for field "${field.name}"`, {
          tableName: targetTableName,
          tableIndex: i,
          tableIdentifier: field.tables[i],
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
        console.warn(
          `[DOCX] Duplicate T2 clause mapping: ${normalizedClause}`,
          {
            existingField: existingField.name,
            newField: field.name,
          },
        );

        continue;
      }

      map.set(normalizedClause, field);
    }
  }

  console.log(
    "[DOCX] T2 clause mappings:",
    Array.from(map.entries()).map(([clause, field]) => ({
      clause,
      name: field.name,
      label: field.label,
    })),
  );

  return map;
};

/* -------------------------------------------------------------------------- */
/* FIND VALUE FOR CLAUSE                                                       */
/* -------------------------------------------------------------------------- */


const getValueForClause = ({
  tableData,
  clauseNumber,
  clauseFieldMap,
}) => {
  const normalizedClause = normalizeClauseNumber(clauseNumber);

  if (!normalizedClause) {
    return undefined;
  }

  const field = clauseFieldMap.get(normalizedClause);

  if (!field) {
    return undefined;
  }

  const data = getRawDataObject(tableData);

  // Retrieve values from the exact subcategory.
  if (field.subCategoryId) {
    const subCategoryData = data[field.subCategoryId];

    if (!subCategoryData || typeof subCategoryData !== "object") {
      console.warn("[DOCX] Subcategory data not found:", {
        clause: normalizedClause,
        field: field.name,
        subCategoryId: field.subCategoryId,
      });

      return undefined;
    }

    const value = findValueByFieldName(
      subCategoryData,
      field.name
    );

    console.log("[DOCX] Scoped field lookup:", {
      clause: normalizedClause,
      field: field.name,
      subCategoryId: field.subCategoryId,
      value,
    });

    return value;
  }

  // Keep existing behavior for fields without subCategoryId.
  return findValueByFieldName(data, field.name);
};


/* -------------------------------------------------------------------------- */
/* CREATE VALUE PARAGRAPH                                                      */
/* -------------------------------------------------------------------------- */

const createValueParagraph = (existingParagraph, value) => {
  const text = escapeXml(formatValue(value));

  const pPrMatch = existingParagraph?.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/);

  const pPr = pPrMatch?.[0] || "";

  const runMatch = existingParagraph?.match(/<w:r\b[\s\S]*?<\/w:r>/);

  let rPr = "";

  if (runMatch) {
    const rPrMatch = runMatch[0].match(/<w:rPr\b[\s\S]*?<\/w:rPr>/);

    rPr = rPrMatch?.[0] || "";
  }

  return `
    <w:p>
      ${pPr}
      <w:r>
        ${rPr}
        <w:t xml:space="preserve">${text}</w:t>
      </w:r>
    </w:p>
  `.replace(/>\s+</g, "><");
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

  // Preserve cell properties.
  const tcPrMatch = lastCell.match(/<w:tcPr\b[\s\S]*?<\/w:tcPr>/);

  const tcPr = tcPrMatch?.[0] || "";

  // Preserve existing paragraph formatting.
  const paragraphMatch = lastCell.match(/<w:p\b[\s\S]*?<\/w:p>/);

  const existingParagraph = paragraphMatch?.[0] || "";

  const newParagraph = createValueParagraph(existingParagraph, value);

  const newCell = `<w:tc>${tcPr}${newParagraph}</w:tc>`;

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

const setVariantCellsValue = (rowXml, values) => {
  const cells = getCells(rowXml);

  // Technology | Base | Variant 1 | Variant 2
  if (cells.length !== 4) {
    console.warn("[DOCX] Unexpected technology row cell count:", cells.length);
    return rowXml;
  }

  const variantValues = [
    values.base,
    values.variant1,
    values.variant2,
  ];

  let updatedRow = rowXml;

  // Update cells 1, 2 and 3, preserving the technology label.
  for (let i = 2; i >= 0; i--) {
    const cellIndex = i + 1;
    const currentCells = getCells(updatedRow);
    const oldCell = currentCells[cellIndex][0];

    const tcPrMatch = oldCell.match(
      /<w:tcPr\b[\s\S]*?<\/w:tcPr>/
    );

    const tcPr = tcPrMatch?.[0] || "";

    const paragraphMatch = oldCell.match(
      /<w:p\b[\s\S]*?<\/w:p>/
    );

    const existingParagraph = paragraphMatch?.[0] || "";

    const newParagraph = createValueParagraph(
      existingParagraph,
      variantValues[i] ?? ""
    );

    const newCell = `<w:tc>${tcPr}${newParagraph}</w:tc>`;

    const position = updatedRow.indexOf(oldCell);

    updatedRow =
      updatedRow.slice(0, position) +
      newCell +
      updatedRow.slice(position + oldCell.length);
  }

  return updatedRow;
};

/* -------------------------------------------------------------------------- */
/* GET ROW INFORMATION                                                        */
/* -------------------------------------------------------------------------- */

const extractClauseNumber = (value) => {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, "");

  const match = text.match(/^([A-Z]*\d+(?:\.\d+)*)/i);

  return match ? normalizeClauseNumber(match[1]) : "";
};

const getRowInfo = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length < 2) {
    return null;
  }

  const serialNumber = getCellText(cells[0][0]);
  const label = getCellText(cells[1][0]);

  if (!serialNumber && !label) {
    return null;
  }

  return {
    clauseNumber: extractClauseNumber(serialNumber),
    serialNumber,
    label,
    cellCount: cells.length,
  };
};

const VARIANT_FIELDS = {
  regenerativebraking: "regenerativeBraking",
  startstopsystem: "startStopSystem",
  tyrepressuremonitoringsystem: "tyrePressureMonitoringSystem",
  "6ormorespeedtransmission": "sixOrMoreSpeedTransmission",
  anyothertechnology: "anyOtherTechnology",
};

const getTechnologyField = (rowXml) => {
  const cells = getCells(rowXml);

  if (cells.length !== 4) {
    return null;
  }

  // Technology name is in the FIRST cell.
  const label = getCellText(cells[0][0]);

  const normalizedLabel = label.replace(/[^a-z0-9]/g, "");

  return Object.entries(VARIANT_FIELDS).find(([key]) =>
    normalizedLabel.includes(key)
  )?.[1] || null;
};

/* -------------------------------------------------------------------------- */
/* PATCH T2 DOCUMENT XML                                                       */
/* -------------------------------------------------------------------------- */

const patchTable2DocumentXml = ({ documentXml, tableData, fields }) => {
  const rows = getRows(documentXml);

  let updatedXml = documentXml;
  let matchedRows = 0;

  const clauseFieldMap = createTable2ClauseFieldMap(fields);

  console.log(
    "[DOCX] T2 template clauses:",
    rows
      .map((rowMatch) => {
        const rowInfo = getRowInfo(rowMatch[0]);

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

  // Process rows bottom-to-top to preserve original indexes.
  for (let index = rows.length - 1; index >= 0; index--) {
    const rowMatch = rows[index];
    const rowXml = rowMatch[0];
    const originalRowIndex = rowMatch.index;

    const rowInfo = getRowInfo(rowXml);


   // Handle Base, Variant 1 and Variant 2 technology rows.
const technologyField = getTechnologyField(rowXml);

if (technologyField) {
  const data = getRawDataObject(tableData);

  const variantValues = {
    base: getVariantValue(data, technologyField, "base"),
    variant1: getVariantValue(data, technologyField, "variant1"),
    variant2: getVariantValue(data, technologyField, "variant2"),
  };

  const updatedRow = setVariantCellsValue(
    rowXml,
    variantValues
  );

  if (updatedRow !== rowXml) {
    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    matchedRows++;

    console.log("[DOCX] T2 technology variants:", {
      field: technologyField,
      ...variantValues,
    });
  }

  continue;
}

    if (!rowInfo) {
      continue;
    }

    // Expected data row: clause, label, value.
    if (rowInfo.cellCount < 3) {
      continue;
    }

    if (!rowInfo.clauseNumber) {
      continue;
    }

    const field = clauseFieldMap.get(rowInfo.clauseNumber);

    if (!field) {
      continue;
    }

    const value = getValueForClause({
  tableData,
  clauseNumber: rowInfo.clauseNumber,
  clauseFieldMap,
});

    
const finalValue = hasValue(value)
  ? formatFieldValue(value, field)
  : "";

const updatedRow = setLastCellValue(rowXml, finalValue);


if (updatedRow === rowXml) {
  continue;
}

    

    updatedXml =
      updatedXml.slice(0, originalRowIndex) +
      updatedRow +
      updatedXml.slice(originalRowIndex + rowXml.length);

    matchedRows++;

    console.log(
      `[DOCX] T2 | ${rowInfo.clauseNumber} | ` +
        `${field.name} | ${formatValue(value)}`,
    );
  }

  console.log(`[DOCX] T2 | Total rows populated: ${matchedRows}`);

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
/* RENDER TABLE 2 DOCX                                                         */
/* -------------------------------------------------------------------------- */

export const renderTable2Docx = async ({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) => {
  if (!templateBuffer) {
    throw new Error("T2 DOCX template is missing.");
  }

  if (!tableData) {
    throw new Error("No T2 data found for this submission.");
  }

  if (!submissionId) {
    throw new Error("Submission ID is required.");
  }

  if (!Array.isArray(fields)) {
    throw new Error("Field definitions must be an array.");
  }

  // Validate that the data belongs to this submission.
  if (
    tableData.submissionId &&
    String(tableData.submissionId) !== String(submissionId)
  ) {
    throw new Error(`T2 data does not belong to submission ${submissionId}.`);
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("Invalid DOCX template: word/document.xml not found.");
  }

  const documentXml = await documentFile.async("string");

     let updatedDocumentXml = patchTable2DocumentXml({
    documentXml,
    tableData,
    fields,
  });
  // Remove trailing explicit page breaks.
updatedDocumentXml = removeTrailingPageBreaks(updatedDocumentXml);

  // Replace only document.xml.
  zip.file("word/document.xml", updatedDocumentXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });
};
