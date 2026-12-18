import { useState } from "react";
import Title from "./components/Title";
import MakeTab from "./components/make/MakeTab";
import ReadTab from "./components/read/ReadTab";

function App() {
  const [tab, setTab] = useState("make"); // 今どっちのタブか（"make" か "read"）

  // console.log(tab);
  return (
    <>
      <Title />
      <button onClick={() => setTab("make")}>作る・追加</button>
      <button onClick={() => setTab("read")}>読み取り</button>
      {tab === "make" ? <MakeTab /> : <ReadTab />}
    </>
  );
}

export default App;
