const express = require("express");
const router = express.Router();

const {
  authenticateTokenMiddleWare,
} = require("../../middleware/authMiddleware");

const companyDetailsController = require("../../controllers/bus/companyDetailsController");

const uploadCompanyDocument = require("../../middleware/uploadCompanyDocument");

// Get all company documents for the authenticated user
router
  .route("/")
  .get(
    authenticateTokenMiddleWare,
    companyDetailsController.getCompanyDocumentsController,
  )
  .delete(
    authenticateTokenMiddleWare,
    companyDetailsController.deleteAllCompanyDocumentsController,
  );

// Upload or replace one company document
router.post(
  "/:documentType",
  authenticateTokenMiddleWare,
  uploadCompanyDocument.single("file"),
  companyDetailsController.uploadCompanyDocumentController,
);

// Delete one company document
router.delete(
  "/:documentType",
  authenticateTokenMiddleWare,
  companyDetailsController.deleteCompanyDocumentController,
);

module.exports = router;
