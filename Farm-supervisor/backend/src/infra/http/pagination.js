function parsePagination(query = {}, { defaultLimit = 25, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

function buildPaginationMeta({ page, limit, total }) {
  const totalNum = Number(total || 0);
  return {
    page,
    limit,
    total: totalNum,
    totalPages: limit > 0 ? Math.ceil(totalNum / limit) : 1,
  };
}

module.exports = {
  parsePagination,
  buildPaginationMeta,
};
