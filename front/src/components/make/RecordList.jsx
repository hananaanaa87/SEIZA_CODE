const RESULT_NAME = ["記録のみ", "合格", "不合格", "保留", "手直し"];

function RecordList(props) {
  //   if (props.records.length === 0) return <p>まだ記録がありません</p>;

  return (
    <ul>
      {props.records.map((record) => (
        <li key={record.id}>
          工程{record.step_no} {record.process_name} ／ {record.company_name} ／{" "}
          {new Date(record.done_on).toLocaleDateString("ja-JP")} ／{" "}
          {RESULT_NAME[record.result]}
        </li>
      ))}
    </ul>
  );
}

export default RecordList;
