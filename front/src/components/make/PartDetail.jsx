import RecordList from "./RecordList";

function PartDetail(props) {
  if (!props.part) {
    return <p>部品を選んでください</p>;
  }

  return (
    <>
      <h2>
        {props.part.part_no} No.{props.part.serial_no}
      </h2>
      <p>どこの会社で、どの工程を通ったか</p>
      <RecordList records={props.records} />
    </>
  );
}

export default PartDetail;
