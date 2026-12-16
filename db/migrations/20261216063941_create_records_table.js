/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
  await knex.schema.createTable("records", (table) => {
    table.increments("id");
    table.integer("part_id").notNullable().references("id").inTable("parts");
    table
      .integer("process_id")
      .notNullable()
      .references("id")
      .inTable("processes");
    table
      .integer("company_id")
      .notNullable()
      .references("id")
      .inTable("companies");
    table.date("done_on").notNullable();
    table.integer("result").notNullable();
    table.timestamps(true, true);
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTable("records");
};
