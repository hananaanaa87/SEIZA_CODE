// result：0 記録のみ / 1 合格 / 2 不合格 / 3 保留 / 4 手直し
const recordData = [
  // 部品1：出荷検査まで6工程済み例
  {
    part_id: 1,
    process_id: 1,
    company_id: 1,
    done_on: "2026-12-01",
    result: 1,
  },
  {
    part_id: 1,
    process_id: 2,
    company_id: 2,
    done_on: "2026-12-03",
    result: 1,
  },
  {
    part_id: 1,
    process_id: 3,
    company_id: 3,
    done_on: "2026-12-05",
    result: 1,
  },
  {
    part_id: 1,
    process_id: 4,
    company_id: 2,
    done_on: "2026-12-07",
    result: 1,
  },
  {
    part_id: 1,
    process_id: 5,
    company_id: 1,
    done_on: "2026-12-08",
    result: 1,
  },
  {
    part_id: 1,
    process_id: 6,
    company_id: 1,
    done_on: "2026-12-09",
    result: 1,
  },

  // 部品2：2つ目の加工で手直しになって止まっている例
  {
    part_id: 2,
    process_id: 1,
    company_id: 1,
    done_on: "2026-12-01",
    result: 1,
  },
  {
    part_id: 2,
    process_id: 2,
    company_id: 2,
    done_on: "2026-12-03",
    result: 4,
  },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  await knex("records").del();
  await knex("records").insert(recordData);
};
