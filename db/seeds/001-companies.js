const companyData = [
  { company_no: 101, name: "はな部品（架空）" },
  { company_no: 102, name: "なあなあ加工（架空）" },
  { company_no: 103, name: "おはな熱処理（架空）" },
  { company_no: 104, name: "なごし自動車（架空）" },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  await knex("companies").del();
  await knex("companies").insert(companyData);
};
