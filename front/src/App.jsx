import { useState, useEffect } from "react";
import Button from "@mui/material/Button";
import CompanySelect from "./CompanySelect";
import PartsSelect from "./PartsSelect";

function App() {
  const [companies, setCompanies] = useState([]);
  const [companyId, setCompanyId] = useState("");
  const [parts, setParts] = useState([]);
  const [partId, setPartId] = useState("");

  useEffect(() => {
    async function getCompanies() {
      const res = await fetch("/api/companies");
      const data = await res.json();
      setCompanies(data);
    }
    getCompanies();
  }, []);

  useEffect(() => {
    async function getParts() {
      const res = await fetch("/api/parts");
      const data = await res.json();
      setParts(data);
    }
    getParts();
  }, []);

  return (
    <>
      <h1>SEIZA Tracker</h1>
      <CompanySelect
        companies={companies}
        value={companyId}
        onChange={setCompanyId}
      />
      <br />
      <PartsSelect parts={parts} value={partId} onChange={setPartId} />
      <br />
      <Button variant="contained">コード生成</Button>
    </>
  );
}

export default App;
