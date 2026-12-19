const express = require("express");
const router = express.Router();

const {
  authenticateTokenMiddleWare,
} = require("../../middleware/authMiddleware");

const abbreviationController = require("../../controllers/bus/abbriviationController");

// Fetch all abbreviation data
router.get(
  "/",
  authenticateTokenMiddleWare,
  abbreviationController.getAbbreviationsController,
);

// Fetch abbreviation data by category
router.get(
  "/:category",
  authenticateTokenMiddleWare,
  abbreviationController.getAbbreviationsByCategoryController,
);

module.exports = router;
