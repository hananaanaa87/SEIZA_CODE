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

  return app;
}

module.exports = { setupServer };
