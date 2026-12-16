const processData = [
  { step_no: 1, name: "材料受入" },
  { step_no: 2, name: "部品製造" },
  { step_no: 3, name: "加工" },
  { step_no: 4, name: "熱処理" },
  { step_no: 5, name: "表面処理" },
  { step_no: 6, name: "出荷検査" },
  { step_no: 7, name: "受入検査" },
  { step_no: 8, name: "組付け" },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  await knex("processes").del();
  await knex("processes").insert(processData);
};
