import { useState, useEffect } from "react";
// import CompanySelect from "./CompanySelect";
import PartsSelect from "./PartsSelect";
import SeizaCode from "./SeizaCode";
import SeizaMakeButton from "./SeizaMakeButton";

function MakeTab() {
  // const [companies, setCompanies] = useState([]);
  // const [companyId, setCompanyId] = useState("");
  const [parts, setParts] = useState([]); // 部品の一覧を入れる箱（最初は空の配列）
  const [selectedCode, setSelectedCode] = useState(""); // 選んだ部品の code_text を入れる箱（最初は空）
  const [codeUrl, setCodeUrl] = useState(""); // 作ったコードの画像を入れる箱（最初は空）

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
      {/* <CompanySelect
        companies={companies}
        value={companyId}
        onChange={setCompanyId}
      /> */}
      <br />
      <PartsSelect
        parts={parts}
        value={selectedCode}
        onChange={setSelectedCode}
      />
      <br />
      <SeizaMakeButton setCodeUrl={setCodeUrl} selectedCode={selectedCode} />
      <br />
      <SeizaCode url={codeUrl} />
    </>
  );
}

export default MakeTab;
