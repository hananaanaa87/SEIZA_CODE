import { makeCodeImage } from "../seiza/seiza";

function SeizaMakeButton(props) {
  return (
    <div>
      <button
        onClick={() => {
          if (props.selectedCode)
            props.setCodeUrl(makeCodeImage(props.selectedCode)); // 文字が選ばれていれば、その文字でコード画像を作り、親の codeUrl の箱に入れる
        }}
      >
        コード生成
      </button>
    </div>
  );
}

export default SeizaMakeButton;
