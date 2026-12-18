import { useState } from "react";
import ImageReader from "./ImageReader";
import ReadResult from "./ReadResult";

// やりたいこと！！ 読み取りタブ：画像を選ぶ → SEIZAコードを読む → 中身を表示する
function ReadTab() {
  const [readData, setReadData] = useState(null); // 読めた中身（最初は空）

  return (
    <>
      <ImageReader setReadData={setReadData} />
      <ReadResult data={readData} />
    </>
  );
}

export default ReadTab;
