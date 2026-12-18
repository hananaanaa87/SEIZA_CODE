import { useState } from "react";
import Title from "./components/Title";
import MakeTab from "./components/MakeTab";
import ReadTab from "./components/ReadTab";

function App() {
  const [tab, setTab] = useState("make"); // 今どっちのタブか（"make" か "read"）

  // console.log(tab);
  return (
    <>
      <Title />
      <button onClick={() => setTab("make")}>作る</button>
      <button onClick={() => setTab("read")}>読む・足す</button>
      {tab === "make" ? <MakeTab /> : <ReadTab />}
    </>
  );
}

export default App;
