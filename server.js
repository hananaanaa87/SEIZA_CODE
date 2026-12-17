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

  return app;
}

module.exports = { setupServer };
