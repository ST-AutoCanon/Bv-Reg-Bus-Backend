const express = require("express");
const router = express.Router();

const {
  authenticateTokenMiddleWare,
} = require("../../middleware/authMiddleware");

const {
  downloadTableDocument,
  getTableDocumentStatuses,
} = require("../../controllers/bus/tableDocumentController");

// Document statuses
router
  .route("/:id/document-statuses")
  .get(authenticateTokenMiddleWare, getTableDocumentStatuses);

// Table 2
router.route("/:id/documents/table2").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table2";
    next();
  },
  downloadTableDocument,
);

// Table 3
router.route("/:id/documents/table3").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table3";
    next();
  },
  downloadTableDocument,
);

// Table 5
router.route("/:id/documents/table5").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table5";
    next();
  },
  downloadTableDocument,
);

// Table 6
router.route("/:id/documents/table6").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table6";
    next();
  },
  downloadTableDocument,
);

// Table 8
router.route("/:id/documents/table8").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table8";
    next();
  },
  downloadTableDocument,
);

// Table 11
router.route("/:id/documents/table11").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table11";
    next();
  },
  downloadTableDocument,
);

// Table 13
router.route("/:id/documents/table13").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table13";
    next();
  },
  downloadTableDocument,
);

// Table 22 Part 1
router.route("/:id/documents/table22Part1").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table22Part1";
    next();
  },
  downloadTableDocument,
);

// Table 22 Part 2
router.route("/:id/documents/table22Part2").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table22Part2";
    next();
  },
  downloadTableDocument,
);

// Table 22B
router.route("/:id/documents/table22B").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table22B";
    next();
  },
  downloadTableDocument,
);

// Table 22C
router.route("/:id/documents/table22C").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table22C";
    next();
  },
  downloadTableDocument,
);

// Table 22D
router.route("/:id/documents/table22D").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table22D";
    next();
  },
  downloadTableDocument,
);

// Table 7C
router.route("/:id/documents/table7C").get(
  authenticateTokenMiddleWare,
  (req, res, next) => {
    req.params.tableName = "table7C";
    next();
  },
  downloadTableDocument,
);

module.exports = router;
