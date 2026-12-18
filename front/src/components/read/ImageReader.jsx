import { readCodeFromFile } from "../../seiza/seiza";

// 画像ファイルを選ぶと、SEIZAコードを読み取って、読めた中身を親に返す
function ImageReader(props) {
  async function handleFile(e) {
    const file = e.target.files[0];
    if (!file) return;

    const data = await readCodeFromFile(file); // 読み取りは seiza.js がやる!!
    if (!data) {
      alert("読み取れませんでした");
      return;
    }
    props.setReadData(data); // 読めた中身（本文と工程の記録）を親に返す
  }

  return (
    <div>
      <label>
        画像から読み取る
        <input type="file" accept="image/*" onChange={handleFile} />
      </label>
    </div>
  );
}

export default ImageReader;

//https://developer.mozilla.org/en-US/docs/Web/API/File_API/Using_files_from_web_applications
//参考MND
