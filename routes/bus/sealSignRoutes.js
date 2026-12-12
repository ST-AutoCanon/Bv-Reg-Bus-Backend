const express = require("express");
const router = express.Router();

const {
  authenticateTokenMiddleWare,
} = require("../../middleware/authMiddleware");

const sealSignController = require("../../controllers/bus/sealSignController");
const uploadSealSignImage = require("../../middleware/uploadSealSignImage");

// Create and fetch the single Seal & Sign record for a submission
router
  .route("/submission/:submissionId")
  .post(
    authenticateTokenMiddleWare,
    uploadSealSignImage.single("image"),
    sealSignController.createSealSignController,
  )
  .get(authenticateTokenMiddleWare, sealSignController.getSealSignsController);

  // Delete only the image; preserve the record and text fields
router.delete(
  "/:id/image",
  authenticateTokenMiddleWare,
  sealSignController.deleteSealSignImageController,
);


// Fetch, update, and delete a specific Seal & Sign record
router
  .route("/:id")
  .get(
    authenticateTokenMiddleWare,
    sealSignController.getSealSignByIdController,
  )
  .put(
    authenticateTokenMiddleWare,
    uploadSealSignImage.single("image"),
    sealSignController.updateSealSignController,
  )
  .delete(
    authenticateTokenMiddleWare,
    sealSignController.deleteSealSignController,
  );

module.exports = router;
