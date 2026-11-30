const T22 = require("../../../mongoSchemas/bus/T22.js").default;

const getTable22BySubmission = async ({ submissionId, userId }) => {
  const table = await T22.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22BySubmission,
};