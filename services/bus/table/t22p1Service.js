const T22P1 = require("../../../mongoSchemas/bus/T22P1.js").default;

const getTable22P1BySubmission = async ({ submissionId, userId }) => {
  const table = await T22P1.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22P1",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22P1BySubmission,
};