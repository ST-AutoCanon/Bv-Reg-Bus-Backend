import JSZip from "jszip";

const TABLE_PREFIX = "T11";
const DEBUG = true;

/* -------------------------------------------------------------------------- */
/* XML HELPERS                                                                */
/* -------------------------------------------------------------------------- */

function decodeXml(value = "") {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16)),
    );
}

function escapeXml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeLabel(value = "") {
  return decodeXml(String(value))
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(vehicle identification number|vin)\b/g, " chassis number ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function simplifyLabel(value = "") {
  return normalizeLabel(value)
    .replace(/\b(the|of|and|a|an|for|in|on)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getCellText(cellXml = "") {
  const text = cellXml
    .replace(/<w:tab\b[^>]*\/?>/g, " ")
    .replace(/<w:br\b[^>]*\/?>/g, " ")
    .replace(/<w:cr\b[^>]*\/?>/g, " ")
    .replace(/<[^>]+>/g, "");

  return decodeXml(text).replace(/\s+/g, " ").trim();
}

/* -------------------------------------------------------------------------- */
/* VALUE HELPERS                                                              */
/* -------------------------------------------------------------------------- */

function hasValue(value) {
  if (value === undefined || value === null) return false;

  if (typeof value === "string") {
    return value.trim() !== "";
  }

  if (Array.isArray(value)) {
    return value.some(hasValue);
  }

  return true;
}

function formatValue(value) {
  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(", ");
  }

  if (value && typeof value === "object") {
    for (const key of [
      "value",
      "answer",
      "text",
      "displayValue",
      "selectedValue",
    ]) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        return formatValue(value[key]);
      }
    }

    return "";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return String(value ?? "");
}

function formatFieldValue(value, field = {}) {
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
}

/* -------------------------------------------------------------------------- */
/* FIND SUBMISSION VALUE                                                      */
/* -------------------------------------------------------------------------- */

function findValueByFieldName(data, fieldName, depth = 0) {
  if (
    data === null ||
    data === undefined ||
    depth > 30 ||
    typeof data !== "object"
  ) {
    return undefined;
  }

  const target = String(fieldName).trim().toLowerCase();

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findValueByFieldName(item, fieldName, depth + 1);

      if (hasValue(found)) return found;
    }

    return undefined;
  }

  // First check for an exact field-name match.
  const key = Object.keys(data).find(
    (item) => item.trim().toLowerCase() === target,
  );

  if (key !== undefined) {
    const matchedValue = data[key];

    // Accept primitive values.
    if (
      matchedValue === null ||
      matchedValue === undefined ||
      typeof matchedValue !== "object"
    ) {
      return matchedValue;
    }

    // Accept actual wrapped field values.
    if (Array.isArray(matchedValue)) {
      return matchedValue;
    }

    for (const wrapperKey of [
      "value",
      "answer",
      "text",
      "displayValue",
      "selectedValue",
    ]) {
      if (Object.prototype.hasOwnProperty.call(matchedValue, wrapperKey)) {
        return matchedValue[wrapperKey];
      }
    }

    // Do not return metadata objects such as tableId/clauseNumber.
    return undefined;
  }

  // Search nested sections.
  for (const [nestedKey, nestedValue] of Object.entries(data)) {
    if (
      nestedValue &&
      typeof nestedValue === "object" &&
      !["tableId", "clauseNumber"].includes(nestedKey)
    ) {
      const found = findValueByFieldName(
        nestedValue,
        fieldName,
        depth + 1,
      );

      if (hasValue(found)) return found;
    }
  }

  return undefined;
}

function getFieldValue(field, tableData) {
  if (!field?.name) return undefined;

  const data = tableData?.data ?? tableData;

  return findValueByFieldName(data, field.name);
}

/* -------------------------------------------------------------------------- */
/* FILTER TABLE 11 FIELDS                                                     */
/* -------------------------------------------------------------------------- */

function isTable11Field(field) {
  if (!Array.isArray(field?.tables)) return false;

  return field.tables.some((table) => {
    const normalized = String(table)
      .toUpperCase()
      .replace(/[\s_-]/g, "");

    return normalized === TABLE_PREFIX || normalized.startsWith(TABLE_PREFIX);
  });
}

/* -------------------------------------------------------------------------- */
/* LABEL ALIASES                                                              */
/* -------------------------------------------------------------------------- */

const LABEL_ALIASES = {
  // Manufacturer name and address
  "name and address of the vehicle manufacturer": [
    "name address of the vehicle manufacturer",
    "name and address of the manufacturer",
    "name address of the manufacturer",
    "manufacturer name and address",
    "nameaddressmanufacture",
  ],

  // Basic model
  "name of the basic model": [
    "basic model",
    "basic model name",
    "name basic model",
  ],

  // Variants
  "name of variants if any": [
    "name of variants",
    "variants",
    "variant name",
    "variant names",
  ],

  // Chassis number embossing location
  "place of embossing or etching the chassis number chassis number supporting details by drawing or pictures may be provided if necessary":
    [
      "place of embossing or etching the chassis number",
      "place of embossing",
      "chassis number embossing location",
      "location of chassis number",
      "place of chassis number embossing",
    ],

  // PIN verification plate
  "place of pin verification plate supporting details by drawing or pictures may be provided if necessary":
    [
      "place of pin verification plate",
      "pin verification plate location",
      "location of pin verification plate",
      "place of pin plate",
    ],

  // Local information / importer plate
  "place of local information importer plate if machine imported supporting details by drawing or pictures may be provided if necessary":
    [
      "place of local information importer plate",
      "place of importer plate",
      "local information plate location",
      "importer plate location",
      "local information importer plate",
    ],

  // Month code position
  "position of the code for month of production in the chassis number": [
    "position of month code in chassis number",
    "month code position",
    "position of code for month of production",
    "month production code position",
  ],

  // Year code position
  "position of the code for year of production in the chassis number": [
    "position of year code in chassis number",
    "year code position",
    "position of code for year of production",
    "year production code position",
  ],

  // Chassis number height
  "height of the chassis number chassis number": [
    "height of chassis number",
    "chassis number height",
    "height of vin",
  ],

  // Engine / motor number example
  "example of engine motor no": [
    "example of engine number",
    "example of motor number",
    "engine motor number example",
    "example engine motor number",
  ],

  // Chassis number example
  "example of chassis no chassis number with month and year of manufacture": [
    "example of chassis number with month and year of manufacture",
    "example of chassis number with month year of manufacture",
    "chassis number example",
  ],
};

/* -------------------------------------------------------------------------- */
/* GET FIELD LABELS                                                           */
/* -------------------------------------------------------------------------- */

function getFieldLabels(field) {
  const labels = [field?.label, field?.name]
    .filter(Boolean)
    .map(normalizeLabel);

  const simplifiedLabels = labels.map(simplifyLabel);

  for (const [canonical, aliases] of Object.entries(LABEL_ALIASES)) {
    const all = [canonical, ...aliases].map(normalizeLabel);
    const simplifiedAliases = all.map(simplifyLabel);

    const matched =
      labels.some((label) => all.includes(label)) ||
      simplifiedLabels.some((label) => simplifiedAliases.includes(label));

    if (matched) {
      labels.push(...all);
    }
  }

  return [...new Set(labels.filter(Boolean))];
}

function getTemplateLabelVariants(templateLabel) {
  const normalized = normalizeLabel(templateLabel);

  const variants = [normalized, simplifyLabel(normalized)];

  for (const [canonical, aliases] of Object.entries(LABEL_ALIASES)) {
    const all = [canonical, ...aliases].map(normalizeLabel);
    const simplifiedAliases = all.map(simplifyLabel);

    if (
      all.includes(normalized) ||
      simplifiedAliases.includes(simplifyLabel(normalized))
    ) {
      variants.push(...all);
      variants.push(...simplifiedAliases);
    }
  }

  // Remove explanatory text from long template labels.
  const shortened = normalized
    .replace(
      /\bsupporting details by drawing or pictures may be provided if necessary\b/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+(if any|if machine imported)$/g, "")
    .trim();

  variants.push(shortened);
  variants.push(simplifyLabel(shortened));

  return [...new Set(variants.filter(Boolean))];
}

/* -------------------------------------------------------------------------- */
/* MATCH TEMPLATE LABEL WITH FIELD LABEL                                      */
/* -------------------------------------------------------------------------- */

function findMatchingField(templateLabel, fields) {
  const templateVariants = getTemplateLabelVariants(templateLabel);
  const simplifiedTemplateVariants = templateVariants.map(simplifyLabel);

  // 1. Exact matching
  for (const field of fields) {
    const fieldLabels = getFieldLabels(field);
    const simplifiedFieldLabels = fieldLabels.map(simplifyLabel);

    const matched = fieldLabels.some((label) =>
      templateVariants.includes(label),
    );

    const simplifiedMatched = simplifiedFieldLabels.some((label) =>
      simplifiedTemplateVariants.includes(label),
    );

    if (matched || simplifiedMatched) {
      return field;
    }
  }

  // 2. Partial matching
  for (const field of fields) {
    const fieldLabels = getFieldLabels(field);

    const matched = fieldLabels.some((fieldLabel) => {
      const normalizedField = simplifyLabel(fieldLabel);

      if (normalizedField.length < 10) return false;

      return simplifiedTemplateVariants.some((template) => {
        if (template.length < 10) return false;

        return (
          template.includes(normalizedField) ||
          normalizedField.includes(template)
        );
      });
    });

    if (matched) return field;
  }

  return undefined;
}

/* -------------------------------------------------------------------------- */
/* DOCX ROW / CELL HELPERS                                                    */
/* -------------------------------------------------------------------------- */

function getRows(xml) {
  return [...xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];
}

function getCells(rowXml) {
  return [...rowXml.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map(
    (match) => match[0],
  );
}

/* -------------------------------------------------------------------------- */
/* REPLACE CELL VALUE                                                         */
/* -------------------------------------------------------------------------- */

function replaceCellText(cellXml, value) {
  const paragraphMatch = cellXml.match(/<w:p\b[\s\S]*?<\/w:p>/);

  if (!paragraphMatch) {
    return cellXml;
  }

  const paragraph = paragraphMatch[0];

  const pPr = paragraph.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";

  const firstRun = paragraph.match(/<w:r\b[\s\S]*?<\/w:r>/)?.[0] ?? "";

  const rPr = firstRun.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";

const text = escapeXml(String(value ?? ""));
  const replacement =
    `<w:p>${pPr}` +
    `<w:r>${rPr}` +
    `<w:t xml:space="preserve">${text}</w:t>` +
    `</w:r></w:p>`;

  return cellXml.replace(/<w:p\b[\s\S]*?<\/w:p>/, replacement);
}

function replaceCellAt(rowXml, cellIndex, value) {
  const cells = getCells(rowXml);
  const target = cells[cellIndex];

  if (!target) return rowXml;

  const updated = replaceCellText(target, value);
  const index = rowXml.indexOf(target);

  if (index < 0) return rowXml;

  return rowXml.slice(0, index) + updated + rowXml.slice(index + target.length);
}

/* -------------------------------------------------------------------------- */
/* NORMAL LABEL ROWS                                                          */
/* -------------------------------------------------------------------------- */

function getFirstLabelCellIndex(cells) {
  for (let i = 0; i < cells.length; i++) {
    if (getCellText(cells[i])) {
      return i;
    }
  }

  return -1;
}

function updateLabelledRow(rowXml, fields, tableData) {
  const cells = getCells(rowXml);

  if (cells.length < 2) return rowXml;

  const labelIndex = getFirstLabelCellIndex(cells);

  if (labelIndex < 0) return rowXml;

  const templateLabel = getCellText(cells[labelIndex]);

  const field = findMatchingField(templateLabel, fields);

  if (!field) {
    if (DEBUG && templateLabel) {
      console.log("[DOCX][T11][NO FIELD MATCH]", {
        templateLabel,
        normalizedLabel: normalizeLabel(templateLabel),
        availableFields: fields.map((item) => ({
          name: item.name,
          label: item.label,
          tables: item.tables,
        })),
      });
    }

    return rowXml;
  }

  const value = getFieldValue(field, tableData);

  if (!hasValue(value)) {
    if (DEBUG) {
      console.log("[DOCX][T11][FIELD VALUE EMPTY]", {
        templateLabel,
        fieldName: field.name,
        fieldLabel: field.label,
      });
    }

    return rowXml;
  }

  const valueCellIndex = labelIndex + 1;

  if (!cells[valueCellIndex]) {
    if (DEBUG) {
      console.log("[DOCX][T11][VALUE CELL NOT FOUND]", {
        templateLabel,
        fieldName: field.name,
        cellCount: cells.length,
      });
    }

    return rowXml;
  }

  if (DEBUG) {
    console.log("[DOCX][T11][LABEL MATCH]", {
      templateLabel,
      fieldName: field.name,
      fieldLabel: field.label,
      value: formatValue(value),
    });
  }

const formattedValue = formatFieldValue(value, field);

return replaceCellAt(rowXml, valueCellIndex, formattedValue);}

/* -------------------------------------------------------------------------- */
/* MONTH CODE ROWS                                                            */
/* -------------------------------------------------------------------------- */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function findMonthField(month, fields) {
  const candidates = [
    month,
    `${month} code`,
    `code for ${month}`,
    `${month} month code`,
    `month code ${month}`,
  ].map(normalizeLabel);

  return fields.find((field) =>
    getFieldLabels(field).some((label) => candidates.includes(label)),
  );
}

function updateMonthRow(rowXml, fields, tableData) {
  const cells = getCells(rowXml);

  if (cells.length < 4) return rowXml;

  const monthLabel = getCellText(cells[0]);

  const month = MONTHS.find(
    (item) => normalizeLabel(item) === normalizeLabel(monthLabel),
  );

  if (!month) return rowXml;

  const field = findMonthField(month, fields);

  if (!field) {
    if (DEBUG) {
      console.log("[DOCX][T11][MONTH FIELD NOT FOUND]", {
        month,
      });
    }

    return rowXml;
  }

  const value = getFieldValue(field, tableData);

  if (!hasValue(value)) {
    if (DEBUG) {
      console.log("[DOCX][T11][MONTH VALUE EMPTY]", {
        month,
        fieldName: field.name,
      });
    }

    return rowXml;
  }

  if (DEBUG) {
    console.log("[DOCX][T11][MONTH CODE MATCH]", {
      month,
      fieldName: field.name,
      fieldLabel: field.label,
      value: formatValue(value),
    });
  }

  // Columns: Month | Month Code | Year | Year Code
const formattedValue = formatFieldValue(value, field);

return replaceCellAt(rowXml, 1, formattedValue);}

/* -------------------------------------------------------------------------- */
/* PATCH DOCUMENT XML                                                         */
/* -------------------------------------------------------------------------- */

function patchDocumentXml(documentXml, fields, tableData) {
  const eligibleFields = fields.filter(isTable11Field);

  let updatedRows = 0;

  const updatedXml = documentXml.replace(
    /<w:tr\b[\s\S]*?<\/w:tr>/g,
    (rowXml) => {
      const before = rowXml;

      let after = updateMonthRow(rowXml, eligibleFields, tableData);

      if (after === before) {
        after = updateLabelledRow(rowXml, eligibleFields, tableData);
      }

      if (after !== before) {
        updatedRows++;
      }

      return after;
    },
  );

  console.log("[DOCX][T11][SUMMARY]", {
    totalFields: fields.length,
    table11Fields: eligibleFields.length,
    updatedRows,
  });

  return updatedXml;
}

/* -------------------------------------------------------------------------- */
/* MAIN RENDER FUNCTION                                                       */
/* -------------------------------------------------------------------------- */

export async function renderTable11Docx({
  templateBuffer,
  tableData,
  submissionId,
  fields = [],
}) {
  if (!templateBuffer) {
    throw new Error("Table 11 templateBuffer is required");
  }

  if (!tableData) {
    throw new Error("Table 11 tableData is required");
  }

  if (!Array.isArray(fields)) {
    throw new Error("Table 11 fields must be an array");
  }

  if (DEBUG) {
    console.log("[DOCX][T11][START]", {
      submissionId,
      totalFields: fields.length,
      table11Fields: fields.filter(isTable11Field).length,
      hasTableData: Boolean(tableData),
    });
  }

  const zip = await JSZip.loadAsync(templateBuffer);

  const documentFile = zip.file("word/document.xml");

  if (!documentFile) {
    throw new Error("Invalid DOCX: word/document.xml not found");
  }

  const documentXml = await documentFile.async("string");

  const updatedXml = patchDocumentXml(documentXml, fields, tableData);

  zip.file("word/document.xml", updatedXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: {
      level: 6,
    },
  });
}

export default renderTable11Docx;
