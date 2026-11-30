// const express = require("express");
// const router = express.Router();

// const {
//   authenticateTokenMiddleWare,
// } = require("../../middleware/authMiddleware");


// const { getTable3 } = require("../../controllers/bus/table/table3Controller");

// const { getTable2 } = require("../../controllers/bus/table/table2Controller");


// // TABLE 3
// router.get("/table3/:submissionId", authenticateTokenMiddleWare, getTable3);

// // TABLE 2
// router.get("/table2/:submissionId", authenticateTokenMiddleWare, getTable2);

// module.exports = router;


const express = require("express");
const router = express.Router();

const {
  authenticateTokenMiddleWare,
} = require("../../middleware/authMiddleware");

// Controllers
const { getTable2 } = require("../../controllers/bus/table/table2Controller");
const { getTable3 } = require("../../controllers/bus/table/table3Controller");
const { getTable5 } = require("../../controllers/bus/table/table5Controller");
const { getTable6 } = require("../../controllers/bus/table/table6Controller");
const { getTable7C } = require("../../controllers/bus/table/table7cController");
const { getTable8 } = require("../../controllers/bus/table/table8Controller");
const { getTable11 } = require("../../controllers/bus/table/table11Controller");
const { getTable13 } = require("../../controllers/bus/table/table13Controller");
const { getTable22 } = require("../../controllers/bus/table/table22Controller");
const { getTable22B } = require("../../controllers/bus/table/table22bController");
const { getTable22C } = require("../../controllers/bus/table/table22cController");
const { getTable22D } = require("../../controllers/bus/table/table22dController");
const { getTable22P1 } = require("../../controllers/bus/table/table22p1Controller");
const { getTable22P2 } = require("../../controllers/bus/table/table22p2Controller");

// TABLE 2
router.get("/table2/:submissionId", authenticateTokenMiddleWare, getTable2);

// TABLE 3
router.get("/table3/:submissionId", authenticateTokenMiddleWare, getTable3);

// TABLE 5
router.get("/table5/:submissionId", authenticateTokenMiddleWare, getTable5);

// TABLE 6
router.get("/table6/:submissionId", authenticateTokenMiddleWare, getTable6);

// TABLE 7C
router.get("/table7c/:submissionId", authenticateTokenMiddleWare, getTable7C);

// TABLE 8
router.get("/table8/:submissionId", authenticateTokenMiddleWare, getTable8);

// TABLE 11
router.get("/table11/:submissionId", authenticateTokenMiddleWare, getTable11);

// TABLE 13
router.get("/table13/:submissionId", authenticateTokenMiddleWare, getTable13);

// TABLE 22
router.get("/table22/:submissionId", authenticateTokenMiddleWare, getTable22);

// TABLE 22B
router.get("/table22b/:submissionId", authenticateTokenMiddleWare, getTable22B);

// TABLE 22C
router.get("/table22c/:submissionId", authenticateTokenMiddleWare, getTable22C);

// TABLE 22D
router.get("/table22d/:submissionId", authenticateTokenMiddleWare, getTable22D);

// TABLE 22P1
router.get("/table22p1/:submissionId", authenticateTokenMiddleWare, getTable22P1);

// TABLE 22P2
router.get("/table22p2/:submissionId", authenticateTokenMiddleWare, getTable22P2);

module.exports = router;
