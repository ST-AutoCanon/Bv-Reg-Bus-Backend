const T11 = require("../../../mongoSchemas/bus/T11.js").default;

const getTable11BySubmission = async ({ submissionId, userId }) => {
  const table = await T11.findOne({
    submissionId,
    userId,
  }).lean();

  if (!table) {
    return null;
  }

  return {
    tableId: "T11",
    submissionId: table.submissionId,
    completionPercentage: table.completionPercentage,
    status: table.status,
    data: table.data || {},
    createdAt: table.createdAt,
    updatedAt: table.updatedAt,
  };
};

module.exports = {
  getTable11BySubmission,
};
