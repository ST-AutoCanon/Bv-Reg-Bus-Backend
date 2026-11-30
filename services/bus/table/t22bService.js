const T22B = require("../../../mongoSchemas/bus/T22B.js").default;

const getTable22BBySubmission = async ({ submissionId, userId }) => {
  const table = await T22B.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22B",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22BBySubmission,
};
