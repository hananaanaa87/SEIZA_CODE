const path = require("path");
const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "/public")));

app.use("/api", (req, res) => {
  res.send("Hello, World!");
});

app.get("/api/companies", (req, res) => {
  const companies = [
    { id: 1, company_no: 101, name: "みなと鍛造（架空）" },
    { id: 2, company_no: 102, name: "あおば熱処理（架空）" },
    { id: 3, company_no: 103, name: "ひかり自動車（架空）" },
  ];
  res.json(companies);
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
