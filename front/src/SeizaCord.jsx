function SeizaCode(props) {
  if (!props.url) return null;

  return (
    <div>
      <img src={props.url} alt="SEIZAコード" width={300} />
      <div>
        <button onClick={() => console.log("刻印機に送信しました")}>
          刻印機に送る
        </button>
        <a href={props.url} download="seiza-code.png">
          画像を保存
        </a>
      </div>
    </div>
  );
}

export default SeizaCode;
