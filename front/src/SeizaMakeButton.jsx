import { makeCodeImage } from "./seiza/seiza";

function SeizaMakeButton(props) {
  return (
    <div>
      <button
        onClick={() => {
          if (props.text) props.setCodeUrl(makeCodeImage(props.text));
        }}
      >
        コード生成
      </button>
    </div>
  );
}

export default SeizaMakeButton;
