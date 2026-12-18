import { fromDay, RESULT_NAME } from "../../seiza/seiza";

// 読み取った中身を表示する
function ReadResult(props) {
  if (!props.data) {
    return <p>SEIZAコードの画像を選んでください</p>;
  }

  return (
    <>
      <h2>コードに書いてあること</h2>
      <p>本文：{props.data.msg.text}</p>

      <h3>工程の記録（追記タイル）</h3>
      <ul>
        {props.data.appends.map((append) => (
          <li key={append.proc}>
            工程{append.proc} ／ 会社{append.company} ／ {fromDay(append.day)}{" "}
            ／ {RESULT_NAME[append.result]}
          </li>
        ))}
      </ul>
    </>
  );
}

export default ReadResult;

//データの形式の例
// data = {
//   msg: {
//     text: "S1/101/HANA-8787/000001",  // 本文（品番）
//   },
//   appends: [                          // 工程の記録（追記タイル）
//     { proc: 1, day: 2526, company: 101, result: 1 },
//     { proc: 2, day: 2528, company: 102, result: 1 },
//     ...
//     { proc: 7, day: 2543, company: 104, result: 1 },
//   ],
// };
