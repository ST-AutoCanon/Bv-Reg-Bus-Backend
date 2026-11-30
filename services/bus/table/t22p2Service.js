const T22P2 = require("../../../mongoSchemas/bus/T22P2.js").default;

const getTable22P2BySubmission = async ({ submissionId, userId }) => {
  const table = await T22P2.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22P2",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22P2BySubmission,
};