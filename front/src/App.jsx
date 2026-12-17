import { useState, useEffect } from "react";
// import Button from "@mui/material/Button";
// import CompanySelect from "./CompanySelect";
import PartsSelect from "./PartsSelect";

import SeizaCode from "./SeizaCord";
import SeizaMakeButton from "./SeizaMakeButton";

function App() {
  // const [companies, setCompanies] = useState([]);
  // const [companyId, setCompanyId] = useState("");
  const [parts, setParts] = useState([]);
  const [partId, setPartId] = useState("");
  const [codeUrl, setCodeUrl] = useState("");

  // useEffect(() => {
  //   async function getCompanies() {
  //     const res = await fetch("/api/companies");
  //     const data = await res.json();
  //     setCompanies(data);
  //   }
  //   getCompanies();
  // }, []);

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
      {/* <CompanySelect
        companies={companies}
        value={companyId}
        onChange={setCompanyId}
      /> */}

      <PartsSelect parts={parts} value={partId} onChange={setPartId} />
      <br />
      <SeizaMakeButton setCodeUrl={setCodeUrl} text={partId} />
      <br />
      <SeizaCode url={codeUrl} />
    </>
  );
}

export default App;
