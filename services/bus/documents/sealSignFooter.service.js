import { SyntaxValidator } from "fast-xml-validator";

const DOCUMENT_XML_PATH = "word/document.xml";
const DOCUMENT_RELS_PATH = "word/_rels/document.xml.rels";
const CONTENT_TYPES_PATH = "[Content_Types].xml";

const IMAGE_RELATIONSHIP_TYPE =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image";

const IMAGE_CONTENT_TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/* -------------------------------------------------------------------------- */
/* GENERAL XML HELPERS                                                        */
/* -------------------------------------------------------------------------- */

const escapeXml = (value = "") =>
  String(value)
    .replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      "",
    )
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const decodeXml = (value = "") =>
  String(value)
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

const normalizeText = (value = "") =>
  decodeXml(String(value))
    .replace(/<[^>]+>/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * Normalizes footer labels so "Name :", "Name:" and " name : "
 * are all treated as the same label.
 */
const normalizeLabel = (value = "") =>
  normalizeText(value)
    .replace(/\s*:\s*/g, ":")
    .replace(/\s+/g, " ")
    .trim();

const getAttribute = (xmlTag, attributeName) => {
  const escapedName = attributeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const match = String(xmlTag).match(
    new RegExp(`(?:^|\\s)${escapedName}="([^"]*)"`, "i"),
  );

  return match ? decodeXml(match[1]) : "";
};

const getDirectory = (filePath) => {
  const normalized = String(filePath).replace(/\\/g, "/");
  const index = normalized.lastIndexOf("/");

  return index === -1 ? "" : normalized.slice(0, index);
};

const getFileName = (filePath) =>
  String(filePath).replace(/\\/g, "/").split("/").pop();

const resolvePackageTarget = (sourcePartPath, target) => {
  const cleanTarget = decodeXml(String(target || ""))
    .replace(/\\/g, "/")
    .split("#")[0];

  if (!cleanTarget) return "";

  const combined = cleanTarget.startsWith("/")
    ? cleanTarget.slice(1)
    : `${getDirectory(sourcePartPath)}/${cleanTarget}`;

  const parts = [];

  for (const part of combined.split("/")) {
    if (!part || part === ".") continue;

    if (part === "..") {
      parts.pop();
      continue;
    }

    parts.push(part);
  }

  return parts.join("/");
};

const getRelativePackageTarget = (sourcePartPath, targetPartPath) => {
  const sourceDirectory = getDirectory(sourcePartPath);
  const sourceParts = sourceDirectory ? sourceDirectory.split("/") : [];
  const targetParts = String(targetPartPath).split("/");

  while (
    sourceParts.length &&
    targetParts.length &&
    sourceParts[0] === targetParts[0]
  ) {
    sourceParts.shift();
    targetParts.shift();
  }

  return [...sourceParts.map(() => ".."), ...targetParts].join("/");
};

const getParagraphs = (xml) => [
  ...String(xml).matchAll(/<w:p\b[\s\S]*?<\/w:p>/g),
];

const getRows = (xml) => [...String(xml).matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)];

const getCells = (xml) => [...String(xml).matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];

// const getParagraphText = (paragraphXml) =>
//   normalizeText(
//     String(paragraphXml)
//       .replace(/<w:tab\b[^>]*\/?>/g, " ")
//       .replace(/<w:br\b[^>]*\/?>/g, " ")
//       .replace(/<[^>]+>/g, " "),
//   );

const getParagraphText = (paragraphXml) =>
  normalizeText(
    String(paragraphXml)
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  );

const getCellText = (cellXml) =>
  normalizeText(
    String(cellXml)
      .replace(/<w:tab\b[^>]*\/?>/g, " ")
      .replace(/<w:br\b[^>]*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  );

/* -------------------------------------------------------------------------- */
/* SEAL & SIGN VALUES                                                         */
/* -------------------------------------------------------------------------- */

const getSealSignValue = (sealSign, key) => {
  if (!sealSign || sealSign[key] == null) return "";

  return String(sealSign[key]).trim();
};

/* -------------------------------------------------------------------------- */
/* CURRENT DATE                                                               */
/* -------------------------------------------------------------------------- */

const getCurrentDate = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date());

  const day = parts.find((part) => part.type === "day").value;
  const month = parts.find((part) => part.type === "month").value;
  const year = parts.find((part) => part.type === "year").value;

  return `${day}-${month}-${year}`;
};

const toBuffer = (value) => {
  if (!value) return null;

  if (Buffer.isBuffer(value)) return value;

  if (value instanceof Uint8Array) {
    return Buffer.from(value);
  }

  throw new Error("Seal & Sign image must be a Buffer or Uint8Array.");
};

const detectImageType = (buffer) => {
  // PNG
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }

  // JPEG / JPG
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpg";
  }

  // WEBP (RIFF....WEBP)
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }

  throw new Error(
    "Unsupported Seal & Sign image. Only PNG, JPG, JPEG, and WEBP images are supported.",
  );
};

/* -------------------------------------------------------------------------- */
/* FOOTER DISCOVERY                                                           */
/* -------------------------------------------------------------------------- */

const discoverFooterParts = async (zip) => {
  console.log("[Seal & Sign] Starting footer discovery...");

  const relationshipsFile = zip.file(DOCUMENT_RELS_PATH);

  if (!relationshipsFile) {
    console.error(`[Seal & Sign] Missing ${DOCUMENT_RELS_PATH}.`);
    return [];
  }

  const relationshipsXml = await relationshipsFile.async("string");

  const relationshipTags = [
    ...relationshipsXml.matchAll(/<Relationship\b[^>]*\/?>/g),
  ];

  console.log(
    `[Seal & Sign] Found ${relationshipTags.length} document relationships.`,
  );

  const footerPaths = new Set();

  for (const match of relationshipTags) {
    const tag = match[0];

    const type = getAttribute(tag, "Type");
    const target = getAttribute(tag, "Target");
    const targetMode = getAttribute(tag, "TargetMode");

    if (
      targetMode.toLowerCase() === "external" ||
      !type.endsWith("/footer") ||
      !target
    ) {
      continue;
    }

    const footerPath = resolvePackageTarget(DOCUMENT_XML_PATH, target);

    console.log("[Seal & Sign] Footer relationship found:", {
      target,
      resolvedPath: footerPath,
      existsInZip: Boolean(zip.file(footerPath)),
    });

    if (footerPath && zip.file(footerPath)) {
      footerPaths.add(footerPath);
    }
  }

  const discovered = [...footerPaths];

  console.log("[Seal & Sign] Discovered footer files:", discovered);

  return discovered;
};

/* -------------------------------------------------------------------------- */
/* FOOTER IMAGE RELATIONSHIPS                                                 */
/* -------------------------------------------------------------------------- */

const getFooterRelationshipsPath = (footerPath) => {
  const directory = getDirectory(footerPath);
  const fileName = getFileName(footerPath);

  return `${directory}/_rels/${fileName}.rels`;
};

const getNextRelationshipId = (relationshipsXml) => {
  const ids = [...String(relationshipsXml).matchAll(/\bId="rId(\d+)"/g)].map(
    (match) => Number(match[1]),
  );

  return `rId${Math.max(0, ...ids) + 1}`;
};

const addImageRelationship = async ({ zip, footerPath, imagePath }) => {
  const relationshipsPath = getFooterRelationshipsPath(footerPath);
  const relationshipsFile = zip.file(relationshipsPath);

  let relationshipsXml = relationshipsFile
    ? await relationshipsFile.async("string")
    : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;

  const existingRelationships = [
    ...relationshipsXml.matchAll(/<Relationship\b[^>]*\/?>/g),
  ];

  for (const match of existingRelationships) {
    const tag = match[0];

    if (
      getAttribute(tag, "Type") === IMAGE_RELATIONSHIP_TYPE &&
      resolvePackageTarget(footerPath, getAttribute(tag, "Target")) ===
        imagePath
    ) {
      const existingId = getAttribute(tag, "Id");

      console.log("[Seal & Sign] Reusing image relationship:", {
        footerPath,
        existingId,
        imagePath,
      });

      return existingId;
    }
  }

  const relationshipId = getNextRelationshipId(relationshipsXml);
  const relativeTarget = getRelativePackageTarget(footerPath, imagePath);

  const relationshipXml =
    `<Relationship ` +
    `Id="${relationshipId}" ` +
    `Type="${IMAGE_RELATIONSHIP_TYPE}" ` +
    `Target="${escapeXml(relativeTarget)}"/>`;

  relationshipsXml = relationshipsXml.replace(
    "</Relationships>",
    `${relationshipXml}</Relationships>`,
  );

  zip.file(relationshipsPath, relationshipsXml);

  console.log("[Seal & Sign] Added image relationship:", {
    footerPath,
    relationshipsPath,
    relationshipId,
    relativeTarget,
  });

  return relationshipId;
};

/* -------------------------------------------------------------------------- */
/* CONTENT TYPES                                                              */
/* -------------------------------------------------------------------------- */

const ensureImageContentType = async (zip, extension) => {
  const contentType = IMAGE_CONTENT_TYPES[extension];

  if (!contentType) {
    throw new Error(`Unsupported image extension: ${extension}`);
  }

  const contentTypesFile = zip.file(CONTENT_TYPES_PATH);

  if (!contentTypesFile) {
    throw new Error("DOCX [Content_Types].xml file is missing.");
  }

  let contentTypesXml = await contentTypesFile.async("string");

  const existingTags = [...contentTypesXml.matchAll(/<Default\b[^>]*\/?>/g)];

  const alreadyExists = existingTags.some(
    (match) =>
      getAttribute(match[0], "Extension").toLowerCase() ===
      extension.toLowerCase(),
  );

  if (!alreadyExists) {
    const defaultXml = `<Default Extension="${extension}" ContentType="${contentType}"/>`;

    contentTypesXml = contentTypesXml.replace(
      "</Types>",
      `${defaultXml}</Types>`,
    );

    zip.file(CONTENT_TYPES_PATH, contentTypesXml);

    console.log(`[Seal & Sign] Added content type for .${extension}.`);
  } else {
    console.log(`[Seal & Sign] Content type for .${extension} already exists.`);
  }
};

/* -------------------------------------------------------------------------- */
/* TEXT INSERTION                                                             */
/* -------------------------------------------------------------------------- */

const createTextRun = (value, paragraphXml = "") => {
  const runs = [
    ...String(paragraphXml).matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g),
  ];

  const lastRun = runs.at(-1)?.[0] || "";

  let runProperties =
    lastRun.match(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/)?.[0] || "";

  if (!runProperties) {
    runProperties = "<w:rPr/>";
  }

  // Replace existing color with black, or add black if missing.
  if (/<w:color\b[^>]*\/>/.test(runProperties)) {
    runProperties = runProperties.replace(
      /<w:color\b[^>]*\/>/,
      '<w:color w:val="000000"/>',
    );
  } else if (/<w:color\b[^>]*>[\s\S]*?<\/w:color>/.test(runProperties)) {
    runProperties = runProperties.replace(
      /<w:color\b[^>]*>[\s\S]*?<\/w:color>/,
      '<w:color w:val="000000"/>',
    );
  } else {
    runProperties = runProperties.replace(
      /<w:rPr\b[^>]*\/>/,
      '<w:rPr><w:color w:val="000000"/></w:rPr>',
    );

    if (!runProperties.includes("<w:color")) {
      runProperties = runProperties.replace(
        /<\/w:rPr>/,
        '<w:color w:val="000000"/></w:rPr>',
      );
    }
  }

  return (
    `<w:r>${runProperties}` +
    `<w:t xml:space="preserve">${escapeXml(value)}</w:t>` +
    `</w:r>`
  );
};

const appendTextToParagraph = (paragraphXml, value) => {
  if (!value) return paragraphXml;

  if (/^<w:p\b[^>]*\/>$/.test(paragraphXml.trim())) {
    const openingTag = paragraphXml.trim().replace(/\/>$/, ">");

    return `${openingTag}${createTextRun(value, "")}</w:p>`;
  }

  return paragraphXml.replace(
    /<\/w:p>\s*$/,
    `${createTextRun(value, paragraphXml)}</w:p>`,
  );
};

/**
 * Patches a footer label.
 *
 * matchOccurrence:
 *   "first" = first matching label
 *   "last"  = last matching label
 *
 * The last occurrence is used for Name and Designation because the
 * footer can contain both Test Agency and Manufacturer fields.
 */
// const patchLabelValue = (
//   footerXml,
//   {
//     footerPath,
//     fieldName,
//     labels,
//     value,
//     nextParagraphWhenEmpty = false,
//     matchOccurrence = "first",
//   },
// ) => {
//   if (!value) {
//     console.log(
//       `[Seal & Sign] ${footerPath}: ${fieldName} is empty. Skipping.`,
//     );

//     return footerXml;
//   }

//   const paragraphs = getParagraphs(footerXml);
//   const normalizedLabels = labels.map(normalizeLabel);

//   console.log(`[Seal & Sign][DEBUG] Searching ${fieldName}:`, {
//     labels: normalizedLabels,
//     value,
//     matchOccurrence,
//     paragraphs: paragraphs.map((item, index) => ({
//       index,
//       text: getParagraphText(item[0]),
//       normalized: normalizeLabel(getParagraphText(item[0])),
//     })),
//   });

//   const matchingIndexes = [];

//   for (let index = 0; index < paragraphs.length; index++) {
//     const paragraphText = getParagraphText(paragraphs[index][0]);
//     const normalizedParagraph = normalizeLabel(paragraphText);

//     if (normalizedLabels.some((label) => normalizedParagraph.includes(label))) {
//       matchingIndexes.push(index);
//     }
//   }

//   if (!matchingIndexes.length) {
//     console.warn(
//       `[Seal & Sign] ${footerPath}: Could not find label for ${fieldName}.`,
//       {
//         searchedLabels: labels,
//         paragraphsFound: paragraphs.length,
//         paragraphTexts: paragraphs.map((item) => getParagraphText(item[0])),
//       },
//     );

//     return footerXml;
//   }

//   const targetIndex =
//     matchOccurrence === "last"
//       ? matchingIndexes[matchingIndexes.length - 1]
//       : matchingIndexes[0];

//   const labelParagraph = paragraphs[targetIndex][0];
//   const labelText = getParagraphText(labelParagraph);
//   const normalizedValue = normalizeText(value);

//   console.log(`[Seal & Sign][DEBUG] Selected label for ${fieldName}:`, {
//     targetIndex,
//     matchingIndexes,
//     labelText,
//     value,
//   });

//   if (normalizeText(labelText).includes(normalizedValue)) {
//     console.log(
//       `[Seal & Sign] ${footerPath}: ${fieldName} already appears populated.`,
//     );

//     return footerXml;
//   }

//   let destination = labelParagraph;
//   let destinationIndex = targetIndex;

//   if (nextParagraphWhenEmpty && paragraphs[targetIndex + 1]) {
//     const nextParagraph = paragraphs[targetIndex + 1][0];

//     if (!getParagraphText(nextParagraph)) {
//       destination = nextParagraph;
//       destinationIndex = targetIndex + 1;
//     }
//   }

//   const textToInsert = destination === labelParagraph ? ` ${value}` : value;

//   const updatedParagraph = appendTextToParagraph(destination, textToInsert);

//   console.log(`[Seal & Sign][VERIFY] ${fieldName}:`, {
//     insertedValue: value,
//     updatedParagraphText: getParagraphText(updatedParagraph),
//     containsValue: getParagraphText(updatedParagraph).includes(
//       normalizeText(value),
//     ),
//   });

//   if (updatedParagraph === destination) {
//     console.warn(
//       `[Seal & Sign] ${footerPath}: Paragraph was not changed for ${fieldName}.`,
//     );

//     return footerXml;
//   }

//   const start = paragraphs[destinationIndex].index;

//   console.log(
//     `[Seal & Sign] ${footerPath}: Inserting ${fieldName} at paragraph ${destinationIndex}.`,
//   );

//   return (
//     footerXml.slice(0, start) +
//     updatedParagraph +
//     footerXml.slice(start + destination.length)
//   );
// };

const patchLabelValue = (
  footerXml,
  {
    footerPath,
    fieldName,
    labels,
    value,
    nextParagraphWhenEmpty = false,
    matchOccurrence = "first",
  },
) => {
  if (!value) {
    console.log(
      `[Seal & Sign] ${footerPath}: ${fieldName} is empty. Skipping.`,
    );

    return footerXml;
  }

  const paragraphs = getParagraphs(footerXml);
  const normalizedLabels = labels.map(normalizeLabel);

  console.log(`[Seal & Sign][DEBUG] Searching ${fieldName}:`, {
    labels: normalizedLabels,
    value,
    matchOccurrence,
    paragraphs: paragraphs.map((item, index) => ({
      index,
      text: getParagraphText(item[0]),
      normalized: normalizeLabel(getParagraphText(item[0])),
    })),
  });

  const matchingIndexes = [];

  for (let index = 0; index < paragraphs.length; index++) {
    const paragraphText = getParagraphText(paragraphs[index][0]);
    const normalizedParagraph = normalizeLabel(paragraphText);

    if (normalizedLabels.some((label) => normalizedParagraph.includes(label))) {
      matchingIndexes.push(index);
    }
  }

  if (!matchingIndexes.length) {
    console.warn(
      `[Seal & Sign] ${footerPath}: Could not find label for ${fieldName}.`,
      {
        searchedLabels: labels,
        paragraphsFound: paragraphs.length,
        paragraphTexts: paragraphs.map((item) => getParagraphText(item[0])),
      },
    );

    return footerXml;
  }

  const targetIndex =
    matchOccurrence === "last"
      ? matchingIndexes[matchingIndexes.length - 1]
      : matchingIndexes[0];

  const labelParagraph = paragraphs[targetIndex][0];
  const labelText = getParagraphText(labelParagraph);
  const normalizedValue = normalizeText(value);

  console.log(`[Seal & Sign][DEBUG] Selected label for ${fieldName}:`, {
    targetIndex,
    matchingIndexes,
    labelText,
    value,
  });

  if (normalizeText(labelText).includes(normalizedValue)) {
    console.log(
      `[Seal & Sign] ${footerPath}: ${fieldName} already appears populated.`,
    );

    return footerXml;
  }

  let destination = labelParagraph;
  let destinationIndex = targetIndex;

  if (nextParagraphWhenEmpty && paragraphs[targetIndex + 1]) {
    const nextParagraph = paragraphs[targetIndex + 1][0];

    if (!getParagraphText(nextParagraph).trim()) {
      destination = nextParagraph;
      destinationIndex = targetIndex + 1;
    }
  }

  let updatedParagraph;

  // Special handling only for Manufacturer and Designation.
  if (
    ["manufacturer", "designation"].includes(fieldName) &&
    destination === labelParagraph
  ) {
    // Remove manual line breaks that force the value below its label.
    const cleanedParagraph = destination.replace(
      /<w:(?:br|cr|lastRenderedPageBreak)\b[^>]*\/?>/gi,
      "",
    );

    // Preserve formatting from the existing paragraph's last run.
    const textRun = createTextRun(` ${String(value).trim()}`, cleanedParagraph);

    updatedParagraph = cleanedParagraph.replace(
      /<\/w:p>\s*$/,
      `${textRun}</w:p>`,
    );

    console.log(`[Seal & Sign][${fieldName.toUpperCase()}] Inline insertion:`, {
      originalText: getParagraphText(destination),
      updatedText: getParagraphText(updatedParagraph),
      value,
    });
  } else {
    // Existing behavior for Document Number, Date, Name, etc.
    const textToInsert = destination === labelParagraph ? ` ${value}` : value;

    updatedParagraph = appendTextToParagraph(destination, textToInsert);
  }

  console.log(`[Seal & Sign][VERIFY] ${fieldName}:`, {
    insertedValue: value,
    updatedParagraphText: getParagraphText(updatedParagraph),
    containsValue: normalizeText(getParagraphText(updatedParagraph)).includes(
      normalizedValue,
    ),
  });

  if (updatedParagraph === destination) {
    console.warn(
      `[Seal & Sign] ${footerPath}: Paragraph was not changed for ${fieldName}.`,
    );

    return footerXml;
  }

  const start = paragraphs[destinationIndex].index;

  console.log(
    `[Seal & Sign] ${footerPath}: Inserting ${fieldName} at paragraph ${destinationIndex}.`,
  );

  return (
    footerXml.slice(0, start) +
    updatedParagraph +
    footerXml.slice(start + destination.length)
  );
};


const enableManufacturerAndDesignationWrapping = (footerXml) => {
  const rows = getRows(footerXml);

  // Process rows from bottom to top to preserve XML indexes.
  for (let rowIndex = rows.length - 1; rowIndex >= 0; rowIndex--) {
    const rowXml = rows[rowIndex][0];
    const cells = getCells(rowXml);

    const hasTargetField = cells.some((cell) => {
      const text = getCellText(cell[0]).toLowerCase();

      return text.includes("manufacturer") || text.includes("designation");
    });

    if (!hasTargetField) continue;

    let updatedRow = rowXml;
    const updatedCells = getCells(updatedRow);

    // Enable automatic wrapping in Manufacturer and Designation cells.
    for (let cellIndex = updatedCells.length - 1; cellIndex >= 0; cellIndex--) {
      const cellXml = updatedCells[cellIndex][0];
      const cellText = getCellText(cellXml).toLowerCase();

      const isTargetCell =
        cellText.includes("manufacturer") || cellText.includes("designation");

      if (!isTargetCell) continue;

      let updatedCell = cellXml;

      // Remove all no-wrap settings.
      updatedCell = updatedCell.replace(
        /<w:noWrap\b[^>]*\/?>[\s\S]*?<\/w:noWrap>/gi,
        "",
      );

      updatedCell = updatedCell.replace(/<w:noWrap\b[^>]*\/>/gi, "");

      // Remove fit-to-cell formatting.
      updatedCell = updatedCell.replace(
        /<w:tcFitText\b[^>]*\/?>[\s\S]*?<\/w:tcFitText>/gi,
        "",
      );

      updatedCell = updatedCell.replace(/<w:tcFitText\b[^>]*\/>/gi, "");

      // Remove run-level text fitting.
      updatedCell = updatedCell.replace(
        /<w:fitText\b[^>]*\/?>[\s\S]*?<\/w:fitText>/gi,
        "",
      );

      updatedCell = updatedCell.replace(/<w:fitText\b[^>]*\/>/gi, "");

      // Update cell in row.
      updatedRow =
        updatedRow.slice(0, updatedCells[cellIndex].index) +
        updatedCell +
        updatedRow.slice(updatedCells[cellIndex].index + cellXml.length);
    }

    // Allow rows to expand when text moves to another line.
    updatedRow = updatedRow.replace(
      /<w:trHeight\b([^>]*?)(\/?)>/gi,
      (match, attributes, selfClosing) => {
        if (/w:hRule\s*=\s*["']exact["']/i.test(attributes)) {
          return `<w:trHeight${attributes.replace(
            /w:hRule\s*=\s*["']exact["']/i,
            'w:hRule="atLeast"',
          )}${selfClosing}>`;
        }

        return match;
      },
    );

    // Save updated row.
    if (updatedRow !== rowXml) {
      footerXml =
        footerXml.slice(0, rows[rowIndex].index) +
        updatedRow +
        footerXml.slice(rows[rowIndex].index + rowXml.length);
    }
  }

  return footerXml;
};


/* -------------------------------------------------------------------------- */
/* IMAGE NAMESPACE FIX                                                        */
/* -------------------------------------------------------------------------- */

const ensureDrawingNamespaces = (footerXml) => {
  const namespaces = {
    r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
    a: "http://schemas.openxmlformats.org/drawingml/2006/main",
    pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
  };

  return footerXml.replace(/<w:ftr\b[^>]*>/, (rootTag) => {
    let updatedRoot = rootTag;

    for (const [prefix, uri] of Object.entries(namespaces)) {
      if (!new RegExp(`xmlns:${prefix}=`).test(updatedRoot)) {
        updatedRoot = updatedRoot.replace(/>$/, ` xmlns:${prefix}="${uri}">`);
      }
    }

    return updatedRoot;
  });
};

/* -------------------------------------------------------------------------- */
/* SIGNATURE IMAGE DRAWING                                                    */
/* -------------------------------------------------------------------------- */


const createSignatureDrawing = (relationshipId, drawingId = 1) => {

  const width = 548640; // 0.6 inches
  const height = 548640; // 0.6 inches
  return `
<w:r>
  <w:drawing>
    <wp:inline distT="0" distB="0" distL="0" distR="0">
      <wp:extent cx="${width}" cy="${height}"/>
      <wp:effectExtent l="0" t="0" r="0" b="0"/>

      <wp:docPr id="${drawingId}" name="Manufacturer Seal"/>

      <wp:cNvGraphicFramePr>
        <a:graphicFrameLocks noChangeAspect="1"/>
      </wp:cNvGraphicFramePr>

      <a:graphic>
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic>
            <pic:nvPicPr>
              <pic:cNvPr id="${drawingId}" name="Manufacturer Seal"/>
              <pic:cNvPicPr/>
            </pic:nvPicPr>

            <pic:blipFill>
              <a:blip r:embed="${relationshipId}"/>
              <a:stretch>
                <a:fillRect/>
              </a:stretch>
            </pic:blipFill>

            <pic:spPr>
              <a:xfrm>
                <a:off x="0" y="0"/>
                <a:ext cx="${width}" cy="${height}"/>
              </a:xfrm>

              <a:prstGeom prst="rect">
                <a:avLst/>
              </a:prstGeom>
            </pic:spPr>

          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline>
  </w:drawing>
</w:r>`.trim();
};


const centerSignatureCell = (cellXml) => {
  let updatedCell = cellXml;

  // Center the paragraph containing the image.
  updatedCell = updatedCell.replace(
    /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g,
    (paragraphXml) => {
      if (/<w:pPr\b[^>]*>/.test(paragraphXml)) {
        if (/<w:jc\b[^>]*\/>/.test(paragraphXml)) {
          return paragraphXml.replace(
            /<w:jc\b[^>]*\/>/,
            '<w:jc w:val="center"/>',
          );
        }

        return paragraphXml.replace(
          /<w:pPr\b[^>]*>/,
          '$&<w:jc w:val="center"/>',
        );
      }

      return paragraphXml.replace(
        /<w:p\b([^>]*)>/,
        '<w:p$1><w:pPr><w:jc w:val="center"/></w:pPr>',
      );
    },
  );

  // Vertically center the image inside its table cell.
  if (/<w:tcPr\b[^>]*>/.test(updatedCell)) {
    if (/<w:vAlign\b[^>]*\/>/.test(updatedCell)) {
      updatedCell = updatedCell.replace(
        /<w:vAlign\b[^>]*\/>/,
        '<w:vAlign w:val="center"/>',
      );
    } else {
      updatedCell = updatedCell.replace(
        /<\/w:tcPr>/,
        '<w:vAlign w:val="center"/></w:tcPr>',
      );
    }
  }

  return updatedCell;
};



const insertSignatureImage = (footerXml, relationshipId, footerPath) => {
  const rows = getRows(footerXml);

  console.log(
    `[Seal & Sign] ${footerPath}: Searching ${rows.length} footer rows for Manufacturer.`,
  );

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const rowXml = rows[rowIndex][0];
    const cells = getCells(rowXml);

    // Find Manufacturer cell.
    const manufacturerCellIndex = cells.findIndex((cell) => {
      const text = normalizeLabel(getCellText(cell[0]));

      console.log("[Seal & Sign][IMAGE DEBUG] Manufacturer cell:", {
        rowIndex,
        text,
      });

      return text.includes("manufacturer");
    });

    if (manufacturerCellIndex === -1) continue;

    console.log(
      `[Seal & Sign] ${footerPath}: Manufacturer found in row ${rowIndex}, column ${manufacturerCellIndex}.`,
    );

    // Signature image is placed in the next row.
    const nextRow = rows[rowIndex + 1];

    if (!nextRow) {
      console.warn(
        `[Seal & Sign] ${footerPath}: No signature row found below Manufacturer.`,
      );

      return footerXml;
    }

    const nextRowXml = nextRow[0];
    const nextCells = getCells(nextRowXml);
    const signatureCell = nextCells[manufacturerCellIndex];

    if (!signatureCell) {
      console.warn(
        `[Seal & Sign] ${footerPath}: Signature cell not found in corresponding column.`,
      );

      return footerXml;
    }

    const signatureCellXml = signatureCell[0];

    // Prevent duplicate image insertion.
    if (signatureCellXml.includes(relationshipId)) {
      console.log(
        `[Seal & Sign] ${footerPath}: Signature image already exists.`,
      );

      return footerXml;
    }

    const drawing = createSignatureDrawing(relationshipId);
    const paragraphs = getParagraphs(signatureCellXml);

    let updatedCellXml;

    /* -------------------------------------------------------------- */
    /* CENTER IMAGE PARAGRAPH                                         */
    /* -------------------------------------------------------------- */

    const centerImageParagraph = (paragraphXml) => {
      let updated = paragraphXml;

      if (/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/.test(updated)) {
        updated = updated.replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/, (pPr) => {
          let result = pPr;

          // Remove existing paragraph indentation.
          result = result.replace(/<w:ind\b[^>]*\/>/g, "");

          // Remove existing tab stops that can shift the image.
          result = result.replace(/<w:tabs\b[^>]*>[\s\S]*?<\/w:tabs>/g, "");

          // Remove existing justification.
          result = result.replace(/<w:jc\b[^>]*\/>/g, "");

          // Add clean center alignment.
          result = result.replace(
            /<\/w:pPr>/,
            '<w:ind w:left="0" w:right="0" w:firstLine="0"/>' +
              '<w:jc w:val="center"/>' +
              "</w:pPr>",
          );

          return result;
        });
      } else {
        updated = updated.replace(
          /(<w:p\b[^>]*>)/,
          "$1<w:pPr>" +
            '<w:ind w:left="0" w:right="0" w:firstLine="0"/>' +
            '<w:jc w:val="center"/>' +
            "</w:pPr>",
        );
      }

      return updated;
    };
    /* -------------------------------------------------------------- */
    /* INSERT IMAGE                                                   */
    /* -------------------------------------------------------------- */

    if (paragraphs.length > 0) {
      const paragraphXml = paragraphs[0][0];

      // Insert drawing into the existing paragraph.
      let updatedParagraph = paragraphXml.replace(
        /<\/w:p>\s*$/,
        `${drawing}</w:p>`,
      );

      if (updatedParagraph === paragraphXml) {
        console.warn(
          `[Seal & Sign] ${footerPath}: Could not insert drawing into paragraph.`,
        );

        return footerXml;
      }

      // Center image horizontally.
      updatedParagraph = centerImageParagraph(updatedParagraph);

      // Replace only the image paragraph.
      updatedCellXml =
        signatureCellXml.slice(0, paragraphs[0].index) +
        updatedParagraph +
        signatureCellXml.slice(paragraphs[0].index + paragraphXml.length);
    } else {
      // Create a new centered paragraph if the cell is empty.
      updatedCellXml = signatureCellXml.replace(
        /<\/w:tc>\s*$/,
        `<w:p>
          <w:pPr>
            <w:jc w:val="center"/>
          </w:pPr>
          ${drawing}
        </w:p></w:tc>`,
      );
    }

    /* -------------------------------------------------------------- */
    /* CENTER IMAGE CELL VERTICALLY                                   */
    /* -------------------------------------------------------------- */

    // Apply vertical alignment to the cell without changing
    // horizontal alignment of other paragraphs.
    if (/<w:tcPr\b[^>]*>[\s\S]*?<\/w:tcPr>/.test(updatedCellXml)) {
      if (/<w:vAlign\b[^>]*\/>/.test(updatedCellXml)) {
        updatedCellXml = updatedCellXml.replace(
          /<w:vAlign\b[^>]*\/>/,
          '<w:vAlign w:val="center"/>',
        );
      } else {
        updatedCellXml = updatedCellXml.replace(
          /<\/w:tcPr>/,
          '<w:vAlign w:val="center"/></w:tcPr>',
        );
      }
    }

    /* -------------------------------------------------------------- */
    /* VALIDATE CELL                                                  */
    /* -------------------------------------------------------------- */

    if (updatedCellXml === signatureCellXml) {
      console.warn(
        `[Seal & Sign] ${footerPath}: Signature cell XML unchanged.`,
      );

      return footerXml;
    }

    // Replace signature cell in its row.
    const updatedRowXml =
      nextRowXml.slice(0, signatureCell.index) +
      updatedCellXml +
      nextRowXml.slice(signatureCell.index + signatureCellXml.length);

    // Replace row in footer XML.
    const updatedFooterXml =
      footerXml.slice(0, nextRow.index) +
      updatedRowXml +
      footerXml.slice(nextRow.index + nextRowXml.length);

    console.log(
      `[Seal & Sign] ${footerPath}: Signature image inserted and centered successfully.`,
    );

    console.log("[Seal & Sign][IMAGE ALIGNMENT]", {
      horizontalAlignment: "center",
      leftSpacing: "equal",
      rightSpacing: "equal",
      verticalAlignment: "center",
      manufacturerColumn: manufacturerCellIndex,
    });

    return updatedFooterXml;
  }

  console.warn(`[Seal & Sign] ${footerPath}: Manufacturer row not found.`);

  return footerXml;
};


/* -------------------------------------------------------------------------- */
/* PATCH ONE FOOTER                                                           */
/* -------------------------------------------------------------------------- */

// const patchOneFooter = async ({
//   zip,
//   footerPath,
//   sealSign,
//   imagePath,
//   currentDate,
// }) => {
//   console.log(`\n[Seal & Sign] Processing footer: ${footerPath}`);

//   const footerFile = zip.file(footerPath);

//   if (!footerFile) {
//     return {
//       footerPath,
//       updated: false,
//       reason: "Footer file not found",
//     };
//   }

//   const originalFooterXml = await footerFile.async("string");
//   let footerXml = originalFooterXml;

//   console.log(`[Seal & Sign] ${footerPath}: XML loaded.`, {
//     xmlLength: footerXml.length,
//     paragraphCount: getParagraphs(footerXml).length,
//     rowCount: getRows(footerXml).length,
//   });

//   const documentNumber = getSealSignValue(sealSign, "documentNumber");
//   const manufacturer = getSealSignValue(sealSign, "manufacturer");

//   const name = getSealSignValue(sealSign, "name");
//   const designation = getSealSignValue(sealSign, "designation");

//   const rows = getRows(footerXml);

//   const footerText = normalizeText(footerXml.replace(/<[^>]+>/g, " "));

//   const hasManufacturer = footerText.includes("manufacturer");

//   const hasSealSignLabels =
//     footerText.includes("document no") ||
//     footerText.includes("document number") ||
//     footerText.includes("name") ||
//     footerText.includes("designation");
//   footerText.includes("manufacturer");

//   if (!hasManufacturer && !hasSealSignLabels) {
//     console.log(
//       `[Seal & Sign] ${footerPath}: No Seal & Sign section. Skipping without modification.`,
//     );

//     return {
//       footerPath,
//       updated: false,
//       reason: "No Seal & Sign section",
//     };
//   }

//   console.log(`[Seal & Sign] ${footerPath}: Field availability:`, {
//     documentNumber: Boolean(documentNumber),
//     manufacturer: Boolean(manufacturer),
//     name: Boolean(name),
//     designation: Boolean(designation),
//     currentDate: Boolean(currentDate),
//     hasImage: Boolean(imagePath),
//     hasManufacturer,
//   });

//   /* -------------------------- DOCUMENT NUMBER -------------------------- */

//   footerXml = patchLabelValue(footerXml, {
//     footerPath,
//     fieldName: "documentNumber",
//     labels: ["document no.", "document no", "document number"],
//     value: documentNumber,
//     nextParagraphWhenEmpty: true,
//     matchOccurrence: "first",
//   });

//   /* -------------------------------- DATE -------------------------------- */

//   footerXml = patchLabelValue(footerXml, {
//     footerPath,
//     fieldName: "date",
//     labels: ["date:"],
//     value: currentDate,
//     matchOccurrence: "first",
//   });
//   /* ----------------------------- MANUFACTURER -------------------------- */

//   footerXml = patchLabelValue(footerXml, {
//     footerPath,
//     fieldName: "manufacturer",
//     labels: ["manufacturer"],
//     value: manufacturer,
//     matchOccurrence: "first",
//   });

//   /* ------------------------------- NAME -------------------------------- */

//   // The last Name label is the Manufacturer field in the footer layout
//   // that contains both Test Agency and Manufacturer sections.
//   footerXml = patchLabelValue(footerXml, {
//     footerPath,
//     fieldName: "name",
//     labels: ["name:"],
//     value: name,
//     matchOccurrence: "first",
//   });

//   /* ---------------------------- DESIGNATION ---------------------------- */

//   // Likewise, use the last Designation label for Manufacturer.
//   footerXml = patchLabelValue(footerXml, {
//     footerPath,
//     fieldName: "designation",
//     labels: ["designation:"],
//     value: designation,
//     matchOccurrence: "first",
//   });

//   /* ---------------------------- SIGNATURE IMAGE ------------------------ */

//   const hasManufacturerCell = rows.some((row) =>
//     getCells(row[0]).some((cell) =>
//       getCellText(cell[0]).includes("manufacturer"),
//     ),
//   );

//   if (imagePath && hasManufacturerCell) {
//     const relationshipId = await addImageRelationship({
//       zip,
//       footerPath,
//       imagePath,
//     });

//     footerXml = ensureDrawingNamespaces(footerXml);

//     footerXml = insertSignatureImage(footerXml, relationshipId, footerPath);
//   } else {
//     console.log(
//       `[Seal & Sign] ${footerPath}: Signature image insertion skipped.`,
//       {
//         hasImagePath: Boolean(imagePath),
//         hasManufacturerCell,
//       },
//     );
//   }

//   /* ---------------------------- XML VALIDATION ------------------------- */

//   const validation = SyntaxValidator.validate(footerXml);

//   if (validation !== true) {
//     console.error(`[Seal & Sign] INVALID XML: ${footerPath}`, validation);

//     throw new Error(
//       `Invalid footer XML in ${footerPath}: ${JSON.stringify(validation)}`,
//     );
//   }

//   console.log(`[Seal & Sign] XML validation passed: ${footerPath}`);

//   const changed = footerXml !== originalFooterXml;

//   if (changed) {
//     zip.file(footerPath, footerXml);

//     console.log(`[Seal & Sign] ${footerPath}: Footer XML saved.`);
//   } else {
//     console.log(`[Seal & Sign] ${footerPath}: No XML changes were necessary.`);
//   }

//   return {
//     footerPath,
//     updated: changed,
//     reason: changed ? undefined : "No changes required",
//   };
// };;;

const patchOneFooter = async ({
  zip,
  footerPath,
  sealSign,
  imagePath,
  currentDate,
}) => {
  console.log(`\n[Seal & Sign] Processing footer: ${footerPath}`);

  const footerFile = zip.file(footerPath);

  if (!footerFile) {
    console.error(`[Seal & Sign] Footer file not found: ${footerPath}`);

    return {
      footerPath,
      updated: false,
      reason: "Footer file not found",
    };
  }

  const originalFooterXml = await footerFile.async("string");
  let footerXml = originalFooterXml;

  console.log(`[Seal & Sign] ${footerPath}: XML loaded.`, {
    xmlLength: footerXml.length,
    paragraphCount: getParagraphs(footerXml).length,
    rowCount: getRows(footerXml).length,
  });

  // Extract field values
  const documentNumber = getSealSignValue(sealSign, "documentNumber");
  const manufacturer = getSealSignValue(sealSign, "manufacturer");
  const name = getSealSignValue(sealSign, "name");
  const designation = getSealSignValue(sealSign, "designation");

  // Extract paragraph text without breaking words across Word XML runs.
  const paragraphs = getParagraphs(footerXml);

  const paragraphTexts = paragraphs.map((paragraph, index) => {
    const rawXml = paragraph[0];
    const extractedText = getParagraphText(rawXml);

    return {
      index,
      rawXml,
      extractedText,
      normalizedText: normalizeLabel(extractedText),
    };
  });

  // Join extracted paragraph text for reliable label detection.
  const footerText = paragraphTexts
    .map((paragraph) => paragraph.extractedText)
    .join(" ");

  const normalizedFooterText = normalizeLabel(footerText);

  const hasManufacturer = paragraphTexts.some((paragraph) =>
    paragraph.normalizedText.includes("manufacturer"),
  );

  const hasSealSignLabels =
    normalizedFooterText.includes("document no") ||
    normalizedFooterText.includes("document number") ||
    normalizedFooterText.includes("name") ||
    normalizedFooterText.includes("designation") ||
    hasManufacturer;

  console.log(`[Seal & Sign] ${footerPath}: Footer label detection:`, {
    hasManufacturer,
    hasSealSignLabels,
    normalizedFooterText,
  });

  // Manufacturer diagnostics
  console.log("\n========== MANUFACTURER DEBUG START ==========");

  console.log("[MANUFACTURER] Input details:", {
    rawValue: sealSign?.manufacturer,
    extractedValue: manufacturer,
    valueType: typeof manufacturer,
    isEmpty: !manufacturer,
    sealSignExists: Boolean(sealSign),
  });

  console.log("[MANUFACTURER] Footer paragraphs:");

  paragraphTexts.forEach((paragraph) => {
    console.log(`[MANUFACTURER] Paragraph ${paragraph.index}:`, {
      rawXml: paragraph.rawXml,
      extractedText: paragraph.extractedText,
      normalizedText: paragraph.normalizedText,
    });
  });

  const manufacturerMatches = paragraphTexts.filter((paragraph) =>
    paragraph.normalizedText.includes("manufacturer"),
  );

  console.log("[MANUFACTURER] Matching paragraph count:", {
    count: manufacturerMatches.length,
    matches: manufacturerMatches.map((paragraph) => ({
      index: paragraph.index,
      text: paragraph.extractedText,
      rawXml: paragraph.rawXml,
    })),
  });

  if (!manufacturer) {
    console.error(
      "[MANUFACTURER] FAILED: Manufacturer value is empty or missing.",
    );
  } else if (!hasManufacturer) {
    console.error(
      "[MANUFACTURER] FAILED: Manufacturer label was not found in footer XML.",
    );
  }

  console.log("========== MANUFACTURER DEBUG END ==========\n");

  if (!hasSealSignLabels) {
    console.log(
      `[Seal & Sign] ${footerPath}: No Seal & Sign section. Skipping without modification.`,
    );

    return {
      footerPath,
      updated: false,
      reason: "No Seal & Sign section",
    };
  }

  console.log(`[Seal & Sign] ${footerPath}: Field availability:`, {
    documentNumber: Boolean(documentNumber),
    manufacturer: Boolean(manufacturer),
    name: Boolean(name),
    designation: Boolean(designation),
    currentDate: Boolean(currentDate),
    hasImage: Boolean(imagePath),
    hasManufacturer,
  });

  /* -------------------------- DOCUMENT NUMBER -------------------------- */

  footerXml = patchLabelValue(footerXml, {
    footerPath,
    fieldName: "documentNumber",
    labels: ["document no.", "document no", "document number"],
    value: documentNumber,
    nextParagraphWhenEmpty: true,
    matchOccurrence: "first",
  });

  /* -------------------------------- DATE -------------------------------- */

  footerXml = patchLabelValue(footerXml, {
    footerPath,
    fieldName: "date",
    labels: ["date:"],
    value: currentDate,
    matchOccurrence: "first",
  });


/* ---------------------------- SIGNATURE IMAGE ------------------------ */

// Detect Manufacturer using ORIGINAL footer XML.
// Do this before replacing the Manufacturer label with its value.
const hasManufacturerCell = getRows(originalFooterXml).some((row) =>
  getCells(row[0]).some((cell) => {
    const cellText = normalizeLabel(getCellText(cell[0]));

    console.log("[Seal & Sign][IMAGE DEBUG] Checking cell:", {
      cellText,
      containsManufacturer: cellText.includes("manufacturer"),
    });

    return cellText.includes("manufacturer");
  }),
);

if (imagePath && hasManufacturerCell) {
  console.log(
    "[Seal & Sign] Inserting signature image before text replacement:",
    {
      imagePath,
      hasManufacturerCell,
    },
  );

  const relationshipId = await addImageRelationship({
    zip,
    footerPath,
    imagePath,
  });

  footerXml = ensureDrawingNamespaces(footerXml);

  // At this point, Manufacturer label still exists in footerXml.
  footerXml = insertSignatureImage(
    footerXml,
    relationshipId,
    footerPath,
  );
} else {
  console.log("[Seal & Sign] Signature image insertion skipped:", {
    hasImagePath: Boolean(imagePath),
    hasManufacturerCell,
  });
}

  /* -------- MANUFACTURER AND DESIGNATION TEXT WRAPPING -------- */

  footerXml = enableManufacturerAndDesignationWrapping(footerXml);

  console.log(
    `[Seal & Sign] Manufacturer and Designation wrapping enabled: ${footerPath}`,
  );

  /* ----------------------------- MANUFACTURER -------------------------- */

  console.log("[MANUFACTURER] Starting insertion:", {
    manufacturer,
    hasManufacturer,
    matchingParagraphs: manufacturerMatches.length,
  });

  if (manufacturer && hasManufacturer) {
    const beforeManufacturer = footerXml;

    footerXml = patchLabelValue(footerXml, {
      footerPath,
      fieldName: "manufacturer",
      labels: ["manufacturer"],
      value: manufacturer,
      matchOccurrence: "first",
    });

    const manufacturerInserted = footerXml !== beforeManufacturer;
    const escapedManufacturer = escapeXml(manufacturer);
    const manufacturerPresent = footerXml.includes(escapedManufacturer);

    console.log("[MANUFACTURER] Insertion result:", {
      changed: manufacturerInserted,
      manufacturer,
      manufacturerPresentInXml: manufacturerPresent,
      escapedManufacturer,
    });

    if (!manufacturerInserted) {
      console.error(
        "[MANUFACTURER] FAILED: patchLabelValue did not modify footer XML.",
      );
    } else if (!manufacturerPresent) {
      console.error(
        "[MANUFACTURER] WARNING: XML changed, but manufacturer value was not found in the resulting XML.",
      );
    } else {
      console.log(
        "[MANUFACTURER] SUCCESS: Manufacturer value found in footer XML.",
      );
    }
  } else {
    console.error("[MANUFACTURER] INSERTION SKIPPED:", {
      reason: !manufacturer
        ? "Manufacturer value is empty"
        : "Manufacturer label not found",
      manufacturer,
      hasManufacturer,
    });
  }

  /* ------------------------------- NAME -------------------------------- */

  footerXml = patchLabelValue(footerXml, {
    footerPath,
    fieldName: "name",
    labels: ["name:"],
    value: name,
    matchOccurrence: "first",
  });

  /* ---------------------------- DESIGNATION ---------------------------- */

  footerXml = patchLabelValue(footerXml, {
    footerPath,
    fieldName: "designation",
    labels: ["designation:"],
    value: designation,
    matchOccurrence: "first",
  });


  /* ---------------------------- XML VALIDATION ------------------------- */

  const validation = SyntaxValidator.validate(footerXml);

  if (validation !== true) {
    console.error(`[Seal & Sign] INVALID XML: ${footerPath}`, validation);

    throw new Error(
      `Invalid footer XML in ${footerPath}: ${JSON.stringify(validation)}`,
    );
  }

  console.log(`[Seal & Sign] XML validation passed: ${footerPath}`);

  /* ---------------------------- SAVE FOOTER ---------------------------- */

  const changed = footerXml !== originalFooterXml;

  if (changed) {
    zip.file(footerPath, footerXml);

    console.log(`[Seal & Sign] ${footerPath}: Footer XML saved.`);
  } else {
    console.warn(`[Seal & Sign] ${footerPath}: No XML changes were necessary.`);
  }

  return {
    footerPath,
    updated: changed,
    reason: changed ? undefined : "No changes required",
  };
};

/* -------------------------------------------------------------------------- */
/* MAIN SHARED FOOTER SERVICE                                                 */
/* -------------------------------------------------------------------------- */

export const patchSealSignFooters = async ({
  zip,
  sealSign = null,
  sealSignImageBuffer = null,
}) => {
  console.log("\n========== SEAL & SIGN FOOTER PROCESSING STARTED ==========");

  if (!zip) {
    throw new Error("DOCX zip instance is required for footer processing.");
  }

  // Generate current date once for the entire document.
  const currentDate = getCurrentDate();

  console.log("[Seal & Sign] Current document date:", currentDate);

  console.log("[Seal & Sign] Incoming data:", {
    hasSealSignRecord: Boolean(sealSign),
    sealSignKeys: sealSign
      ? Object.keys(
          typeof sealSign.toObject === "function"
            ? sealSign.toObject()
            : sealSign,
        )
      : [],
    hasDocumentNumber: Boolean(getSealSignValue(sealSign, "documentNumber")),
    hasManufacturer: Boolean(getSealSignValue(sealSign, "manufacturer")),
    hasName: Boolean(getSealSignValue(sealSign, "name")),
    hasDesignation: Boolean(getSealSignValue(sealSign, "designation")),
    hasSignatureImage: Boolean(sealSignImageBuffer),
  });

  const footerPaths = await discoverFooterParts(zip);

  if (!footerPaths.length) {
    console.error(
      "[Seal & Sign] No footer parts found. Nothing can be patched.",
    );

    return {
      success: false,
      discoveredFooters: 0,
      updatedFooters: [],
      message: "No footer parts found.",
    };
  }

  const imageBuffer = toBuffer(sealSignImageBuffer);
  let imagePath = null;

  if (imageBuffer) {
    const extension = detectImageType(imageBuffer);

    imagePath = `word/media/seal-sign-signature.${extension}`;

    zip.file(imagePath, imageBuffer);

    await ensureImageContentType(zip, extension);

    console.log("[Seal & Sign] Signature image added to DOCX:", {
      imagePath,
      sizeInBytes: imageBuffer.length,
      extension,
    });
  } else {
    console.log("[Seal & Sign] No signature image buffer received.");
  }

  const results = [];

  for (const footerPath of footerPaths) {
    try {
      const result = await patchOneFooter({
        zip,
        footerPath,
        sealSign,
        imagePath,
        currentDate,
      });

      results.push(result);
    } catch (error) {
      console.error(`[Seal & Sign] Failed processing ${footerPath}:`, error);

      results.push({
        footerPath,
        updated: false,
        reason: error.message,
      });
    }
  }

  const updatedFooters = results
    .filter((result) => result.updated)
    .map((result) => result.footerPath);

  const failedFooters = results.filter(
    (result) => !result.updated && result.reason !== "No changes required",
  );

  console.log("[Seal & Sign] Final processing summary:", {
    discoveredFooters: footerPaths.length,
    updatedFooters,
    failedFooters,
    hasSignatureImage: Boolean(imageBuffer),
  });

  console.log(
    "========== SEAL & SIGN FOOTER PROCESSING COMPLETED ==========\n",
  );

  return {
    success: failedFooters.length === 0,
    discoveredFooters: footerPaths.length,
    updatedFooters,
    results,
    hasSignatureImage: Boolean(imageBuffer),
  };
};

export default patchSealSignFooters;
