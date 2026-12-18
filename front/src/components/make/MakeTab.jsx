import { useState, useEffect } from "react";
import PartsSelect from "../common/PartsSelect";
import PartDetail from "./PartDetail";
import AddRecordForm from "./AddRecordForm";
import SeizaCode from "../common/SeizaCode";
import { makeCodeFromRecords } from "../../seiza/seiza";

// 作る・追加タブ：部品を選ぶ → コードを表示 → 工程を追加する
function MakeTab() {
  const [parts, setParts] = useState([]); // 部品の一覧
  const [selectedCode, setSelectedCode] = useState(""); // 選んだ部品の code_text
  const [records, setRecords] = useState([]); // 選んだ部品の記録

  const selectedPart = parts.find((p) => p.code_text === selectedCode); // 選んだ部品（1個）

  useEffect(() => {
    async function getLists() {
      const resParts = await fetch("/api/parts");
      setParts(await resParts.json());
    }
    getLists();
  }, []);
  //

  useEffect(() => {
    if (!selectedPart) return;
    async function getRecords() {
      const res = await fetch(`/api/records?part_id=${selectedPart.id}`);
      const data = await res.json();
      setRecords(data);
    }

    getRecords();
  }, [selectedPart]);

  async function addRecord(newRecord) {
    const res = await fetch("/api/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...newRecord, part_id: selectedPart.id }),
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error);
      return;
    }
    alert("工程を追加しました");
    const resRecords = await fetch(`/api/records?part_id=${selectedPart.id}`);
    setRecords(await resRecords.json());
  }

  // 選んだ部品のコードを作る（記録も入れる。中身は seiza.js がやってくれる）
  let codeUrl = "";
  if (selectedPart) {
    codeUrl = makeCodeFromRecords(selectedPart.code_text, records);
  }

  return (
    <>
      <PartsSelect
        parts={parts} // 部品の一覧
        value={selectedCode}
        setSelectedCode={setSelectedCode}
      />
      <SeizaCode url={codeUrl} />
      <PartDetail part={selectedPart} records={records} />
      {selectedPart && <AddRecordForm addRecord={addRecord} />}
    </>
  );
}

export default MakeTab;
