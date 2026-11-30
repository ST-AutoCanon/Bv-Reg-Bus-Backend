const T22C = require("../../../mongoSchemas/bus/T22C.js").default;

const getTable22CBySubmission = async ({ submissionId, userId }) => {
  const table = await T22C.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T22C",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable22CBySubmission,
};
