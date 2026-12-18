import { useState } from "react";
import ProcessSelect from "./ProcessSelect";
import CompanySelect from "../common/CompanySelect";

const RESULT_NAME = ["記録のみ", "合格", "不合格", "保留", "手直し"];

function AddRecordForm(props) {
  const [processId, setProcessId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [doneOn, setDoneOn] = useState("");
  const [result, setResult] = useState(1);

  function handleClick() {
    if (processId === "" || companyId === "" || doneOn === "") {
      alert("工程・会社・日付を入れてください");
      return;
    }
    props.addRecord({
      process_id: processId,
      company_id: companyId,
      done_on: doneOn,
      result: result,
    });
  }

  return (
    <div>
      <h3>記録を足す</h3>
      <ProcessSelect
        value={processId}
        setProcessId={setProcessId}
      />
      <CompanySelect
        value={companyId}
        setCompanyId={setCompanyId}
      />
      <div>
        <label>
          日付
          <input
            type="date"
            value={doneOn}
            onChange={(e) => setDoneOn(e.target.value)}
          />
        </label>
        <label>
          結果
          <select
            value={result}
            onChange={(e) => setResult(Number(e.target.value))}
          >
            {RESULT_NAME.map((name, index) => (
              <option key={index} value={index}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={handleClick}>工程を追加</button>
      </div>
    </div>
  );
}

export default AddRecordForm;
