import { makeCodeImage } from "./seiza/seiza";

function SeizaMakeButton(props) {
  return (
    <div>
      <button
        onClick={() => props.setCodeUrl(makeCodeImage(props.parts.code_text))}
      >
        コード生成
      </button>
    </div>
  );
}

export default SeizaMakeButton;
