const path = require("path");
const express = require("express");
const config = require("./knexfile");
const env = process.env.NODE_ENV || "development";
const knex = require("knex")(config[env]);

function setupServer() {
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, "public")));

  app.get("/api/companies", async (req, res) => {
    const companies = await knex("companies").select("*");
    res.json(companies);
  });

  app.get("/api/parts", async (req, res) => {
    const parts = await knex("parts").select("*");
    res.json(parts);
  });

  //部品の工程一覧
  app.get("/api/processes", async (req, res) => {
    const processes = await knex("processes").select("*").orderBy("step_no");
    res.json(processes);
  });

  app.get("/api/records", async (req, res) => {
    const records = await knex("records")
      .join("processes", "records.process_id", "processes.id")
      .join("companies", "records.company_id", "companies.id")
      .where("records.part_id", req.query.part_id)
      .select(
        "records.*",
        "processes.step_no",
        "processes.name as process_name",
        "companies.company_no",
        "companies.name as company_name",
      )
      .orderBy("processes.step_no");
    res.json(records);
  });

  //記録を足す
  app.post("/api/records", async (req, res) => {
    const { part_id, process_id, company_id, done_on, result } = req.body;

    if (
      !part_id ||
      !process_id ||
      !company_id ||
      !done_on ||
      result === undefined
    ) {
      return res
        .status(400)
        .json({ error: "部品・工程・会社・日付・結果を入れてください" });
    }

    const [record] = await knex("records")
      .insert({ part_id, process_id, company_id, done_on, result })
      .returning("*");

    res.status(201).json(record);
  });
  return app;
}

module.exports = { setupServer };
