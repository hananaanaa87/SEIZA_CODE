import { makeCodeImage } from "../seiza/seiza";

function SeizaMakeButton(props) {
  return (
    <div>
      <button
        onClick={() => {
          if (props.text) props.setCodeUrl(makeCodeImage(props.text)); // 文字が選ばれていれば、その文字でコード画像を作り、親の codeUrl の箱に入れる
        }}
      >
        コード生成
      </button>
    </div>
  );
}

export default SeizaMakeButton;
