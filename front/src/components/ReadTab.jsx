import { useState, useEffect } from "react";
import PartsSelect from "./PartsSelect";
import PartDetail from "./PartDetail";

//MakeTabとおなじ準備をする
function ReadTab() {
  const [parts, setParts] = useState([]);
  const [selectedCode, setSelectedCode] = useState("");
  const [records, setRecords] = useState([]);

  useEffect(() => {
    async function getParts() {
      const res = await fetch("/api/parts");
      const data = await res.json();
      setParts(data);
    }
    getParts();
  }, []);
  //
  const selectedPart = parts.find((p) => p.code_text === selectedCode);
  useEffect(() => {
    if (!selectedPart) return;
    async function getRecords() {
      const res = await fetch(`/api/records?part_id=${selectedPart.id}`);
      const data = await res.json();
      setRecords(data);
    }
    getRecords();
  }, [selectedPart]);

  return (
    <>
      <PartsSelect
        parts={parts}
        value={selectedCode}
        onChange={setSelectedCode}
      />
      <PartDetail part={selectedPart} records={records} />
    </>
  );
}

export default ReadTab;
