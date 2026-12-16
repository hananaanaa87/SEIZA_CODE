const partData = [
  {
    company_id: 1,
    part_no: "HANA-8787",
    serial_no: "000001",
    code_text: "S1/101/HANA-8787/000001",
  },
  {
    company_id: 1,
    part_no: "HANA-8787",
    serial_no: "000002",
    code_text: "S1/101/HANA-8787/000002",
  },
  {
    company_id: 1,
    part_no: "HANA-8787",
    serial_no: "000003",
    code_text: "S1/101/HANA-8787/000003",
  },
  {
    company_id: 1,
    part_no: "HANA-8787",
    serial_no: "000004",
    code_text: "S1/101/HANA-8787/000004",
  },
  {
    company_id: 1,
    part_no: "HANA-8787",
    serial_no: "000005",
    code_text: "S1/101/HANA-8787/000005",
  },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  await knex("parts").del();
  await knex("parts").insert(partData);
};
