/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
  await knex.schema.createTable("parts", (table) => {
    table.increments("id");
    table
      .integer("company_id")
      .notNullable()
      .references("id")
      .inTable("companies");
    table.string("part_no").notNullable();
    table.string("serial_no").notNullable();
    table.string("code_text").notNullable().unique();
    table.timestamps(true, true);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTable("parts");
};
